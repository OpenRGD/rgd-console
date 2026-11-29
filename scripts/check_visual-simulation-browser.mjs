/** Actual hydrated UI + Python lab: workspace navigation and 0.2C.1 regression. */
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
 const stepButtons=author.getByRole('button',{name:/^Modifica passaggio \d+$/});
 const rows=timeline.locator('tbody tr');
 const phases=()=>timeline.locator('tbody td:nth-child(3)').allTextContents();
 const gestures=()=>timeline.locator('tbody td:nth-child(4)').allTextContents();
 const rings=()=>timeline.locator('tbody td:nth-child(7)').allTextContents();
 const mainTab=name=>page.getByRole('tab',{name,exact:true});
 const editTab=mainTab('1 · Costruisci'),resultTab=mainTab('2 · Riproduci');
 const traceTable=page.locator('#expression-timeline table');
 async function selectStep(i){await author.getByRole('button',{name:'Modifica passaggio '+(i+1),exact:true}).click();assert.equal(await states.count(),1);}
 async function toEditor(){await editTab.click();await author.waitFor();assert.equal(await resultTab.getAttribute('aria-selected'),'false');}
 async function onePanel(){
  assert.equal(await page.locator('[id^="studio-panel-"]:visible').count(),1);
 }
 await author.getByText('Motore Python pronto',{exact:true}).waitFor();
 assert.equal(await mainTab('Laboratorio').getAttribute('aria-selected'),'true');
 assert.equal(await stepButtons.count(),6);assert.equal(await states.count(),1);
 assert.equal(await page.locator('#lab-panel-result').isVisible(),false);
 await onePanel();
 // Main tabs + keyboard navigation, no hidden giant page or discarded draft.
 const title=author.getByLabel('Nome della sequenza');
 await title.fill('Esperimento workspace');
 await selectStep(2);
 await mainTab('Scene e regole').click();await page.getByText('Scene, eventi e luci',{exact:true}).waitFor();await onePanel();
 await mainTab('Scene e regole').press('ArrowRight');
 await page.getByRole('region',{name:'Studio espressivo occhi'}).waitFor();await onePanel();
 assert.equal(await mainTab('Editor occhi').getAttribute('aria-selected'),'true');
 await mainTab('Catalogo').click();await page.getByRole('region',{name:'Expression Catalog Manager'}).waitFor();await onePanel();
 await mainTab('Diagnostica').click();await page.getByRole('region',{name:'Eye Composition Preview'}).waitFor();await onePanel();
 await mainTab('Report dispositivi').click();
 await page.getByRole('region',{name:'Report driver Visual non associato'}).waitFor();
 assert.equal(await page.locator('#diagnostic-panel-composition').isVisible(),false);
 await mainTab('Laboratorio').click();await author.waitFor();await onePanel();
 assert.equal(await title.inputValue(),'Esperimento workspace');
 assert.equal(await states.inputValue(),'listening');
 assert.equal(await author.getByRole('button',{name:'Modifica passaggio 3',exact:true}).getAttribute('aria-pressed'),'true');
 // Add, duplicate, reorder and delete remain available in the compact editor.
 await author.getByRole('button',{name:'Aggiungi passaggio',exact:true}).click();
 assert.equal(await stepButtons.count(),7);
 await author.getByRole('button',{name:'Duplica',exact:true}).click();assert.equal(await stepButtons.count(),8);
 await author.getByRole('button',{name:'Sposta passaggio 8 su',exact:true}).click();
 assert.equal(await author.getByRole('button',{name:'Modifica passaggio 7',exact:true}).getAttribute('aria-pressed'),'true');
 await author.getByRole('button',{name:'Elimina passaggio 7',exact:true}).click();
 await author.getByRole('button',{name:'Elimina passaggio 7',exact:true}).click();
 assert.equal(await stepButtons.count(),6);
 async function simulate(){
  const response=page.waitForResponse(r=>r.url().endsWith('/__visual_simulation/run')&&r.request().method()==='POST');
  await author.getByRole('button',{name:'Simula la sequenza',exact:true}).click();
  const r=await response;assert.equal(r.status(),200);
  await timeline.getByText('Simulazione locale ·',{exact:false}).waitFor();
  await rows.nth(5).waitFor();assert.equal(await rows.count(),6);
  assert.equal(await resultTab.getAttribute('aria-selected'),'true');
  assert.equal(await page.locator('#lab-panel-edit').isVisible(),false);
  return (await r.json()).frames;
 }
 const original=await simulate();
 assert.deepEqual(await phases(),['idle','idle','listening','thinking','speaking','idle']);
 // Leaving the player pauses it; revisiting preserves the selected trace.
 await timeline.getByRole('button',{name:'Inizio',exact:true}).click();
 await timeline.getByRole('button',{name:'Riproduci questa traccia',exact:true}).click();
 await mainTab('Catalogo').click();
 await page.waitForTimeout(2200);
 await mainTab('Laboratorio').click();
 await timeline.waitFor();
 assert.equal(await timeline.getByLabel('Seleziona frame timeline').inputValue(),'0');
 assert.equal(await timeline.getByRole('button',{name:'Riproduci questa traccia',exact:true}).isVisible(),true);
 assert.equal(await rows.count(),6);
 await toEditor();
 assert.equal(await title.inputValue(),'Esperimento workspace');
 for(let i=0;i<6;i++){await selectStep(i);await states.selectOption('idle');}
 await traceTable.waitFor({state:'detached'});
 const uniform=await simulate();
 assert.notEqual(uniform[0].session_id,original[0].session_id);
 assert.deepEqual(await phases(),Array(6).fill('idle'));
 assert.ok((await gestures()).some(x=>x!=='—'));
 assert.deepEqual((await rings()).map(x=>x.trim()),Array(6).fill('#FFFFFF'));
 await toEditor();
 await author.locator('summary').filter({hasText:'Esperimento rapido'}).click();
 await author.locator('label').filter({hasText:'Stato base per tutti'}).locator('select').selectOption('thinking');
 await author.getByRole('button',{name:'Solo stato base',exact:true}).click();
 await traceTable.waitFor({state:'detached'});
 const base=await simulate();
 assert.notEqual(base[0].session_id,uniform[0].session_id);
 assert.deepEqual(await phases(),Array(6).fill('thinking'));
 assert.deepEqual(await gestures(),Array(6).fill('—'));
 assert.deepEqual((await rings()).map(x=>x.trim()),Array(6).fill('#9600FF'));
 await timeline.locator('summary').filter({hasText:'Demo originali'}).click();
 await timeline.getByRole('button',{name:'Demo: Il primo saluto',exact:true}).click();
 await timeline.getByText('Demo · Il primo saluto',{exact:true}).waitFor();
 await toEditor();await selectStep(0);await states.selectOption('speaking');
 await traceTable.waitFor({state:'detached'});
 const edited=await simulate();
 assert.equal(edited[0].composition.functional_scene,'speaking');
 assert.deepEqual(await phases(),['speaking',...Array(5).fill('thinking')]);
 // Mobile: tab panels hide other activities and authoring remains compact.
 await page.setViewportSize({width:390,height:844});await toEditor();
 assert.equal(await states.count(),1);assert.equal(await stepButtons.count(),6);await onePanel();
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'mobile page should not overflow horizontally');
 console.log(JSON.stringify({browser:'chromium',actualHttp:true,mainTabs:5,diagnosticViews:2,oneVisiblePanel:true,keyboardNavigation:true,
   compactEditor:true,editOperations:true,draftPreserved:true,hiddenPlaybackPaused:true,mobile:true,
   original:6,uniformWithGestures:6,uniformBaseOnly:6,staleDemoCleared:true,editedRerun:6,newSessionEachRun:true,physicalAuthority:false}));
}finally{await browser.close();}
