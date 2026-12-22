/** Actual RC import, selected workspace and native E.5 reader. CI only. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.VISUAL_PLAYWRIGHT_MODULE);
assert.equal(process.env.CI,'true');
const root=process.env.EVOL_CONSOLE_EXPORT_DIR,base='http://127.0.0.1:8188';
const raw=await readFile(root+'/comparison.json'),archive=await readFile(root+'/reference.rgd'),expected=(await readFile(root+'/comparison.sha256','utf8')).trim();
const browser=await chromium.launch({headless:true,args:['--disable-dev-shm-usage']});
try{
 const ctx=await browser.newContext({viewport:{width:1360,height:900}}),api=ctx.request;
 const registry=await api.get(base+'/api/v1/robots');assert.equal(registry.headers()['x-openrgd-lab'],'console-025a');
 const rows=await registry.json();
 const headers={'X-OpenRGD-Console':'onboarding.v1',Origin:base};
 const upload=await api.post(base+'/api/v1/models/import',{headers,multipart:{file:{name:'reference.rgd',mimeType:'application/zip',buffer:archive}}});
 assert.equal(upload.status(),201,await upload.text());const model=await upload.json();
 async function instance(name){const res=await api.post(base+'/api/v1/instances',{headers,data:{model_id:model.model_id,name}});assert.equal(res.status(),201);return res.json();}
 const a=await instance('EVOL fixture A'),b=await instance('EVOL fixture B');
 const page=await ctx.newPage(),mutations=[];
 page.on('request',req=>{if(req.method()==='POST'&&new URL(req.url()).pathname.startsWith('/api/'))mutations.push(req.url());});
 await page.goto(base+'/body?robot='+a.id);
 const scope=page.getByTestId('workspace-context');
 await page.waitForFunction(({id,digest})=>{const e=document.querySelector('[data-testid="workspace-context"]');return e?.getAttribute('data-robot-id')===id&&e?.getAttribute('data-model-status')==='ready'&&e?.getAttribute('data-source-sha256')===digest;},{id:a.id,digest:model.source_sha256});
 await page.getByRole('button',{name:'Evolution',exact:true}).click();
 const panel=page.getByTestId('evol-review-scope'),ready=page.getByTestId('evol-comparison-ready');
 await panel.waitFor();
 async function load(bytes=raw,digest=expected){await panel.getByLabel('Documento EVOL JSON',{exact:true}).setInputFiles({name:'comparison.json',mimeType:'application/json',buffer:bytes});await panel.getByLabel('SHA-256 atteso del documento',{exact:true}).fill(digest);await panel.getByRole('button',{name:'Consulta confronto EVOL',exact:true}).click();}
 await load();await ready.waitFor();
 const preview=page.getByTestId('evol-historical-preview');
 await preview.getByText('1/1 trasformazioni proiettate',{exact:false}).waitFor();
 await ready.getByRole('button',{name:/^B · r1/}).click();
 await preview.getByText('2/2 trasformazioni proiettate',{exact:false}).waitFor();
 assert.equal(await scope.getAttribute('data-source-sha256'),model.source_sha256);
 await page.locator('#robot-selector').selectOption(b.id);
 await page.waitForFunction(id=>document.querySelector('[data-testid="workspace-context"]')?.getAttribute('data-robot-id')===id,b.id);
 assert.equal(await ready.count(),0,'same archive on another instance must not share local review');
 await page.getByRole('button',{name:'Evolution',exact:true}).click();
 await panel.waitFor();
 await load(raw,'sha256:'+'0'.repeat(64));
 await panel.getByRole('status').filter({hasText:'Digest del documento non corrispondente'}).waitFor();
 assert.equal(await ready.count(),0);
 await load();await ready.waitFor();
 await page.getByRole('button',{name:'Modello corrente',exact:true}).click();
 assert.equal(await ready.count(),0);
 assert.equal(await scope.getAttribute('data-source-sha256'),model.source_sha256);
 await page.getByRole('button',{name:'Evolution',exact:true}).click();
 assert.equal(await ready.count(),0,'returning to review must not silently restore stale file');
 const foreign=rows.find(x=>x.rgd_model_id&&x.rgd_model_id!==model.model_id);assert.ok(foreign);
 await page.locator('#robot-selector').selectOption(foreign.id);
 await page.waitForFunction(id=>{const e=document.querySelector('[data-testid="workspace-context"]');return e?.getAttribute('data-robot-id')===id&&e?.getAttribute('data-model-status')==='ready';},foreign.id);
 await page.getByRole('button',{name:'Evolution',exact:true}).click();await panel.waitFor();
 await load();await panel.getByRole('status').filter({hasText:'Archivio o topologia'}).waitFor();
 assert.equal(await ready.count(),0);assert.deepEqual(mutations,[]);
 console.log('PASS actual EVOL artifact import, A/B nominal comparison, exact digest, selection isolation, foreign archive refusal and no mutations');
}finally{await browser.close();}
