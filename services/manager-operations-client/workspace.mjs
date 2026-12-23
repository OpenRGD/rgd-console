/** Single-intent laboratory workspace. The Manager is the only job/approval
 * authority. Files contain a non-authorizing reference and one-shot attempt
 * markers, never a local job queue or approval. No automatic replay.
 */
import {createOperationConsumer,draftBytes,OperationError} from './consumer.mjs';
import {randomBytes} from 'node:crypto';
import {lstatSync,readFileSync,openSync,closeSync,writeFileSync,fsyncSync,unlinkSync,realpathSync} from 'node:fs';
import {join,isAbsolute} from 'node:path';
import {parseVisualJson} from '../../apps/web/src/lib/visual-json.ts';

const SCHEMA='console.install-workspace.v0.1-candidate';
const actions=new Set(['read','prepare','submit','run']);
const known=new Set(['DENIED','SCOPE_CHANGED','INSTANCE_CHANGED','SOURCE_CHANGED','NOT_FOUND','PLAN_CHANGED','APPROVAL_REQUIRED','APPROVAL_EXPIRED','REVOKED','BUILD_CONSENT','CONFLICT','BUSY','NOT_QUEUED','NO_RECEIPT','OUTCOME_UNKNOWN','UNAVAILABLE','UNCONFIRMED','INVALID_REFERENCE','INVALID_MODE','INVALID_DRAFT','CONFIGURATION','CONSUMER_BUSY','WORKSPACE_BUSY','WORKSPACE_HOLD']);
const require=(ok,code='CONFIGURATION')=>{if(!ok)throw new OperationError(code);};
const code=e=>e instanceof OperationError&&known.has(e.code)?e.code:'UNCONFIRMED';
const validId=s=>typeof s==='string'&&/^[a-f0-9]{32}(?![\s\S])/.test(s);
const own=(v,k)=>Object.prototype.hasOwnProperty.call(v,k);
const terminal=new Set(['SUCCEEDED','FAILED','INTERRUPTED','CANCELLED']);
const expiry=()=>Math.floor(Date.now()/1000);
function privatePath(path,directory){
 require(typeof path==='string'&&isAbsolute(path)&&realpathSync(path)===path);
 const s=lstatSync(path);require(s.uid===process.getuid()&&(directory?s.isDirectory():s.isFile()&&s.nlink===1)&&((s.mode&0o777)===(directory?0o700:0o600)));
 return path;
}
function privateRead(path){
 privatePath(path,false);const stat=lstatSync(path);require(stat.size>0&&stat.size<=65536);
 return parseVisualJson(readFileSync(path,'utf8'),65536);
}
function getOptional(path){
 try{return privateRead(path);}catch(e){if(e?.code==='ENOENT')return null;throw e;}
}
function put(path,value){
 const fd=openSync(path,'wx',0o600);
 try{writeFileSync(fd,JSON.stringify(value)+'\n');fsyncSync(fd);}finally{closeSync(fd);}
 const parent=openSync(join(path,'..'),'r');try{fsyncSync(parent);}finally{closeSync(parent);}
}
export async function workspace(configFile,stateDir,action){
 require(actions.has(action),'INVALID_REFERENCE');
 require(process.platform==='linux'&&process.getuid?.()>0&&process.env.CI==='true'&&process.env.GITHUB_ACTIONS==='true'&&process.env.RUNNER_ENVIRONMENT==='github-hosted');
 const config=privateRead(configFile);privatePath(stateDir,true);
 // One server-provisioned mode per private intent directory. Never accept a
 // mode, path, approval or recovery action from the browser.
 require(config.expected?.modes?.length===1&&['source_only','build'].includes(config.expected.modes[0]));
 const selectedMode=config.expected.modes[0];
 const c=createOperationConsumer(config);
 const lock=join(stateDir,'workspace.lock');
 let fd;
 try{fd=openSync(lock,'wx',0o600);}catch(e){if(e?.code==='EEXIST')throw new OperationError('WORKSPACE_BUSY');throw e;}
 try{
  const path=n=>join(stateDir,n+'.json');
  const prepared=()=>getOptional(path('prepare-attempt'));
  const saved=()=>getOptional(path('intent'));
  const attempted=n=>getOptional(path(n+'-attempt'))!==null;
  const snapshot=async(error=null)=>{
   const first=prepared(),entry=saved();
   const v={contract:SCHEMA,grants_authority:false,mode:'isolated-lab',install_mode:selectedMode,target:config.expected.target,instance:config.expected.instance,
    job_id:first?.job_id??null,decision:null,review_unavailable:false,job:null,receipt:null,error,can_prepare:false,can_submit:false,can_run:false,
    prepare_attempted:!!first,submit_attempted:attempted('submit'),run_attempted:attempted('run')};
   if(!first){
    try{await c.describe();v.can_prepare=!error;}catch(e){v.error=code(e);}
    return v;
   }
   require(validId(first.job_id)&&first.request_utf8===draftBytes(selectedMode),'WORKSPACE_HOLD');
   if(!entry){v.error=v.error??'WORKSPACE_HOLD';return v;}
   require(entry.intent?.job_id===first.job_id&&entry.intent?.request_utf8===first.request_utf8,'WORKSPACE_HOLD');
   // The retained initial review is a reference only; every displayed current
   // state comes from the actual owner. No success inferred from markers.
   let review=null,job=null,reviewError=null;
   try{review=await c.review(entry.intent);v.decision=review;}catch(e){reviewError=code(e);}
   // A cancelled or recovered historical job can outlive the in-memory
   // review. Verify the complete provisioned scope before observing it.
   // Do not turn a missing review into a new approval or hide other errors.
   if(reviewError==='NOT_FOUND'){
    try{await c.describe();}catch(e){v.error=v.error??code(e);return v;}
   }
   try{job=await c.getJob(entry.intent);v.job=job;}catch(e){if(code(e)!=='NOT_FOUND'||v.submit_attempted)v.error=v.error??code(e);}
   if(reviewError==='NOT_FOUND'&&job){v.review_unavailable=true;}
   else if(reviewError){v.error=v.error??reviewError;}
   if(job?.state==='SUCCEEDED'){
    try{v.receipt=await c.receipt(entry.intent);}catch(e){v.error=v.error??code(e);}
   }
   if(!v.error&&review?.state==='APPROVED'&&review.review.expires_at>expiry()){
    v.can_submit=!v.submit_attempted&&!job;
    v.can_run=!!job&&job.state==='QUEUED'&&v.submit_attempted&&!v.run_attempted;
   }
   if(job&&terminal.has(job.state)){v.can_submit=false;v.can_run=false;}
   return v;
  };
  if(action==='read')return await snapshot();
  const before=await snapshot();
  try{
   if(action==='prepare'){
    require(before.can_prepare,'WORKSPACE_HOLD');
    const first={job_id:randomBytes(16).toString('hex'),request_utf8:draftBytes(selectedMode)};
    put(path('prepare-attempt'),first);
    const result=await c.prepare(first.job_id,first.request_utf8);
    put(path('intent'),result);
   }else{
    require(action==='submit'?before.can_submit:before.can_run,'APPROVAL_REQUIRED');
    const entry=saved();
    put(path(action+'-attempt'),{job_id:entry.intent.job_id,plan_sha256:entry.intent.plan_sha256});
    if(action==='submit')await c.submit(entry.intent);
    else await c.run(entry.intent);
   }
   return await snapshot();
  }catch(e){return await snapshot(code(e));}
 }finally{closeSync(fd);unlinkSync(lock);}
}
