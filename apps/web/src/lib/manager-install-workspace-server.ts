import {execFile} from 'node:child_process';
import {timingSafeEqual} from 'node:crypto';
import {isAbsolute,basename,join} from 'node:path';
import {openSync,closeSync,fstatSync,readSync,constants} from 'node:fs';
import {projectOperatorEvidence} from './operator-evidence.ts';
import {parseVisualJson} from './visual-json.ts';

const contract='console.install-workspace.v0.1-candidate';
const failure=(error:string,status:number)=>respond({contract,grants_authority:false,mode:'unavailable',error},status);
function respond(body:object,status=200){return Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});}
const exact=(s:string)=>/^[a-f0-9]{64}(?![\s\S])/.test(s);
type Config={cli:string;config:string;state:string;origin:string;token:string};
function configuration():Config|null{
 const cli=process.env.CONSOLE_INSTALL_CLI??'',config=process.env.CONSOLE_INSTALL_CONFIG??'',state=process.env.CONSOLE_INSTALL_STATE??'';
 const origin=process.env.CONSOLE_MANAGER_ORIGIN??'',token=process.env.CONSOLE_INSTALL_LAB_TOKEN??'';
 if(process.env.CONSOLE_INSTALL_WORKSPACE!=='ci-isolated-v1'||process.env.CONSOLE_MANAGER_BRIDGE!=='operation-lab-v1'||
 process.env.CI!=='true'||process.env.GITHUB_ACTIONS!=='true'||process.env.RUNNER_ENVIRONMENT!=='github-hosted'||
 process.platform!=='linux'||!process.getuid?.()||!exact(token)||!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}(?![\s\S])/.test(origin)||
 Number(origin.split(':').at(-1))>65535||process.env.HOSTNAME!=='127.0.0.1'||process.env.PORT!==origin.split(':').at(-1)||
 ![cli,config,state].every(v=>isAbsolute(v)&&v.length<=1024&&!/[\r\n\0]/.test(v))||basename(cli)!=='workspace-cli.mjs')return null;
 return {cli,config,state,origin,token};
}
function allowed(req:Request,c:Config,write:boolean){
 const h=req.headers,host=new URL(c.origin).host;
 if(h.get('host')!==host||new URL(req.url).search||
   (h.has('origin')&&h.get('origin')!==c.origin)||
   (write&&(h.get('origin')!==c.origin||h.get('sec-fetch-site')!=='same-origin'||h.get('content-type')!=='application/json'))||
   (h.has('sec-fetch-site')&&!['same-origin','none'].includes(h.get('sec-fetch-site')!))||
   h.has('forwarded')||h.has('x-forwarded-host')&&h.get('x-forwarded-host')!==host||
   h.has('x-forwarded-proto')&&h.get('x-forwarded-proto')!=='http')return false;
 const matches=(h.get('cookie')??'').split(';').map(x=>x.trim()).filter(x=>x.startsWith('rgd_install_lab='));
 const value=matches.length===1?matches[0].slice('rgd_install_lab='.length):'';
 return exact(value)&&timingSafeEqual(new TextEncoder().encode(value),new TextEncoder().encode(c.token));
}
// Separate optional display-only fixture. No user path, claim, principal or
// evidence upload. The existing protected lab route remains the only entry.
function operatorEvidence(c:Config,state:object){
 let fd:number|undefined,fixture:unknown=null;
 try{
  fd=openSync(join(c.state,'operator-evidence-fixture.json'),constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  const s=fstatSync(fd);
  if(!s.isFile()||s.uid!==process.getuid?.()||s.nlink!==1||(s.mode&0o777)!==0o600||s.size<1||s.size>4096)throw Error();
  const buf=new Uint8Array(4097);let total=0;
  while(total<buf.length){const n=readSync(fd,buf,total,buf.length-total,null);if(!n)break;total+=n;}
  if(total!==s.size||total>4096)throw Error();
  fixture=parseVisualJson(new TextDecoder('utf-8',{fatal:true}).decode(buf.subarray(0,total)),4096);
 }catch{fixture=null;}
 finally{if(fd!==undefined)closeSync(fd);}
 return projectOperatorEvidence(fixture,state,Math.floor(Date.now()/1000));
}
let busy=false;
export async function installationWorkspace(req:Request,write=false):Promise<Response>{
 // The only enabled route is the explicitly provisioned disposable CI lab.
 // No production authentication is asserted. No token minting endpoint.
 const c=configuration();if(!c)return failure('DISABLED',404);
 if(!allowed(req,c,write))return failure('ORIGIN_OR_SESSION_REJECTED',403);
 if(busy)return failure('WORKSPACE_BUSY',409);
 let action='read';
 if(write){
  try{
   const reader=req.body?.getReader();if(!reader)return failure('INVALID_ACTION',400);
   const chunks:Uint8Array[]=[];let total=0;
   try{for(;;){const {value,done}=await reader.read();if(done)break;total+=value.byteLength;if(total>256)return failure('INVALID_ACTION',400);chunks.push(value);}}
   finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
   const v=parseVisualJson(Buffer.concat(chunks).toString('utf8'),256) as Record<string,unknown>;
   if(!v||Object.keys(v).length!==1||typeof v.action!=='string'||!['prepare','submit','run'].includes(v.action))return failure('INVALID_ACTION',400);
   action=v.action;
  }catch{return failure('INVALID_ACTION',400);}
 }
 // Recheck after async body reading. Workspace also has a file lock.
 if(busy)return failure('WORKSPACE_BUSY',409);busy=true;
 try{
  const result=await new Promise<object>((resolve,reject)=>{
   execFile(process.execPath,['--experimental-strip-types',c.cli,c.config,c.state,action],{
    cwd:'/',encoding:'utf8',timeout:120000,killSignal:'SIGKILL',maxBuffer:70000,
    env:{PATH:'/usr/bin:/bin',LANG:'C',NODE_ENV:'production',CI:'true',GITHUB_ACTIONS:'true',RUNNER_ENVIRONMENT:'github-hosted'}
   },(err,stdout)=>{
    try{
     if(err)throw Error();
     const value=parseVisualJson(stdout,65536) as Record<string,unknown>;
     if(value?.contract!==contract||value.grants_authority!==false||!['isolated-lab','unavailable'].includes(String(value.mode)))throw Error();
     resolve(value);
    }catch{reject(Error('UNCONFIRMED'));}
   });
  });
  return respond(process.env.CONSOLE_OPERATOR_EVIDENCE==='ci-synthetic-v1'?{...result,operator_evidence:operatorEvidence(c,result)}:result);
 }catch{return failure('UNCONFIRMED',503);}
 finally{busy=false;}
}
