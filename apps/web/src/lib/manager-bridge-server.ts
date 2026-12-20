import {execFile} from 'node:child_process';
import {createHash,randomBytes} from 'node:crypto';
import {isAbsolute,basename} from 'node:path';
import {MANAGER_BRIDGE,type DiscoverySource,type ReleaseKey} from './manager-bridge-contract.ts';

const envelope={contract:MANAGER_BRIDGE,grants_authority:false} as const;
const unavailable=(code:string,status:number)=>respond({...envelope,mode:'autonomous',state:'unavailable',code},status);
function respond(body:object,status=200){return Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});}
class Rejected extends Error {
 readonly code:string;
 readonly status:number;
 constructor(code:string,status:number){super(code);this.code=code;this.status=status;}
}
type Config={bin:string;socket:string;uid:number;origin:string};
type RpcMethod='manager.describe'|'discovery.list'|'jobs.list'|'lifecycle.status';
type RpcReply={instance:string;result:any};
let busy=false;
const hex32=/^[a-f0-9]{32}$/;
const moduleId=/^(?:[a-z][a-z0-9]*(?:-[a-z0-9]+)*\.){2,}[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const releaseVersion=/^(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
const exact=(v:string,re:RegExp,max:number)=>v.length<=max&&!/[\r\n]/.test(v)&&re.test(v);
function config():Config{
 const bin=process.env.CONSOLE_MANAGER_CLIENT??'',socket=process.env.CONSOLE_MANAGER_SOCKET??'',origin=process.env.CONSOLE_MANAGER_ORIGIN??'';
 const uid=process.getuid?.();
 if(process.env.CONSOLE_MANAGER_BRIDGE!=='local-readonly-v1'||!uid||!isAbsolute(bin)||basename(bin)!=='openrgd-console-manager-client'||!isAbsolute(socket)||!/^(http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4})$/.test(origin)||Number(origin.split(':').at(-1))>65535||process.env.HOSTNAME!=='127.0.0.1'||process.env.PORT!==origin.split(':').at(-1))
  throw new Rejected('CONFIGURATION',503);
 return {bin,socket,uid,origin};
}
function allowedOrigin(req:Request,c:Config){
 const host=new URL(c.origin).host, headers=req.headers;
 if(headers.get('host')!==host||(headers.has('origin')&&headers.get('origin')!==c.origin)||
 (headers.has('x-forwarded-host')&&headers.get('x-forwarded-host')!==host)||
 (headers.has('x-forwarded-proto')&&headers.get('x-forwarded-proto')!=='http')||
 (headers.has('sec-fetch-site')&&!['same-origin','none'].includes(headers.get('sec-fetch-site')!)))
  throw new Rejected('ORIGIN_REJECTED',403);
}
function rejectQuery():never{throw new Rejected('INVALID_QUERY',400);}
function params(req:Request){
 const query=new URL(req.url).searchParams;
 if(new URL(req.url).search.length>768)rejectQuery();
 const view=query.get('view');
 const keys=view==='inventory'?['view','source']:view==='jobs'?['view','instance','after','limit']:view==='lifecycle'?['view','instance','module_id','module_version']:[];
 if(!keys.length||[...query.keys()].some(k=>!keys.includes(k)||query.getAll(k).length!==1))rejectQuery();
 return {view,query};
}
function rpc(c:Config,method:RpcMethod,params:object):Promise<RpcReply>{
 const id=randomBytes(16).toString('hex');
 const request=JSON.stringify({abi_version:'0.1.0',request_id:id,method,schema_version:'openrgd.manager-service-request.v0.1-candidate',params,grants_authority:false});
 const hash='sha256:'+createHash('sha256').update(request).digest('hex');
 return new Promise((resolve,reject)=>{
  // Reuse the compiled, schema-validating Rust client, never execute a browser-supplied path, method or command.
  const child=execFile(c.bin,[c.socket,String(c.uid)],{encoding:'utf8',timeout:6500,killSignal:'SIGKILL',maxBuffer:70_000,env:{PATH:'/usr/bin:/bin',LANG:'C',NODE_ENV:'production'}},(err,stdout)=>{
   try{
    const reply=JSON.parse(stdout);
    if(reply.request_id!==id||reply.method!==method||reply.request_sha256!==hash||reply.grants_authority!==false||!exact(reply.service_instance_id??'',hex32,32))
     throw new Rejected('BACKEND_UNAVAILABLE',503);
    if(err||reply.status!=='OK'){
     if(err?.code===2&&reply.status==='ERROR'&&reply.error?.code==='SOURCE_UNAVAILABLE')throw new Rejected('SOURCE_UNAVAILABLE',409);
     if(err?.code===2&&reply.status==='ERROR'&&reply.error?.code==='NOT_FOUND')throw new Rejected('NOT_FOUND',404);
     throw new Rejected('BACKEND_UNAVAILABLE',503);
    }
    resolve({instance:reply.service_instance_id,result:reply.result});
   }catch(e){reject(e instanceof Rejected?e:new Rejected('BACKEND_UNAVAILABLE',503));}
  });
  child.stdin?.on('error',()=>{});child.stdin?.end(request);
 });
}
function sameInstance(actual:string,expected:string){if(actual!==expected)throw new Rejected('SERVICE_CHANGED',409);}
function localState(v:any){return {compatibility:v.compatibility,installation:v.installation,integrity:v.integrity,activation:v.activation,execution:v.execution,health:v.health,binary_sha256:v.binary_sha256};}
export async function managerRead(req:Request):Promise<Response>{
 // The installed Console keeps its explicit legacy configuration until reviewed cutover.
 // A broken autonomous connection can never select legacy.
 if(!process.env.CONSOLE_MANAGER_BRIDGE)return respond({...envelope,mode:'legacy'});
 let c:Config;
 try{c=config();allowedOrigin(req,c);}catch(e){return e instanceof Rejected?unavailable(e.code,e.status):unavailable('CONFIGURATION',503);}
 if(busy)return unavailable('BUSY',503);
 busy=true;
 try{
  const {view,query}=params(req);
  if(view==='inventory'){
   const source=query.get('source') as DiscoverySource|null;
   if(source!=='LEGACY_LOCAL'&&source!=='CATALOG_PREVIEW')rejectQuery();
   const desc=await rpc(c,'manager.describe',{});
   if(!desc.result.discovery_sources.includes(source))throw new Rejected('SOURCE_UNAVAILABLE',409);
   const report=await rpc(c,'discovery.list',{source_kind:source});
   sameInstance(report.instance,desc.instance);
   const v=report.result;
   if(v.source_kind!==source||(source==='CATALOG_PREVIEW'&&v.source_sha256!==desc.result.preview_snapshot_sha256))throw new Rejected('SERVICE_CHANGED',409);
   return respond({...envelope,mode:'autonomous',state:'ok',view,instance:report.instance,source_kind:source,source_sha256:v.source_sha256,discovery_sources:desc.result.discovery_sources,
    entries:v.entries.map((e:any)=>({module_id:e.module_id,module_version:e.module_version,display_name:e.display_name,catalog_state:e.catalog_state,declaration_sha256:e.declaration_sha256,functional_roles:e.functional_roles,dependencies:e.dependencies,local_status:localState(e.local_status),installable:false,grants_authority:false}))});
  }
  const instance=query.get('instance')??'';
  if(!exact(instance,hex32,32))rejectQuery();
  if(view==='lifecycle'){
   const id=query.get('module_id')??'',version=query.get('module_version')??'';
   if(!exact(id,moduleId,200)||!exact(version,releaseVersion,64))rejectQuery();
   const key:ReleaseKey={module_id:id,module_version:version};
   const row=await rpc(c,'lifecycle.status',key);sameInstance(row.instance,instance);
   return respond({...envelope,mode:'autonomous',state:'ok',view,instance,status:{...key,...localState(row.result),recovery_required:row.result.recovery_required,operational_status:row.result.operational_status,physical_operation_verified:false,actuation_enabled:false}});
  }
  if(view==='jobs'){
   const after=query.get('after'),limit=query.get('limit')??'16';
   if((after!==null&&!exact(after,hex32,32))||!/^(?:[1-9]|[12][0-9]|3[012])$/.test(limit))rejectQuery();
   const rows=await rpc(c,'jobs.list',{after_job_id:after,limit:Number(limit)});sameInstance(rows.instance,instance);
   return respond({...envelope,mode:'autonomous',state:'ok',view,instance,next_after_job_id:rows.result.next_after_job_id,
    jobs:rows.result.jobs.map((j:any)=>({job_id:j.job_id,module_id:j.module_id,module_version:j.module_version,mode:j.mode,state:j.state,reason:j.reason,event_sequence:j.event_sequence,receipt_sha256:j.receipt_sha256}))});
  }
  return unavailable('INVALID_QUERY',400);
 }catch(e){return e instanceof Rejected?unavailable(e.code,e.status):unavailable('BACKEND_UNAVAILABLE',503);}
 finally{busy=false;}
}
