import test from 'node:test';
import assert from 'node:assert/strict';
import {installationWorkspace} from '../apps/web/src/lib/manager-install-workspace-server.ts';
test('installation workspace is disabled by default; no legacy fallback',async()=>{
 const old=process.env.CONSOLE_INSTALL_WORKSPACE;delete process.env.CONSOLE_INSTALL_WORKSPACE;
 try{
  for(const write of [false,true]){
   const req=new Request('http://127.0.0.1:8080/manager-install-api',{method:write?'POST':'GET',...(write?{body:'{"action":"run"}'}:{})});
   const r=await installationWorkspace(req,write);assert.equal(r.status,404);
   const v=await r.json();assert.equal(v.mode,'unavailable');assert.equal(v.grants_authority,false);assert.equal(v.error,'DISABLED');
  }
 }finally{if(old!==undefined)process.env.CONSOLE_INSTALL_WORKSPACE=old;}
});
