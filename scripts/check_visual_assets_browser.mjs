/** Actual native Body/GLB over the existing RC archive import. CI only. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.VISUAL_PLAYWRIGHT_MODULE);
assert.equal(process.env.CI,'true');
const root=process.env.VISUAL_ASSET_FIXTURE_DIR,base='http://127.0.0.1:8188';
const hash=raw=>'sha256:'+createHash('sha256').update(raw).digest('hex');
const browser=await chromium.launch({headless:true,args:['--disable-dev-shm-usage']});
try{
 const ctx=await browser.newContext({viewport:{width:1360,height:900}}),api=ctx.request;
 const registry=await api.get(base+'/api/v1/robots');assert.equal(registry.headers()['x-openrgd-lab'],'console-025a');
 const rows=await registry.json();
 const headers={'X-OpenRGD-Console':'onboarding.v1',Origin:base};
 async function upload(name,status){
  const archive=await readFile(root+'/'+name);
  const res=await api.post(base+'/api/v1/models/import',{headers,multipart:{file:{name,mimeType:'application/zip',buffer:archive}}});
  assert.equal(res.status(),status,await res.text());
  if(status===201){const model=await res.json();assert.equal(model.source_sha256,hash(archive));return model;}
 }
 await upload('external.rgd',422);await upload('bad-hash.rgd',422);
 const model=await upload('static.rgd',201);
 const created=await api.post(base+'/api/v1/instances',{headers,data:{model_id:model.model_id,name:'GLB static synthetic fixture'}});
 assert.equal(created.status(),201);const robot=await created.json();
 const path=base+'/api/v1/robots/'+robot.id+'/visual-assets';
 const query='?'+new URLSearchParams({source_sha256:model.source_sha256});
 assert.equal((await api.get(path+'?source_sha256=sha256:'+'0'.repeat(64))).status(),409);
 const list=await api.get(path+query);assert.equal(list.status(),200,await list.text());const v=await list.json();
 assert.equal(v.status,'archive_verified_candidate');assert.equal(v.source_sha256,model.source_sha256);
 assert.equal(v.manifest_sha256,hash(Buffer.from(v.manifest_json)));
 assert.equal(v.physical_pose_verified,false);assert.equal(v.actuation_enabled,false);
 const manifest=JSON.parse(v.manifest_json);assert.equal(manifest.assets.length,2);
 for(const a of manifest.assets){
  const blob=await api.get(path+'/'+a.asset_id+query);
  assert.equal(blob.status(),200);assert.equal(blob.headers()['content-type'],'model/gltf-binary');
  assert.equal(blob.headers()['x-openrgd-asset-sha256'],a.sha256);assert.equal(hash(await blob.body()),a.sha256);
 }
 assert.equal((await api.get(path+'/not-declared'+query)).status(),404);
 const page=await ctx.newPage(),mutations=[],external=[];
 page.on('request',req=>{
  const u=new URL(req.url());
  if(u.protocol==='http:'||u.protocol==='https:'){if(u.origin!==base)external.push(req.url());}
  if(req.method()==='POST'&&u.pathname.startsWith('/api/'))mutations.push(req.url());
 });
 await page.goto(base+'/body?robot='+robot.id);
 const scope=page.getByTestId('workspace-context'),asset=page.getByTestId('body-visual-assets');
 await page.waitForFunction(({id,digest})=>{const e=document.querySelector('[data-testid="workspace-context"]');return e?.getAttribute('data-robot-id')===id&&e?.getAttribute('data-source-sha256')===digest&&e?.getAttribute('data-model-status')==='ready';},{id:robot.id,digest:model.source_sha256});
 await asset.getByLabel('Mostra mesh GLB',{exact:true}).check();
 await page.waitForFunction(()=>{const e=document.querySelector('[data-testid="body-visual-assets"]');return e?.getAttribute('data-status')==='ready'&&e?.getAttribute('data-mesh-count')==='2';});
 await asset.getByText('2 mesh caricate',{exact:true}).waitFor();
 // Actual GLTFLoader success with real binary geometry; WebGL availability
 // is a separate environment property, not physical robot acceptance.
 await page.getByLabel('Scheletro',{exact:true}).uncheck();
 await page.getByRole('button',{name:'Frontale +X',exact:true}).click();
 await page.getByRole('button',{name:'Evolution',exact:true}).click();
 assert.equal(await asset.count(),0,'current asset session must not leak into historical view');
 await page.getByRole('button',{name:'Modello corrente',exact:true}).click();
 await asset.waitFor();assert.equal(await asset.getAttribute('data-mesh-count'),'0');
 const foreign=rows.find(x=>x.rgd_model_id&&x.rgd_model_id!==model.model_id);assert.ok(foreign);
 await page.locator('#robot-selector').selectOption(foreign.id);
 await page.waitForFunction(id=>{const e=document.querySelector('[data-testid="workspace-context"]');return e?.getAttribute('data-robot-id')===id&&e?.getAttribute('data-model-status')==='ready';},foreign.id);
 assert.notEqual(await scope.getAttribute('data-source-sha256'),model.source_sha256);
 await asset.waitFor();assert.equal(await asset.getAttribute('data-mesh-count'),'0');
 assert.deepEqual(external,[]);assert.deepEqual(mutations,[]);
 console.log('PASS actual RGD import and SHA-bound GLB delivery, two static Three loader meshes, external/hash refusal, camera controls, model/history scope, no network/actuation');
}finally{await browser.close();}
