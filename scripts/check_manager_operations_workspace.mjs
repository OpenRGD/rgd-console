/** Real native Chromium, actual Next server and independent owner/operator.
 * No request interception, fake review, operator credential or install mock.
 */
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright';
assert.equal(process.env.CI,'true');assert.equal(process.getuid(),24004);
const [base,control,profile='workspace']=process.argv.slice(2);
const build=profile==='workspace-build',recovery=profile==='workspace-recovery';
const token=readFileSync(control+'/token','utf8').trim();
assert.match(token,/^[a-f0-9]{64}$/);
const mark=name=>writeFileSync(control+'/'+name,'ok\n');
async function wait(name){
 const end=Date.now()+250_000;
 while(!existsSync(control+'/'+name)){if(Date.now()>end)throw Error('Phase timeout '+name);await delay(100);}
}
const browser=await chromium.launch({headless:true,args:['--disable-dev-shm-usage']});
try{
 const ctx=await browser.newContext({viewport:{width:1360,height:960}});
 // The lab owner provides this fixture session out of band. Not real IAM.
 const unauth=await ctx.request.get(base+'/manager-install-api');assert.equal(unauth.status(),403);assert.equal('operator_evidence' in await unauth.json(),false);
 await ctx.addCookies([{name:'rgd_install_lab',value:token,url:base,httpOnly:true,sameSite:'Strict'}]);
 const page=await ctx.newPage(),mutations=[],legacy=[];
 page.on('request',req=>{
  const p=new URL(req.url()).pathname;
  if(req.method()==='POST')mutations.push(p);
  if(p==='/api/v1/modules/install'||p==='/manager-api')legacy.push(p);
 });
 await page.goto(base+'/modules');
 const view=page.getByTestId('authorized-install-workspace');
 const prepare=view.getByRole('button',{name:'Prepara piano',exact:true});
 const refresh=view.getByRole('button',{name:'Aggiorna stato',exact:true});
 const evidence=view.getByTestId('operator-identity-evidence');
 const reference=view.getByTestId('independent-review-reference');
 const submit=view.getByRole('button',{name:'Invia job',exact:true});
 const run=view.getByRole('button',{name:'Esegui installazione',exact:true});
 const ready=async btn=>{await btn.waitFor();await page.waitForFunction(label=>[...document.querySelectorAll('button')].some(b=>b.textContent.trim()===label&&!b.disabled),(await btn.textContent()).trim());};
 async function state(){
  // A prior explicit refresh can still be in flight while an already rendered
  // receipt is visible. Serialize the test's additional GET with UI reads.
  await ready(refresh);
  const end=Date.now()+15000;
  for(;;){
   const response=await page.evaluate(async()=>{const r=await fetch('/manager-install-api',{cache:'no-store'});return {status:r.status,body:await r.json()};});
   const v=response.body;
   if(response.status===409&&v.error==='WORKSPACE_BUSY'&&Date.now()<end){await delay(100);continue;}
   assert.equal(v.mode,'isolated-lab','read failed: '+String(v.error));
   assert.equal(v.grants_authority,false);
   const e=v.operator_evidence;assert.ok(e,'missing opt-in synthetic projection');
   assert.equal(e.classification,'synthetic_offline_comparison');
   for(const k of ['identity_verified','appointment_verified','holder_verified','current_authority_verified','grants_authority','actuation_enabled'])assert.equal(e[k],false);
   assert.ok(!JSON.stringify(e).includes('synthetic-human'));assert.ok(!JSON.stringify(e).includes('identity.invalid'));
   return v;
  }
 }
 async function post(action,extras={}){
  return page.evaluate(async({action,extras})=>{const r=await fetch('/manager-install-api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...extras})});return {status:r.status,body:await r.json()};},{action,extras});
 }
 await ready(prepare);assert.equal(await submit.isDisabled(),true);assert.equal(await run.isDisabled(),true);
 for(const action of ['approve','revoke','cancel','reconcile'])assert.equal((await post(action)).status,400);
 assert.equal((await post('prepare',{mode:'build'})).status,400);
 const initial=await state();assert.equal(initial.install_mode,build?'build':'source_only');
 assert.equal(initial.operator_evidence.status,'UNAVAILABLE');
 await evidence.getByText('Ammissione umana HOLD',{exact:true}).waitFor();
 assert.equal(await reference.count(),0);
 for(const extra of [{issuer:'self'},{principal:'operator'},{target:'foreign'},{host_id:'foreign'},{robot_id:'foreign'},{scope:'foreign'},{operator_evidence:{grants_authority:true}}])assert.equal((await post('prepare',extra)).status,400);
 assert.equal((await post('prepare',{job_id:'a'.repeat(32)})).status,400);
 const foreign=await ctx.request.post(base+'/manager-install-api',{headers:{Origin:'https://example.invalid','Sec-Fetch-Site':'cross-site','Content-Type':'application/json'},data:'{"action":"prepare"}'});
 assert.equal(foreign.status(),403);
 assert.equal((await ctx.request.head(base+'/manager-install-api')).status(),405);
 await prepare.click();
 await view.getByText('In attesa di approvazione',{exact:true}).waitFor();
 let v=await state();
 assert.equal(v.decision.state,'PENDING');
 assert.equal(v.decision.review.plan.mode,build?'build':'source_only');
 assert.equal(v.decision.review.plan.build_scripts_may_execute,build);assert.equal(v.job,null);assert.equal(v.can_submit,false);
 assert.equal(await submit.isDisabled(),true);assert.equal(await run.isDisabled(),true);
 const refused=await post('submit');assert.equal(refused.body.error,'APPROVAL_REQUIRED');assert.equal(refused.body.submit_attempted,false);
 assert.equal((await post('run')).body.run_attempted,false);
 const original=v.job_id,review=v.decision;
 assert.equal(v.operator_evidence.status,'MATCHED_DECLARATIONS_ONLY');
 assert.equal(v.operator_evidence.human_manager_mapping,'NOT_REPRESENTABLE');
 await reference.waitFor();assert.deepEqual(JSON.parse(await reference.textContent()),{job_id:original,plan_sha256:review.review.plan_sha256,review_sha256:review.review_sha256});
 assert.equal(await evidence.getByRole('button').count(),0);
 assert.equal(await evidence.getByRole('link').count(),0);
 writeFileSync(control+'/review.json',JSON.stringify({decision:review,intent:{job_id:original}}));
 await page.reload();await view.getByText('In attesa di approvazione',{exact:true}).waitFor();
 assert.equal((await state()).job_id,original);assert.equal(await prepare.isDisabled(),true);
 mark('pending');await wait('approved');
 await refresh.click();await view.getByText('Approvato dall’operatore',{exact:true}).waitFor();await ready(submit);
 assert.equal(await reference.count(),0);
 assert.equal(await run.isDisabled(),true);
 assert.deepEqual((await state()).decision.review,review.review);
 await submit.click();await view.getByText('In coda',{exact:true}).waitFor();
 v=await state();assert.equal(v.job.state,'QUEUED');assert.equal(v.job.job_id,original);assert.equal(v.submit_attempted,true);
 assert.equal(await submit.isDisabled(),true);
 const duplicate=await post('submit');assert.equal(duplicate.body.error,'APPROVAL_REQUIRED');assert.equal(duplicate.body.job.job_id,original);
 await page.reload();await view.getByText('In coda',{exact:true}).waitFor();await ready(run);
 mark('queued');await wait('execute');
 if(profile==='workspace-revoke'||profile==='workspace-cancel'){
  await refresh.click();
  const expected=profile==='workspace-revoke'?'QUEUED':'CANCELLED';
  const label=profile==='workspace-revoke'?'Revocato':'Annullato';
  await view.getByText(label,{exact:true}).waitFor();
  v=await state();
  assert.equal(v.job.state,expected);assert.equal(v.job.job_id,original);
  assert.equal(v.can_run,false);assert.equal(v.receipt,null);
  assert.equal(await run.isDisabled(),true);
  assert.equal((await post('run')).body.run_attempted,false);
  await page.reload();await view.getByText(label,{exact:true}).waitFor();
  assert.equal((await state()).job_id,original);assert.equal(await run.isDisabled(),true);
  assert.deepEqual(legacy,[]);
  writeFileSync(control+'/result.json',JSON.stringify(v));
  console.log('PASS native browser observes independent '+profile+'; no execution');
 }else{
 await run.click();
 if(recovery){
  await ready(refresh);mark('run-requested');await wait('restarted');
  v=await state();
  assert.equal(v.error,'INSTANCE_CHANGED');assert.equal(v.can_run,false);
  assert.equal(v.job_id,original);assert.equal(v.receipt,null);mark('stale-fenced');
  await wait('rebound');await refresh.click();v=await state();
  assert.ok(v.job,'historical read failed: '+JSON.stringify({error:v.error,review_unavailable:v.review_unavailable}));
  assert.equal(v.job.state,'RUNNING');assert.equal(v.job.job_id,original);
  assert.equal(v.review_unavailable,true);assert.equal(v.error,null);
  assert.equal(v.operator_evidence.status,'CONTEXT_MISMATCH');assert.equal(await reference.count(),0);
  assert.equal(v.receipt,null);assert.equal(v.can_run,false);assert.equal(await run.isDisabled(),true);
  assert.equal(v.decision,null);assert.equal(v.can_submit,false);
  for(const action of ['submit','run']){const denied=await post(action);assert.equal(denied.body.error,'APPROVAL_REQUIRED');assert.equal(denied.body.job.job_id,original);}
  mark('observed-uncertain');await wait('reconciled');await refresh.click();
 }
 const end=Date.now()+650000;
 for(;;){
  if(await view.getByText('Ricevuta verificata',{exact:true}).isVisible())break;
  if(Date.now()>end)throw Error('Receipt not observed');
  await delay(500);
  if(await refresh.isEnabled())await refresh.click();
 }
 v=await state();assert.equal(v.job.state,'SUCCEEDED');if(recovery){assert.equal(v.review_unavailable,true);assert.equal(v.error,null);}assert.equal(v.receipt.receipt_sha256,v.job.receipt_sha256);assert.equal(v.job.job_id,original);
 if(build){assert.match(v.receipt.receipt.binary_sha256,/^sha256:[a-f0-9]{64}$/);assert.equal(v.receipt.receipt.local_installation_state,'ready');}
 else{assert.equal(v.receipt.receipt.binary_sha256,null);assert.equal(v.receipt.receipt.local_installation_state,'source_only');}
 assert.equal(v.receipt.receipt.runtime_evaluated,false);assert.equal(v.receipt.receipt.actuation_enabled,false);
 assert.equal(await run.isDisabled(),true);assert.equal(await submit.isDisabled(),true);
 await page.reload();await view.getByText('Ricevuta verificata',{exact:true}).waitFor();
 assert.equal((await state()).job_id,original);assert.equal(await run.isDisabled(),true);
 if(recovery){
  const historical=v;mark('observed-success');await wait('restarted-again');
  const stale=await state();assert.equal(stale.error,'INSTANCE_CHANGED');assert.equal(stale.job,null);assert.equal(stale.receipt,null);
  assert.equal(stale.can_submit,false);assert.equal(stale.can_run,false);mark('stale-again');
  await wait('rebound-again');await page.reload();
  await view.getByText('Ricevuta verificata',{exact:true}).waitFor();v=await state();
  assert.equal(v.error,null);assert.equal(v.review_unavailable,true);assert.equal(v.decision,null);
  assert.equal(v.operator_evidence.status,'CONTEXT_MISMATCH');assert.equal(await reference.count(),0);
  assert.deepEqual(v.job,historical.job);assert.deepEqual(v.receipt,historical.receipt);
  assert.equal(v.can_submit,false);assert.equal(v.can_run,false);
  assert.equal(v.submit_attempted,true);assert.equal(v.run_attempted,true);
  for(const action of ['submit','run']){const denied=await post(action);assert.equal(denied.body.error,'APPROVAL_REQUIRED');assert.deepEqual(denied.body.job,v.job);}
  console.log('PASS second owner restart: same job/event sequence/receipt, stale instance fenced, no replay');
 }
 assert.deepEqual(legacy,[]);
 assert.ok(mutations.every(p=>p==='/manager-install-api'));
 writeFileSync(control+'/result.json',JSON.stringify(v));
 console.log('PASS native Chromium: '+profile+', exact independent approval, one explicit run, verified receipt and no fallback');
 }
}catch(e){
 writeFileSync(control+'/failure',String(e?.stack??e).slice(0,6000));throw e;
}finally{await browser.close();}
