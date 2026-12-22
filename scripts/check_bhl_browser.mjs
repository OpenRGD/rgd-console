/** Actual native Body in isolated CI. Real source model, no physical robot. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.VISUAL_PLAYWRIGHT_MODULE);
assert.equal(process.env.CI,'true');
const root=process.env.BHL_REFERENCE_DIR,base='http://127.0.0.1:8188';
const report=JSON.parse(await readFile(root+'/report.json','utf8')),raw=await readFile(root+'/bhl-v1-reference.rgd');
assert.equal('sha256:'+createHash('sha256').update(raw).digest('hex'),report.archive_sha256);
const browser=await chromium.launch({headless:true,args:['--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
 const ctx=await browser.newContext({viewport:{width:1600,height:1000},deviceScaleFactor:1}),api=ctx.request;
 const registry=await api.get(base+'/api/v1/robots');
 assert.equal(registry.headers()['x-openrgd-lab'],'console-025a');
 const rows=await registry.json();
 assert.ok(rows.every(r=>['rc-lab-sim','rc-lab-unbound'].includes(r.id)||(r.id.startsWith('instance-')&&r.adapter_id==='console.unbound.v1')));
 const headers={'X-OpenRGD-Console':'onboarding.v1',Origin:base};
 const upload=await api.post(base+'/api/v1/models/import',{headers,multipart:{file:{name:'bhl-v1-reference.rgd',mimeType:'application/zip',buffer:raw}}});
 assert.equal(upload.status(),201,await upload.text());
 const model=await upload.json();
 assert.equal(model.source_sha256,report.archive_sha256);assert.equal(model.links.length,27);assert.equal(model.joints.length,26);
 const instance=await api.post(base+'/api/v1/instances',{headers,data:{model_id:model.model_id,name:'BHL V1 · CAD source reference'}});
 assert.equal(instance.status(),201);const robot=await instance.json();assert.equal(robot.adapter_id,'console.unbound.v1');
 const page=await ctx.newPage(),mutations=[],external=[],delivered=new Set(),browserErrors=[];
 page.on('request',req=>{
  const u=new URL(req.url());
  if((u.protocol==='http:'||u.protocol==='https:')&&u.origin!==base)external.push(req.url());
  if(req.method()!=='GET'&&u.pathname.startsWith('/api/'))mutations.push(req.url());
 });
 page.on('response',res=>{const u=new URL(res.url());if(u.origin===base&&/\/visual-assets\/[A-Za-z0-9_-]+$/.test(u.pathname)&&res.status()===200)delivered.add(u.pathname.split('/').pop());});
 page.on('pageerror',err=>browserErrors.push(String(err)));
 await page.goto(base+'/body?robot='+robot.id);
 const scope=page.getByTestId('workspace-context'),asset=page.getByTestId('body-visual-assets');
 await page.waitForFunction(({id,digest})=>{const e=document.querySelector('[data-testid="workspace-context"]');return e?.getAttribute('data-robot-id')===id&&e?.getAttribute('data-source-sha256')===digest&&e?.getAttribute('data-model-status')==='ready';},{id:robot.id,digest:model.source_sha256});
 await asset.getByLabel('Mostra mesh GLB',{exact:true}).check();
 const started=Date.now();
 await page.waitForFunction(()=>{const e=document.querySelector('[data-testid="body-visual-assets"]');return e?.getAttribute('data-status')==='ready'&&e?.getAttribute('data-mesh-count')==='26';},undefined,{timeout:120000});
 const loadMs=Date.now()-started;
 assert.equal(delivered.size,26);
 await asset.getByText('26 mesh caricate',{exact:true}).waitFor();
 await page.getByText('26/26 trasformazioni proiettate',{exact:false}).waitFor();
 await page.getByLabel('Scheletro',{exact:true}).uncheck();
 const canvas=page.locator('canvas').first();await canvas.waitFor({state:'visible'});
 await mkdir(root+'/screenshots',{recursive:true});
 for(const view of [['Frontale +X','front'],['Laterale +Y','side'],['Isometrica','isometric']]){
  await page.getByRole('button',{name:view[0],exact:true}).click();
  await page.waitForTimeout(600);
  await canvas.screenshot({path:root+'/screenshots/'+view[1]+'.png'});
 }
 await page.getByRole('button',{name:'Evolution',exact:true}).click();assert.equal(await asset.count(),0);
 await page.getByRole('button',{name:'Modello corrente',exact:true}).click();await asset.waitFor();assert.equal(await asset.getAttribute('data-mesh-count'),'0');
 const foreign=rows.find(x=>x.rgd_model_id&&x.rgd_model_id!==model.model_id);
 assert.ok(foreign);
 await page.locator('#robot-selector').selectOption(foreign.id);
 await page.waitForFunction(id=>{const e=document.querySelector('[data-testid="workspace-context"]');return e?.getAttribute('data-robot-id')===id&&e?.getAttribute('data-model-status')==='ready';},foreign.id);
 assert.notEqual(await scope.getAttribute('data-source-sha256'),model.source_sha256);
 await asset.waitFor();assert.equal(await asset.getAttribute('data-mesh-count'),'0');
 assert.deepEqual(external,[]);assert.deepEqual(mutations,[]);assert.deepEqual(browserErrors,[]);
 const status=await (await api.get(base+'/api/v1/status')).json();
 assert.equal(status.actuation_enabled,false);assert.equal(status.physical_runtime_connected,false);
 await writeFile(root+'/browser-receipt.json',JSON.stringify({archive_sha256:model.source_sha256,mesh_count:delivered.size,load_ms_ci_only:loadMs,webgl_canvas_captured:true,physical_pose_verified:false,actuation_enabled:false},null,2)+'\n');
 console.log('PASS native Chromium 26/26 source meshes loaded; actual canvas views captured; scope and authority preserved; CI load '+loadMs+' ms');
}finally{await browser.close();}
