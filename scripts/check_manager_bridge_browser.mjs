/** Real native web server + actual owner manager, synthetic private prefix. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.MANAGER_PLAYWRIGHT_MODULE);
const base=process.argv[2];assert.match(base,/^http:\/\/127\.0\.0\.1:[0-9]+$/);
const browser=await chromium.launch({headless:true,args:['--disable-dev-shm-usage']});
try {
 const page=await browser.newPage({viewport:{width:1360,height:900}});
 const forbidden=[];
 page.on('request',req=>{
  const url=new URL(req.url());
  if(url.pathname==='/api/v1/modules/catalog'||req.method()==='POST'&&url.pathname.startsWith('/manager-api'))forbidden.push(req.url());
 });
 await page.goto(base+'/modules');
 const surface=page.getByTestId('autonomous-manager');await surface.waitFor();
 await surface.getByRole('button',{name:/Catalogo ·/}).waitFor();
 await surface.getByLabel('Cerca modulo o versione').fill('calibration');
 await surface.getByRole('button',{name:/org\.openrgd\.calibration/}).first().click();
 await surface.getByTestId('manager-lifecycle').getByText('Disabilitato',{exact:true}).waitFor();
 await surface.getByText('Stato operativo: non accertato.',{exact:true}).waitFor();
 await surface.getByRole('button',{name:'Operazioni',exact:true}).click();
 await surface.getByText('Annullato',{exact:true}).waitFor();
 await surface.getByText('In coda',{exact:true}).waitFor();
 assert.equal(await surface.getByRole('button',{name:/Installa|Conferma e compila/}).count(),0);
 assert.deepEqual(forbidden,[]);
 console.log('PASS autonomous Modules browser: real catalog, exact lifecycle, durable jobs, no legacy fallback or mutations');
}finally{await browser.close();}
