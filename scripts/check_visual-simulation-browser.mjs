/** Regression through the actual hydrated browser UI and pinned Python lab. */
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';
const modulePath=process.env.VISUAL_PLAYWRIGHT_MODULE;
if(!modulePath)throw Error('Explicit test-only Playwright installation required');
const {chromium}=await import(pathToFileURL(join(modulePath,'index.mjs')).href);
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:1440,height:1000}});
 page.setDefaultTimeout(15000);
 page.on('dialog',dialog=>dialog.accept());
 await page.goto('http://127.0.0.1:3111/visual-effects');
 const author=page.getByRole('region',{name:'Laboratorio sequenze espressive'});
 const timeline=page.getByRole('region',{name:'Expression Timeline Studio'});
 const states=author.locator('label').filter({hasText:'Cosa sta facendo?'}).locator('select');
 const rows=timeline.locator('tbody tr');
 const phases=()=>timeline.locator('tbody td:nth-child(3)').allTextContents();
 const gestures=()=>timeline.locator('tbody td:nth-child(4)').allTextContents();
 const rings=()=>timeline.locator('tbody td:nth-child(7)').allTextContents();
 await author.getByText('Motore Python pronto',{exact:true}).waitFor();
 assert.equal(await states.count(),6);
 async function simulate(){
  const response=page.waitForResponse(r=>r.url().endsWith('/__visual_simulation/run')&&r.request().method()==='POST');
  await author.getByRole('button',{name:'Simula la sequenza',exact:true}).click();
  const r=await response;assert.equal(r.status(),200);
  await timeline.getByText('Simulazione locale ·',{exact:false}).waitFor();
  await rows.nth(5).waitFor();
  assert.equal(await rows.count(),6);
  return (await r.json()).frames;
 }
 const original=await simulate();
 assert.deepEqual(await phases(),['idle','idle','listening','thinking','speaking','idle']);
 // Reproduce the operator's edits, rather than assuming all gestures disappear.
 for(let i=0;i<6;i++)await states.nth(i).selectOption('idle');
 await timeline.locator('table').waitFor({state:'detached'});
 const uniform=await simulate();
 assert.notEqual(uniform[0].session_id,original[0].session_id);
 assert.deepEqual(await phases(),Array(6).fill('idle'));
 assert.ok((await gestures()).some(x=>x!=='—'));
 assert.deepEqual((await rings()).map(x=>x.trim()),Array(6).fill('#FFFFFF'));
 // The explicit base-only experiment removes requests and special settings.
 await author.locator('label').filter({hasText:'Stato base per tutti'}).locator('select').selectOption('thinking');
 await author.getByRole('button',{name:'Solo stato base',exact:true}).click();
 await timeline.locator('table').waitFor({state:'detached'});
 const base=await simulate();
 assert.notEqual(base[0].session_id,uniform[0].session_id);
 assert.deepEqual(await phases(),Array(6).fill('thinking'));
 assert.deepEqual(await gestures(),Array(6).fill('—'));
 assert.deepEqual((await rings()).map(x=>x.trim()),Array(6).fill('#9600FF'));
 // A fixed demo is explicitly labeled and must not remain after an edit.
 await timeline.locator('summary').filter({hasText:'Demo originali'}).click();
 await timeline.getByRole('button',{name:'Demo: Il primo saluto',exact:true}).click();
 await timeline.getByText('Demo · Il primo saluto',{exact:true}).waitFor();
 await states.nth(0).selectOption('speaking');
 await timeline.locator('table').waitFor({state:'detached'});
 const edited=await simulate();
 assert.equal(edited[0].composition.functional_scene,'speaking');
 assert.deepEqual(await phases(),['speaking',...Array(5).fill('thinking')]);
 console.log(JSON.stringify({browser:'chromium',actualHttp:true,original:6,uniformWithGestures:6,uniformBaseOnly:6,staleDemoCleared:true,editedRerun:6,newSessionEachRun:true,physicalAuthority:false}));
}finally{await browser.close();}
