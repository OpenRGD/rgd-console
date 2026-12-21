/** Actual normal RC browser, CI synthetic only. No physical source, no runtime activation. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.VISUAL_PLAYWRIGHT_MODULE);
const base='http://127.0.0.1:8188';
const browser=await chromium.launch({headless:true,args:['--disable-dev-shm-usage']});
try{
 const context=await browser.newContext({viewport:{width:1360,height:900}});
 const api=context.request;
 const registry=await api.get(base+'/api/v1/robots');
 assert.equal(registry.headers()['x-openrgd-lab'],'console-025a');
 assert.equal(registry.status(),200);
 const rows=await registry.json(), imported=rows.filter(r=>r.id.startsWith('instance-')&&r.rgd_model_id);
 assert.equal(imported.length,2);
 const [a,b]=imported;assert.notEqual(a.rgd_model_id,b.rgd_model_id);
 const created=await api.post(base+'/api/v1/instances',{headers:{'X-OpenRGD-Console':'onboarding.v1',Origin:base},data:{model_id:a.rgd_model_id,name:'Same model distinct fixture'}});
 assert.equal(created.status(),201);const c=await created.json();assert.notEqual(c.id,a.id);
 const page=await context.newPage();
 const sockets=[],modelGets=[],uploads=[];
 page.on('websocket',ws=>{if(ws.url().includes('/api/v1/stream?'))sockets.push(ws.url());});
 page.on('request',req=>{if(/\/api\/v1\/robots\/[^/]+\/model$/.test(new URL(req.url()).pathname))modelGets.push(req.url());
  if(req.method()==='POST'&&req.url().includes('/models/import'))uploads.push(req.url());});
 const badge=()=>page.getByTestId('workspace-context');
 async function scope(robot,modelStatus='ready'){
  await page.waitForFunction(({id,model,status})=>{const e=document.querySelector('[data-testid="workspace-context"]');return e?.getAttribute('data-robot-id')===id&&e?.getAttribute('data-model-status')===status&&e?.getAttribute('data-model-id')===model;},{id:robot.id,model:statusModel(robot,modelStatus),status:modelStatus});
 }
 function statusModel(robot,status){return status==='ready'?robot.rgd_model_id:'';}
 await page.goto(base+'/overview?robot='+a.id);await scope(a);
 const originalDigest=await badge().getAttribute('data-source-sha256');assert.match(originalDigest,/^sha256:[a-f0-9]{64}$/);
 // Real task navigation uses the selected imported model and the real local Registry.
 const workbench=page.getByTestId('operator-workbench');
 await workbench.waitFor();
 await page.getByTestId('workbench-model').getByRole('link',{name:'Esamina il modello',exact:true}).click();await page.waitForURL('**/body');await scope(a);
 await page.getByRole('link',{name:'Apri Robot Live'}).click();await page.waitForURL('**/live');await scope(a);
 assert.equal(await badge().getAttribute('data-source-sha256'),originalDigest);
 await page.getByRole('link',{name:'Torna alla Console'}).click();await page.waitForURL('**/overview');await scope(a);
 assert.equal(modelGets.filter(u=>u.endsWith('/'+a.id+'/model')).length,1,'one model read across routes');
 assert.equal(sockets.filter(u=>u.endsWith('robot_id='+a.id)).length,1,'one stream across routes');
 await page.locator('#robot-selector').selectOption(c.id);await scope(c);
 assert.equal(await badge().getAttribute('data-source-sha256'),originalDigest);
 await page.locator('#robot-selector').selectOption(b.id);await scope(b);
 assert.notEqual(await badge().getAttribute('data-source-sha256'),originalDigest);
 await page.reload();await scope(b);
 // Explicit unknown ID never falls back to the persisted selection.
 await page.goto(base+'/overview?robot=missing-fixture');await page.getByRole('alert').filter({hasText:'Robot richiesto non presente'}).waitFor();await scope({id:'',rgd_model_id:null},'none');
 assert.equal(await page.locator('#robot-selector').inputValue(),'');
 await page.locator('#robot-selector').selectOption(a.id);await scope(a);
 const noModel=rows.find(r=>!r.rgd_model_id);assert.ok(noModel);
 await page.locator('#robot-selector').selectOption(noModel.id);await scope(noModel,'none');
 await page.getByTestId('workbench-model').getByRole('link',{name:'Gestisci modello',exact:true}).waitFor();
 // Simulate delayed model response and an invalid cross-model response at the browser boundary.
 let release, started;const startedPromise=new Promise(r=>{started=r;});const held=new Promise(r=>{release=r;});
 await page.route('**/api/v1/robots/'+a.id+'/model',async route=>{const response=await route.fetch();started();await held;await route.fulfill({response}).catch(()=>{});});
 await page.locator('#robot-selector').selectOption(a.id);await startedPromise;
 await page.locator('#robot-selector').selectOption(b.id);await scope(b);release();
 await page.waitForTimeout(200);await scope(b);
 await page.unroute('**/api/v1/robots/'+a.id+'/model');
 await page.route('**/api/v1/robots/'+a.id+'/model',async route=>{const response=await api.get(base+'/api/v1/robots/'+b.id+'/model');await route.fulfill({status:200,contentType:'application/json',body:await response.text()});});
 await page.locator('#robot-selector').selectOption(a.id);await scope(a,'unavailable');
 await page.unroute('**/api/v1/robots/'+a.id+'/model');
 await page.locator('#robot-selector').selectOption(b.id);await scope(b);
 // Back/forward unscoped links maintain the active workspace; explicit URL selects the requested ID.
 await page.getByRole('link',{name:'Body',exact:true}).click();await scope(b);
 await page.goBack();await scope(b);
 await page.goForward();await scope(b);
 // Native Visual Studio reuses the selected robot, model and socket; no free-text scope.
 const modelReadsBefore=modelGets.length, socketsBefore=sockets.length;
 await page.getByRole('link',{name:'Visual Studio',exact:true}).click();await page.waitForURL('**/visual-effects');await scope(b);
 const studio=page.getByTestId('native-visual-scope');
 await studio.waitFor();
 assert.equal(await studio.getAttribute('data-robot-id'),b.id);
 assert.equal(await page.locator('#robot-selector').count(),1);
 assert.equal(await page.getByLabel(/Ambito anteprima/).count(),0);
 assert.equal(await page.getByRole('button',{name:'Simula la sequenza',exact:true}).isDisabled(),true);
 assert.equal(modelGets.length,modelReadsBefore,'no additional model read on entering native Studio');
 assert.equal(sockets.length,socketsBefore,'no additional stream on entering native Studio');
 let rejectNext=false;
 page.on('dialog',async dialog=>{if(rejectNext){rejectNext=false;await dialog.dismiss();}else await dialog.accept();});
 const title=page.getByLabel('Nome della sequenza',{exact:true});
 await title.fill('Draft scoped to B');
 rejectNext=true;
 await page.locator('#robot-selector').selectOption(a.id);await scope(b);
 assert.equal(await page.locator('#robot-selector').inputValue(),b.id);
 assert.equal(await title.inputValue(),'Draft scoped to B');
 // The same-model instance receives its own editor, not another robot's draft.
 await page.locator('#robot-selector').selectOption(a.id);await scope(a);
 await page.waitForFunction(id=>document.querySelector('[data-testid="native-visual-scope"]')?.getAttribute('data-robot-id')===id,a.id);
 assert.notEqual(await title.inputValue(),'Draft scoped to B');
 await title.fill('Draft scoped to A');
 await page.getByRole('tab',{name:'Scene e regole',exact:true}).click();
 const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Esporta profilo JSON',exact:true}).click()]);
 const exported=await readFile(await download.path());
 assert.equal(JSON.parse(exported.toString()).robot_id,a.id);
 await page.locator('#robot-selector').selectOption(c.id);await scope(c);
 await page.waitForFunction(id=>document.querySelector('[data-testid="native-visual-scope"]')?.getAttribute('data-robot-id')===id,c.id);
 assert.equal(await studio.getAttribute('data-model-digest'),originalDigest);
 assert.notEqual(await title.inputValue(),'Draft scoped to A');
 await page.getByRole('tab',{name:'Scene e regole',exact:true}).click();
 await page.getByLabel('Scegli profilo Visual Studio JSON').setInputFiles({name:'foreign-profile.json',mimeType:'application/json',buffer:exported});
 await page.getByRole('status').filter({hasText:'Import rifiutato'}).waitFor();
 assert.equal(await studio.getAttribute('data-robot-id'),c.id);
 // A registered model-less instance can preview, but unknown IDs cannot open a substitute editor.
 await page.locator('#robot-selector').selectOption(noModel.id);await scope(noModel,'none');
 await page.waitForFunction(id=>document.querySelector('[data-testid="native-visual-scope"]')?.getAttribute('data-robot-id')===id,noModel.id);
 assert.equal(await studio.getAttribute('data-model-digest'),'');
 await page.goto(base+'/visual-effects?robot=missing-fixture');
 await page.getByRole('alert').filter({hasText:'Robot richiesto non presente'}).waitFor();
 assert.equal(await studio.count(),0);
 await page.getByRole('region',{name:'Visual Studio non disponibile'}).waitFor();
 assert.equal(await page.getByLabel(/Ambito anteprima/).count(),0);
 // Native CAL: actual RC has no installed CAL package. No new import, duplicate selector or automatic inspect.
 await page.goto(base+'/body?robot='+a.id);await scope(a);
 const calReads=modelGets.length,calSockets=sockets.length;
 const inspections=[];page.on('request',req=>{if(req.method()==='POST'&&/\/calibration.*\/inspect$/.test(new URL(req.url()).pathname))inspections.push(req.url());});
 await page.getByRole('link',{name:'Calibration Studio',exact:true}).click();await page.waitForURL('**/calibration');await scope(a);
 const cal=page.getByTestId('native-calibration-scope'),run=page.getByRole('button',{name:'Ispeziona profilo RGD',exact:true});
 const calVersion=page.getByLabel('Versione Calibration',{exact:true});
 await cal.waitFor();await page.getByRole('status').filter({hasText:'Nessun report salvato'}).waitFor();
 assert.equal(await cal.getAttribute('data-source-sha256'),originalDigest);
 assert.equal(await page.locator('#robot-selector').count(),1);assert.equal(await page.locator('#calibration-robot').count(),0);
 assert.equal(await run.isDisabled(),true);assert.equal(modelGets.length,calReads);assert.equal(sockets.length,calSockets);
 assert.notEqual(await page.getByTestId('cal-version-0.2.1').getAttribute('data-availability'),'ready');
 await calVersion.selectOption('0.2.1');await page.getByRole('status').filter({hasText:'Nessun report salvato'}).waitFor();assert.ok(await run.isDisabled());
 await page.getByRole('link',{name:'Gestisci installazioni in Modules',exact:true}).click();await page.waitForURL('**/modules');await scope(a);
 assert.equal(await page.getByLabel('Versione Calibration',{exact:true}).count(),0);
 await page.getByRole('link',{name:'Apri Calibration Studio',exact:true}).click();await page.waitForURL('**/calibration');await cal.waitFor();
 assert.equal(await cal.getAttribute('data-robot-id'),a.id);
 // Intercept browser responses only to verify correlation and delayed result handling. No CAL execution or writes in this fixture test.
 const stamp='2026-11-29T00:00:00Z',evidence='declared_profile_only_not_physical_observation';
 const fixtureReport={schema_version:'console.calibration-inspection.v0.4b',robot_id:a.id,source_model_id:a.rgd_model_id,source_profile_sha256:originalDigest,source_integrity:'canonical_not_verified',generated_at:stamp,evidence_class:evidence,actuation_enabled:false,physical_calibration_certified:false,inspection:{inspection_contract:'console.passive-calibration.v0.4b',module_id:'org.openrgd.calibration',module_version:'0.2.0',binary_sha256:'sha256:'+'b'.repeat(64),evidence_class:evidence,actuation_enabled:false,physical_calibration_certified:false,report:{report_version:'0.2.0',model_id:'synthetic-ui-report',profile_id:null,profile_state:null,profile_binding:'no_profile',export_preview:null,coverage:{candidate_fields:0,declared_fields:0,saved_evidence_fields:0,without_saved_measurements:0,without_declared_values:0},current_robot_position_observed:false,physical_drift_evaluated:false,claims_physical_calibration_certified:false,parameters:[],findings:[],source_digests:[{role:'description',path:'description.jsonc',raw_file_sha256:'c'.repeat(64)}]}}};
 const lastA='**/api/v1/robots/'+a.id+'/calibration/last',lastC='**/api/v1/robots/'+c.id+'/calibration/last';
 const reloadLast=page.getByRole('button',{name:'Ricarica ultimo report',exact:true});
 await page.route(lastA,route=>route.fulfill({json:fixtureReport}));
 await reloadLast.click();
 const report=page.getByTestId('calibration-report');await report.waitFor();assert.equal(await report.getAttribute('data-robot-id'),a.id);
 assert.ok(await run.isDisabled(),'saved report does not enable software');
 await page.route(lastC,route=>route.fulfill({json:fixtureReport}));
 await page.locator('#robot-selector').selectOption(c.id);await scope(c);
 await page.getByRole('alert').filter({hasText:'Report storico non compatibile'}).waitFor();
 assert.equal(await report.count(),0,'same model does not admit another instance report');
 await page.unroute(lastC);await page.unroute(lastA);
 let calRelease,calStarted;const calHeld=new Promise(r=>{calRelease=r;}),calStartedPromise=new Promise(r=>{calStarted=r;});
 await page.route(lastA,async route=>{calStarted();await calHeld;await route.fulfill({json:fixtureReport}).catch(()=>{});});
 await page.locator('#robot-selector').selectOption(a.id);await calStartedPromise;
 await page.locator('#robot-selector').selectOption(b.id);await scope(b);calRelease();
 await page.getByRole('status').filter({hasText:'Nessun report salvato'}).waitFor();
 assert.equal(await report.count(),0);await page.unroute(lastA);
 assert.equal(inspections.length,0,'navigation, version selection and historical reads never execute CAL');
 // Browser-only synthetic ready/status and response fixture. The actual RC registry/cache remain unchanged.
 const bridgeMode=await api.get(base+'/manager-api?view=inventory&source=LEGACY_LOCAL');assert.equal(bridgeMode.status(),200);assert.deepEqual(await bridgeMode.json(),{contract:'console.manager-bridge.v0.1-candidate',grants_authority:false,mode:'legacy'});
 const actualCatalog=await (await api.get(base+'/api/v1/modules/catalog')).json();
 const oldEntry=actualCatalog.catalog.find(e=>e.descriptor.id==='org.openrgd.calibration'&&e.descriptor.version==='0.2.0');
 assert.ok(oldEntry);
 const fixtureCatalog={...actualCatalog,catalog:[{...oldEntry,installation:{state:'ready',binary_sha256:fixtureReport.inspection.binary_sha256}}]};
 const catalogPath='**/api/v1/modules/catalog';
 await page.route(catalogPath,route=>route.fulfill({json:fixtureCatalog}));
 await page.getByRole('button',{name:'Aggiorna disponibilità software',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('[data-testid="cal-version-0.2.0"]')?.getAttribute('data-availability')==='ready');
 await page.locator('#robot-selector').selectOption(a.id);await scope(a);
 await calVersion.selectOption('0.2.0');await page.getByRole('status').filter({hasText:'Nessun report salvato'}).waitFor();
 const vReport={...fixtureReport,schema_version:'console.calibration-inspection.versioned.v0.1-candidate',inspection:{...fixtureReport.inspection,inspection_contract:'console.passive-calibration.versioned.v0.1-candidate',source_commit:oldEntry.descriptor.source.commit_sha}};
 const inspectPattern=/\/api\/v1\/robots\/[^/]+\/calibration(?:\/versioned\/[^/]+)?\/inspect$/;
 const fixturePosts=[];let holdPost=false,postRelease,postStarted;
 const postHeld=new Promise(r=>{postRelease=r;}),postStartedPromise=new Promise(r=>{postStarted=r;});
 await page.route(inspectPattern,async route=>{
  const request=route.request();fixturePosts.push({url:new URL(request.url()).pathname,body:request.postDataJSON()});
  if(holdPost){postStarted();await postHeld;}
  await route.fulfill({json:vReport}).catch(()=>{});
 });
 await run.click();await report.waitFor();
 assert.equal(await report.getAttribute('data-version'),'0.2.0');
 assert.deepEqual(fixturePosts[0],{url:'/api/v1/robots/'+a.id+'/calibration/versioned/0.2.0/inspect',body:{module_id:'org.openrgd.calibration',module_version:'0.2.0'}});
 holdPost=true;await run.click();await postStartedPromise;
 await page.locator('#robot-selector').selectOption(b.id);await scope(b);
 postRelease();await page.getByRole('status').filter({hasText:'Nessun report salvato'}).waitFor();
 assert.equal(await report.count(),0,'late explicit inspection may not become another instance report');
 assert.equal(fixturePosts.length,2);assert.deepEqual(fixturePosts[1],fixturePosts[0]);assert.equal(inspections.length,2);
 await page.unroute(inspectPattern);await page.unroute(catalogPath);
 await page.locator('#robot-selector').selectOption(noModel.id);await scope(noModel,'none');
 await page.getByTestId('calibration-unavailable').waitFor();assert.equal(await cal.count(),0);
 await page.goto(base+'/calibration?robot=missing-fixture');await page.getByRole('alert').filter({hasText:'Robot richiesto non presente'}).waitFor();
 assert.equal(await cal.count(),0);assert.equal(inspections.length,2,'only the two intercepted explicit synthetic inspections');
 assert.equal(uploads.length,0,'navigation never imports a robot again');
 console.log('PASS native CAL: actual unavailable software, shared model/socket, explicit version, manager separation, synthetic cached/fresh-report scope, explicit versioned POST and late-response refusal, missing model and unknown robot, no automatic inspection');
 console.log('PASS native Visual: same Workspace model/WS, cancel switch, same-model distinct editor, cross-robot file refusal, model-less and unknown selection');
 console.log('PASS Workspace: shared model + stream, distinct same-model instances, explicit invalid selection, reload/back/forward, missing model, delayed/wrong model, no reimport');
}finally{await browser.close();}
