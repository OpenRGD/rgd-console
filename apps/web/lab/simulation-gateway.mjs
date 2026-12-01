/** Only imported by the separately launched local simulation lab. */
import {spawn} from 'node:child_process';
import {readFileSync,statSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
export const LAB_ORIGIN='http://127.0.0.1:3111';
export const LAB_HOST='127.0.0.1:3111';
export const OWNER_COMMIT='1cd2d4ba5b86dba428a89e18b1e31317db82cc6b';
export const MAX_INPUT=256*1024;
export const MAX_OUTPUT=2*1024*1024;
const labDir=fileURLToPath(new URL('.',import.meta.url));
const worker=resolve(labDir,'director-worker.py');
const customWorker=resolve(labDir,'rhythm-custom-worker.py');
const CUSTOM_INPUT=8192;
const RESEARCH_COMMIT='5bc4e991c407fa248e6d3ec23900118d9b46f897';
const STATUS={schema_version:'console.visual.simulation-lab.v0.1-candidate',
  owner_commit:OWNER_COMMIT,preview_only:true,non_actuating:true,physical_output_observed:false,
  actuation_enabled:false};
function json(res,code,value){
 if(res.destroyed||res.writableEnded)return;
 res.writeHead(code,{'Content-Type':'application/json; charset=utf-8',
  'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
 res.end(JSON.stringify(value));
}
function allowed(req,post){
 const origin=req.headers.origin,site=req.headers['sec-fetch-site'];
 return req.headers.host===LAB_HOST&&req.headers['x-openrgd-visual-lab']==='1'&&
  (post?origin===LAB_ORIGIN:origin===undefined||origin===LAB_ORIGIN)&&
  (site===undefined||site==='same-origin')&&req.headers['content-encoding']===undefined;
}
async function readBody(req,limit=MAX_INPUT){
 const len=req.headers['content-length'];
 if(typeof len!=='string'||!/^[0-9]+$/.test(len)||req.headers['transfer-encoding']!==undefined||
    req.headers['content-type']!=='application/json')throw new Error('body');
 const size=Number(len);
 if(!Number.isSafeInteger(size)||size<1||size>limit)throw new Error('size');
 const deadline=setTimeout(()=>req.destroy(),5000);
 try{
  let total=0;const chunks=[];
  for await(const chunk of req){
   total+=chunk.length;
   if(total>size||total>limit)throw new Error('size');
   chunks.push(chunk);
  }
  if(total!==size)throw new Error('length');
  return Buffer.concat(chunks,total);
 }finally{clearTimeout(deadline);}
}
function compute(raw,res,custom=false){
 return new Promise((resolveResult,reject)=>{
  const child=spawn('/usr/bin/python3',['-I','-B',custom?customWorker:worker],{
   cwd:labDir,env:{PATH:'/usr/bin:/bin',LANG:'C.UTF-8'},stdio:['pipe','pipe','ignore'],shell:false,
  });
  let total=0,failed=false;const chunks=[];
  const stop=()=>{failed=true;child.kill('SIGKILL');};
  const deadline=setTimeout(stop,custom?18000:7000);
  res.once('close',stop);
  child.stdout.on('data',chunk=>{
   if(failed)return;
   total+=chunk.length;
   if(total>MAX_OUTPUT){stop();return;}
   chunks.push(chunk);
  });
  child.stdin.on('error',stop);
  child.on('error',()=>{failed=true;});
  child.once('close',code=>{
   clearTimeout(deadline);res.removeListener('close',stop);
   if(failed||code!==0||total<1){reject(new Error('engine'));return;}
   try{
    const result=JSON.parse(Buffer.concat(chunks,total).toString('utf8'));
    if(custom){
     if(!result||result.schema_version!=='console.visual.rhythm-research.v0.2-candidate'||
        result.owner_commit!==RESEARCH_COMMIT||result.robot_id!=='demo-rhythm-research'||
        result.profile?.profile_id!=='custom'||result.profile?.grants_authority!==false||
        !/^sha256:[a-f0-9]{64}$/.test(result.profile_digest??'')||
        result.preview_only!==true||result.non_actuating!==true||
        result.hardware_commands_sent!==false||result.actuation_enabled!==false||
        result.physical_output_observed!==false||result.source_authenticated!==false||
        !Array.isArray(result.scenarios)||result.scenarios.length!==3)throw new Error('output');
    }else if(!Array.isArray(result)||result.length<1||result.length>32||
       !result.every(f=>f&&f.preview_only===true&&f.non_actuating===true&&
         f.hardware_commands_sent===false&&f.actuation_enabled===false&&f.physical_output_observed===false&&
         f.source_authenticated===false))throw new Error('output');
    resolveResult(result);
   }catch{reject(new Error('engine'));}
  });
  child.stdin.end(raw);
 });
}
export function createSimulationHandler(){
 // Fixed build-time evidence plus one bounded custom worker on the same slot.
 const research=new Map();
 for(const preset of ['natural','minimal','attentive','expressive']){
  const researchPath=resolve(labDir,'rhythm-research-'+preset+'.json');
  try{
   if(statSync(researchPath).size>MAX_OUTPUT)throw Error('Research bundle too large');
   const raw=readFileSync(researchPath);
   if(raw.length<1||raw.length>MAX_OUTPUT)throw Error('Research bundle size');
   const value=JSON.parse(raw.toString('utf8'));
   if(value.owner_commit!==RESEARCH_COMMIT||value.schema_version!=='console.visual.rhythm-research.v0.2-candidate'||
      value.profile?.profile_id!==preset||value.profile?.grants_authority!==false||
      value.preview_only!==true||value.non_actuating!==true||value.source_authenticated!==false||
      value.hardware_commands_sent!==false||value.physical_output_observed!==false||value.actuation_enabled!==false)
    throw Error('Research bundle boundary');
   research.set('/__visual_simulation/rhythm/'+preset,value);
   if(preset==='natural')research.set('/__visual_simulation/rhythm',value);
  }catch(error){if(error?.code!=='ENOENT')throw error;}
 }
 const customAvailable=research.has('/__visual_simulation/rhythm');
 if(customAvailable){
  const pin=JSON.parse(readFileSync(resolve(labDir,'research-owner/PIN.json'),'utf8'));
  if(pin.commit!==RESEARCH_COMMIT)throw Error('Wrong staged research owner');
 }
 let busy=false;
 return async function handle(req,res){
  const status=req.url==='/__visual_simulation/status';
  const simulate=req.url==='/__visual_simulation/run';
  const rhythm=req.url==='/__visual_simulation/rhythm'||['natural','minimal','attentive','expressive'].some(p=>req.url==='/__visual_simulation/rhythm/'+p);
  const custom=req.url==='/__visual_simulation/rhythm/custom';
  if(!status&&!simulate&&!rhythm&&!custom){json(res,404,{error:'not_found'});return;}
  if(req.method!==((simulate||custom)?'POST':'GET')){json(res,405,{error:'method'});return;}
  if(!allowed(req,simulate||custom)){json(res,403,{error:'local_lab_only'});return;}
  if(status){json(res,200,STATUS);return;}
  if(rhythm){const value=research.get(req.url);if(!value){json(res,404,{error:'research_not_built'});return;}json(res,200,value);return;}
  if(custom&&!customAvailable){json(res,404,{error:'research_not_built'});return;}
  if(busy){json(res,429,{error:'busy'});return;}
  busy=true;
  try{
   let raw;
   try{raw=await readBody(req,custom?CUSTOM_INPUT:MAX_INPUT);}catch{json(res,400,{error:'invalid_input'});return;}
   if(res.destroyed||req.aborted)return;
   try{
    const result=await compute(raw,res,custom);
    json(res,200,custom?result:{...STATUS,frames:result});
   }catch{json(res,422,{error:'simulation_rejected'});}
  }finally{busy=false;}
 };
}
