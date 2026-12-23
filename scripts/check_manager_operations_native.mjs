/** Actual consumer executed as the Console UID. No operator credentials. */
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {createOperationConsumer,draftBytes,OperationError} from '../services/manager-operations-client/consumer.mjs';
assert.equal(process.env.CI,'true');
assert.equal(process.getuid(),24002);
const [phase,configuration,referenceFile]=process.argv.slice(2);
const config=JSON.parse(readFileSync(configuration,'utf8'));
const c=createOperationConsumer(config);
assert.equal('approve' in c,false);assert.equal('call' in c,false);
for(const path of [config.identity+'/../operator/key.pem',config.identity+'/../manager/key.pem',config.identity+'/../state/jobs.sqlite3']){
 assert.equal(existsSync(path),false,'foreign role data readable');
}
if(phase==='prepare'){
 const cap=await c.describe();assert.deepEqual(cap.modes,['source_only']);
 const raw=draftBytes('source_only'),jid=randomBytes(16).toString('hex');
 const {decision,intent}=await c.prepare(jid,raw);
 assert.equal(decision.state,'PENDING');
 await assert.rejects(c.submit(intent),e=>e instanceof OperationError&&e.code==='APPROVAL_REQUIRED');
 await assert.rejects(c.run(intent),e=>e instanceof OperationError&&e.code==='APPROVAL_REQUIRED');
 await assert.rejects(c.getJob(intent),e=>e instanceof OperationError&&e.code==='NOT_FOUND');
 // Adversarial correlation against the real owner response, no second RPC.
 await assert.rejects(c.review({...intent,review_sha256:'sha256:'+'0'.repeat(64)}),e=>e.code==='PLAN_CHANGED');
 const foreign=createOperationConsumer({...config,expected:{...config.expected,source:'sha256:'+'0'.repeat(64)}});
 await assert.rejects(foreign.describe(),e=>e.code==='SCOPE_CHANGED');
 console.log(JSON.stringify({decision,intent}));
}else{
 const {intent,decision}=JSON.parse(readFileSync(referenceFile,'utf8'));
 if(phase==='submit'){
  const approved=await c.review(intent);assert.equal(approved.state,'APPROVED');assert.deepEqual(approved.review,decision.review);
  const queued=await c.submit(intent);assert.equal(queued.state,'QUEUED');
  assert.deepEqual(await c.getJob(intent),queued);
  await assert.rejects(c.receipt(intent),e=>e.code==='NO_RECEIPT');
  console.log(JSON.stringify(queued));
 }else if(phase==='run'){
  const start=await c.run(intent);assert.ok(['RUNNING','SUCCEEDED'].includes(start.state));
  const deadline=Date.now()+620000;let job=start;
  while(job.state==='RUNNING'&&Date.now()<deadline){await delay(500);job=await c.getJob(intent);}
  assert.equal(job.state,'SUCCEEDED',job.state+' '+job.reason);
  const receipt=await c.receipt(intent);
  assert.equal(receipt.receipt.local_installation_state,'source_only');assert.equal(receipt.receipt.binary_sha256,null);
  assert.equal(receipt.receipt.runtime_evaluated,false);assert.equal(receipt.receipt.actuation_enabled,false);
  await assert.rejects(c.run(intent),e=>['APPROVAL_REQUIRED','NOT_FOUND','NOT_QUEUED'].includes(e.code));
  console.log(JSON.stringify({job,receipt}));
 }else if(phase==='historical'){
  const entry={decision,intent};
  // Real owner after publication: the strict path must still reject the
  // changed discovery commitment, while the retained read succeeds.
  await assert.rejects(c.describe(),e=>e.code==='SCOPE_CHANGED');
  await assert.rejects(c.review(intent),e=>e.code==='NOT_FOUND');
  const job=await c.historicalJob(entry);
  assert.equal(job.state,'RUNNING');assert.equal(job.receipt_sha256,null);
  await assert.rejects(c.historicalReceipt(entry),e=>e.code==='NO_RECEIPT');
  for(const field of ['plan_sha256','review_sha256']){
   await assert.rejects(c.historicalJob({...entry,intent:{...intent,[field]:'sha256:'+'0'.repeat(64)}}),e=>e.code==='PLAN_CHANGED');
  }
  for(const field of ['prefix','scope','grant','source']){
   const other=createOperationConsumer({...config,expected:{...config.expected,[field]:'sha256:'+'0'.repeat(64)}});
   await assert.rejects(other.historicalJob(entry),e=>['SCOPE_CHANGED','PLAN_CHANGED'].includes(e.code));
  }
  const stale=createOperationConsumer({...config,expected:{...config.expected,instance:'0'.repeat(32)}});
  await assert.rejects(stale.historicalJob(entry),e=>e.code==='INSTANCE_CHANGED');
  const wrongTarget=createOperationConsumer({...config,expected:{...config.expected,target:'other-target'}});
  await assert.rejects(wrongTarget.historicalJob(entry),e=>e.code==='SCOPE_CHANGED');
  await assert.rejects(wrongTarget.getJob(intent),e=>e.code==='DENIED');
  const wrongPeer=createOperationConsumer({...config,identity:config.identity+'/../operator'});
  await assert.rejects(wrongPeer.historicalJob(entry),e=>['DENIED','UNCONFIRMED'].includes(e.code));
  await assert.rejects(c.submit(intent),e=>e.code==='NOT_FOUND');
  await assert.rejects(c.run(intent),e=>e.code==='NOT_FOUND');
  console.log('PASS real historical read scope, changed catalog, wrong peer/instance/target/digests and no replay');
 }else throw Error('Unsupported test phase');
}
