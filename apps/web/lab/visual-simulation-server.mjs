/** Dedicated preview server; not used by normal Console images or gateways. */
import http from 'node:http';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import next from 'next';
import {createSimulationHandler,LAB_HOST,OWNER_COMMIT} from './simulation-gateway.mjs';
if(process.env.RGD_VISUAL_LAB_BUILD!=='1'||process.env.NEXT_PUBLIC_RGD_VISUAL_LAB!=='1')
 throw new Error('Explicit lab build required');
const here=fileURLToPath(new URL('.',import.meta.url));
if(readFileSync(resolve(here,'owner/COMMIT'),'utf8').trim()!==OWNER_COMMIT)
 throw new Error('Wrong Visual owner source pin');
const app=next({dev:false,dir:resolve(here,'..'),hostname:'0.0.0.0',port:3000});
await app.prepare();
const nextHandler=app.getRequestHandler();
const simulation=createSimulationHandler();
const server=http.createServer(async(req,res)=>{
 if(req.headers.host!==LAB_HOST){res.writeHead(403);res.end();return;}
 try{
  if(req.url?.startsWith('/__visual_simulation/')){await simulation(req,res);return;}
  const rawPath=(req.url??'').split('?')[0];
  if(!['GET','HEAD'].includes(req.method??'')||
     !(rawPath==='/visual-effects'||rawPath==='/favicon.ico'||
       (/^\/_next\/static\/[a-zA-Z0-9_./~-]+$/.test(rawPath)&&
         !rawPath.split('/').some(p=>p==='.'||p==='..')))){
   res.writeHead(404);res.end();return;
  }
  // Discard routing/proxy headers before invoking Next; no arbitrary rewrite hints.
  const safeHeaders=new Set(['host','accept','accept-language','accept-encoding','user-agent',
    'cache-control','if-none-match','if-modified-since','range','referer']);
  for(const key of Object.keys(req.headers))if(!safeHeaders.has(key))delete req.headers[key];
  req.url=rawPath;
  await nextHandler(req,res);
 }catch{
  if(!res.headersSent)res.writeHead(500);
  if(!res.writableEnded)res.end();
 }
});
server.headersTimeout=5000;server.requestTimeout=10000;server.keepAliveTimeout=3000;
server.maxConnections=32;server.maxHeadersCount=40;
server.listen(3000,'0.0.0.0',()=>console.log('Visual simulation lab ready on host loopback port 3111'));
for(const sig of ['SIGTERM','SIGINT'])process.once(sig,()=>{server.close(()=>process.exit(0));setTimeout(()=>process.exit(0),2000).unref();});
