/** Actual native Next.js + locked Rust client + owner relay/mTLS/Manager.
 * No request interception, fake registry, provider execution or host access.
 */
import assert from 'node:assert/strict';
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright';

const control='/tmp/qualification', base='http://127.0.0.1:8080';
const first=process.argv[2];
assert.match(first,/^[a-f0-9]{32}$/);
assert.equal(process.getuid(),24003);
for(const p of ['/tmp/state','/tmp/manager','/tmp/console','/tmp/local','/var/run/docker.sock'])assert.equal(existsSync(p),false);
const mark=name=>writeFileSync(control+'/'+name,'ok\n');
async function wait(name){
 const deadline=Date.now()+100_000;
 while(!existsSync(control+'/'+name)){
  if(Date.now()>deadline)throw Error('Phase timeout: '+name);
  await delay(100);
 }
}
const browser=await chromium.launch({headless:true,args:['--disable-dev-shm-usage']});
const legacyRequests=[],mutations=[],downloads=[];
let autonomous=true;
const context=await browser.newContext({viewport:{width:1360,height:900}});
const page=await context.newPage();
page.on('download',download=>downloads.push(download));
page.on('request',req=>{
 const path=new URL(req.url()).pathname;
 if(autonomous&&path==='/api/v1/modules/catalog')legacyRequests.push(path);
 if(req.method()==='POST'&&path.startsWith('/manager-api'))mutations.push(path);
});
const surface=page.getByTestId('autonomous-manager');
const inventory={view:'inventory',source:'LEGACY_LOCAL'};
const key={module_id:'org.openrgd.calibration',module_version:'0.2.0'};
const jobKeys=['event_sequence','job_id','mode','module_id','module_version','reason','receipt_sha256','state'];
async function http(q,status,code,method='GET',headers={}){
 const response=await context.request.fetch(base+'/manager-api?'+new URLSearchParams(q),{method,headers,timeout:20_000});
 assert.equal(response.status(),status,'unexpected status '+JSON.stringify(q));
 if(method==='POST'||method==='HEAD')return;
 assert.match(response.headers()['cache-control']??'',/no-store/);
 const body=await response.json();
 assert.equal(body.contract,'console.manager-bridge.v0.1-candidate');
 assert.equal(body.grants_authority,false);
 assert.doesNotMatch(JSON.stringify(body),/plan_sha256|plan_raw|request_raw|policy_raw|\/tmp\/|\.pem/);
 if(code){assert.equal(body.mode,'autonomous');assert.equal(body.state,'unavailable');assert.equal(body.code,code);}
 return body;
}
async function current(instance){
 const body=await http(inventory,200);
 assert.equal(body.mode,'autonomous');assert.equal(body.state,'ok');assert.equal(body.instance,instance);
 assert.deepEqual(body.discovery_sources,['LEGACY_LOCAL']);
 const row=body.entries.find(e=>e.module_id===key.module_id&&e.module_version===key.module_version);
 assert.ok(row);assert.equal(row.installable,false);assert.equal(row.local_status.installation,'absent');
 const life=await http({view:'lifecycle',instance,...key},200);
 assert.equal(life.instance,instance);assert.deepEqual([life.status.installation,life.status.activation,life.status.execution,life.status.health],['absent','disabled','unknown','unknown']);
 assert.equal(life.status.operational_status,'NOT_ESTABLISHED');assert.equal(life.status.physical_operation_verified,false);assert.equal(life.status.actuation_enabled,false);
 return body;
}
async function uiInventory(instance){
 await surface.getByRole('button',{name:/Catalogo ·/}).waitFor();
 const provenance=surface.locator('details').filter({hasText:'Provenienza della vista'});
 await provenance.locator('summary').click();
 await provenance.getByText('Istanza del servizio: '+instance,{exact:true}).waitFor();
 assert.equal(await surface.getByRole('button',{name:/Installa|Conferma e compila/}).count(),0);
}
async function refresh(){
 const reply=page.waitForResponse(r=>new URL(r.url()).pathname==='/manager-api'&&new URL(r.url()).searchParams.get('view')==='inventory');
 await surface.getByRole('button',{name:'Aggiorna',exact:true}).click();
 return reply;
}
async function unavailable(phase){
 const res=await refresh();
 assert.equal(res.status(),503,phase);
 await surface.getByRole('alert').filter({hasText:'Manager non raggiungibile o risposta non verificabile.'}).waitFor();
 assert.equal(await surface.getByRole('button',{name:/Catalogo ·/}).count(),0);
 assert.equal(await surface.getByRole('button',{name:'Operazioni',exact:true}).count(),0);
 assert.equal(await page.getByRole('heading',{name:'Universal Module Manager',exact:true}).count(),0);
 assert.equal(await surface.getByRole('button',{name:/Installa|Conferma e compila/}).count(),0);
 assert.deepEqual(legacyRequests,[]);
 console.log('PASS browser '+phase+': unavailable, no stale catalog or fallback');
}
try{
 await page.goto(base+'/modules');
 await surface.waitFor();
 await uiInventory(first);
 await current(first);
 // Real UI selection and exact lifecycle, no second robot selector.
 await surface.getByLabel('Cerca modulo o versione').fill('calibration');
 await surface.getByRole('button',{name:/org\.openrgd\.calibration · 0\.2\.0/}).click();
 await surface.getByTestId('manager-lifecycle').getByText('Disabilitato',{exact:true}).waitFor();
 await surface.getByText('Stato operativo: non accertato.',{exact:true}).waitFor();
 const preparation=surface.getByTestId('manager-installation-draft');
 await preparation.getByText('Autorizzazione non disponibile',{exact:true}).waitFor();
 const mode=preparation.getByLabel('Modalità richiesta',{exact:true});
 const exportButton=preparation.getByRole('button',{name:'Esporta richiesta JSON',exact:true});
 assert.equal(await exportButton.isDisabled(),true);
 for(const value of ['source_only','build']){
  await mode.selectOption(value);
  const [download]=await Promise.all([page.waitForEvent('download'),exportButton.click()]);
  await download.saveAs(control+'/request-'+value+'.json');
  const bytes=readFileSync(control+'/request-'+value+'.json','utf8');
  assert.deepEqual(JSON.parse(bytes),{schema_version:'openrgd.legacy-install-request.v0.1-candidate',...key,mode:value,grants_authority:false});
  await preparation.getByRole('status').filter({hasText:'Nessun job inviato'}).waitFor();
 }
 assert.equal(downloads.length,2);
 console.log('PASS exact non-authorizing request downloads in both modes; actual Manager revalidated');
 // Actual UI cursor pagination through 17 audited owner job records.
 await surface.getByRole('button',{name:'Operazioni',exact:true}).click();
 await surface.getByText('Pagina 1',{exact:true}).waitFor();
 assert.equal(await surface.getByText('Annullato',{exact:true}).count(),16);
 assert.equal(await surface.getByRole('button',{name:'Precedente',exact:true}).isDisabled(),true);
 await surface.getByRole('button',{name:'Successiva',exact:true}).click();
 await surface.getByText('Pagina 2',{exact:true}).waitFor();
 await surface.getByText('In coda',{exact:true}).waitFor();
 await surface.getByText('Richiesta registrata; nessuna installazione eseguita.',{exact:true}).waitFor();
 await surface.getByRole('button',{name:'Aggiorna operazioni',exact:true}).click();
 await surface.getByText('Pagina 2',{exact:true}).waitFor();
 await surface.getByText('In coda',{exact:true}).waitFor();
 assert.equal(await surface.getByRole('button',{name:'Successiva',exact:true}).isDisabled(),true);
 await surface.getByRole('button',{name:'Precedente',exact:true}).click();
 await surface.getByText('Pagina 1',{exact:true}).waitFor();
 const jobs=await http({view:'jobs',instance:first,limit:'16'},200);
 assert.equal(jobs.jobs.length,16);
 assert.ok(jobs.jobs.every(j=>JSON.stringify(Object.keys(j).sort())===JSON.stringify(jobKeys)));
 assert.ok(jobs.jobs.every(j=>j.state==='CANCELLED'));
 const oldCursor=jobs.next_after_job_id;assert.match(oldCursor,/^[a-f0-9]{32}$/);
 const rest=await http({view:'jobs',instance:first,limit:'16',after:oldCursor},200);
 assert.equal(rest.jobs.length,1);assert.equal(rest.jobs[0].state,'QUEUED');assert.equal(rest.next_after_job_id,null);
 await http({view:'inventory',source:'CATALOG_PREVIEW'},409,'SOURCE_UNAVAILABLE');
 await http({...inventory,method:'jobs.run'},400,'INVALID_QUERY');
 await http([['view','inventory'],['source','LEGACY_LOCAL'],['source','CATALOG_PREVIEW']],400,'INVALID_QUERY');
 await http(inventory,403,'ORIGIN_REJECTED','GET',{Origin:'https://example.invalid'});
 await http(inventory,403,'ORIGIN_REJECTED','GET',{'Sec-Fetch-Site':'cross-site'});
 await http(inventory,403,'ORIGIN_REJECTED','GET',{Host:'example.invalid'});
 await http(inventory,405,undefined,'POST');
 await http(inventory,405,undefined,'HEAD');
 assert.deepEqual(legacyRequests,[]);assert.deepEqual(mutations,[]);
 console.log('PASS native UI inventory, lifecycle, job pagination and HTTP/authority guards');
 // Keep a selected release and pending non-authorizing mode across the outage.
 await surface.getByRole('button',{name:/Catalogo ·/}).click();
 await surface.getByRole('button',{name:/org\.openrgd\.calibration · 0\.2\.0/}).click();
 await surface.getByText('Stato operativo: non accertato.',{exact:true}).waitFor();
 await mode.selectOption('source_only');
 mark('active-ok');

 await wait('offline');
 await exportButton.click();
 await preparation.getByRole('alert').filter({hasText:'Nessun file esportato'}).waitFor();
 assert.equal(downloads.length,2);
 console.log('PASS disconnected Manager: no stale request export');
 await unavailable('owner stopped');mark('offline-ok');
 await wait('stale');await unavailable('owner replaced, relay still bound to old instance');mark('stale-ok');
 await wait('rebound');
 const second=readFileSync(control+'/rebound-instance','utf8').trim();
 assert.match(second,/^[a-f0-9]{32}$/);assert.notEqual(first,second);
 // Same browser session, old instance/cursor cannot bind to replacement.
 await http({view:'jobs',instance:first,after:oldCursor,limit:'16'},409,'SERVICE_CHANGED');
 await http({view:'lifecycle',instance:first,...key},409,'SERVICE_CHANGED');
 assert.equal((await refresh()).status(),200);
 await uiInventory(second);
 await current(second);
 assert.equal(await surface.getByRole('button',{name:'Operazioni',exact:true}).isVisible(),true);
 assert.equal(await surface.getByText('Pagina 2',{exact:true}).count(),0);
 assert.deepEqual(legacyRequests,[]);
 console.log('PASS explicit relay rebind; stale instance/cursor rejected, fresh UI scope');
 mark('rebound-ok');

 await wait('stopped');await unavailable('relay and owner stopped');mark('stopped-ok');
 await wait('legacy');
 // Explicit server-side opt-out, not an automatic fallback. The actual
 // native legacy component is rendered; no old backend is fabricated.
 autonomous=false;
 const legacyMode=await http(inventory,200);
 assert.deepEqual(legacyMode,{contract:'console.manager-bridge.v0.1-candidate',grants_authority:false,mode:'legacy'});
 await page.reload();
 await page.getByRole('heading',{name:'Universal Module Manager',exact:true}).waitFor();
 assert.equal(await surface.count(),0);
 assert.deepEqual(legacyRequests,[]);assert.deepEqual(mutations,[]);
 console.log('PASS explicit opt-out: existing legacy surface; no legacy service/prefix migrated');
 mark('complete');
}catch(error){
 writeFileSync(control+'/failure',String(error?.stack??error).slice(0,6000));
 throw error;
}finally{await browser.close();}
