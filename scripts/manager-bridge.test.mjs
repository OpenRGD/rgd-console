import test from 'node:test';
import assert from 'node:assert/strict';
import {managerRead} from '../apps/web/src/lib/manager-bridge-server.ts';
import {MANAGER_BRIDGE,bridgeMessage,keyOf} from '../apps/web/src/lib/manager-bridge-contract.ts';

test('backend choice is explicit and invalid autonomous config never selects legacy',async()=>{
 const names=['CONSOLE_MANAGER_BRIDGE','CONSOLE_MANAGER_CLIENT','CONSOLE_MANAGER_SOCKET','CONSOLE_MANAGER_ORIGIN'];
 const saved=Object.fromEntries(names.map(k=>[k,process.env[k]]));
 try{
  for(const name of names)delete process.env[name];
  const req=new Request('http://127.0.0.1:8080/manager-api?view=inventory&source=LEGACY_LOCAL',{headers:{host:'127.0.0.1:8080'}});
  const disabled=await managerRead(req);assert.equal(disabled.status,200);
  assert.deepEqual(await disabled.json(),{contract:MANAGER_BRIDGE,grants_authority:false,mode:'legacy'});
  process.env.CONSOLE_MANAGER_BRIDGE='local-readonly-v1';
  const unavailable=await managerRead(req);assert.equal(unavailable.status,503);
  assert.deepEqual(await unavailable.json(),{contract:MANAGER_BRIDGE,grants_authority:false,mode:'autonomous',state:'unavailable',code:'CONFIGURATION'});
 }finally{for(const [name,value] of Object.entries(saved)){if(value===undefined)delete process.env[name];else process.env[name]=value;}}
});
test('release identities are exact and unknown error strings cannot become object properties',()=>{
 assert.notEqual(keyOf({module_id:'org.openrgd.calibration',module_version:'0.2.0'}),keyOf({module_id:'org.openrgd.calibration',module_version:'0.2.1'}));
 assert.equal(typeof bridgeMessage('__proto__'),'string');
});
