'use client';

import { createContext, createElement, Suspense, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { apiGet, streamUrl } from '@/lib/api';
import { SECTIONS } from '@/lib/navigation';
import {
  isConsoleEvent, isTelemetrySnapshot, isImuObservation,
  type ImportedModel, type ImuObservation, type ConsoleEvent, type ConsoleStatus, type ModuleManifest,
  type RobotRecord, type StreamFrame, type TelemetrySnapshot,
} from '@/lib/contracts';
import { initialRobotIntent, parseRobotQuery, sameIntent, resolveRobot, validRobotRegistry, workspaceScope, matchingModel, matchesRobot, mergeWorkspaceEvents, scopedValue, type RobotIntent } from '@/lib/workspace-context';

export type StreamStatus = 'connecting' | 'live' | 'offline';
export type WorkspaceModelStatus = 'none' | 'loading' | 'ready' | 'unavailable';
const STORAGE='openrgd.console.robot';
function storedRobot(){try{return localStorage.getItem(STORAGE);}catch{return null;}}
function rememberRobot(id:string){try{localStorage.setItem(STORAGE,id);}catch{/* Selection remains usable in memory. */}}
function replaceRobotQuery(id:string){
 const url=new URL(window.location.href);
 url.searchParams.set('robot',id);
 window.history.replaceState(null,'',url.pathname+url.search+url.hash);
}
type Selection={intent:RobotIntent|null;epoch:number};
type Feed={scope:string;snapshot:TelemetrySnapshot|null;imu:ImuObservation|null;history:TelemetrySnapshot[];events:ConsoleEvent[];streamStatus:StreamStatus};
type ModelRead={scope:string;value:ImportedModel|null;status:WorkspaceModelStatus};
const emptyFeed=(scope:string):Feed=>({scope,snapshot:null,imu:null,history:[],events:[],streamStatus:'connecting'});

function useWorkspaceState(enabled:boolean) {
 const [registry,setRegistry]=useState<{robots:RobotRecord[];revision:number}>({robots:[],revision:0});
 const registryRef=useRef<RobotRecord[]>([]);
 const loadedRegistry=useRef(false);
 const registryRequest=useRef<{controller:AbortController;serial:number}|null>(null);
 const serial=useRef(0);
 const initial:Selection={intent:null,epoch:0};
 const [selection,setSelection]=useState<Selection>(initial);
 const selectionRef=useRef<Selection>(initial);
 const [feed,setFeed]=useState<Feed|null>(null);
 const [modelRead,setModelRead]=useState<ModelRead|null>(null);
 const [modules,setModules]=useState<ModuleManifest[]>([]);
 const [status,setStatus]=useState<ConsoleStatus|null>(null);
 const [apiError,setApiError]=useState<string|null>(null);
 const applyIntent=useCallback((intent:RobotIntent)=>{
  if(sameIntent(selectionRef.current.intent,intent))return;
  const next={intent,epoch:selectionRef.current.epoch+1};
  selectionRef.current=next;setSelection(next);
 },[]);
 const applyLocation=useCallback((query:string)=>{
  const explicit=parseRobotQuery(query);
  if(explicit){applyIntent(explicit);return;}
  if(selectionRef.current.intent===null){
   const intent=initialRobotIntent(query,storedRobot());
   const first=registryRef.current[0];
   applyIntent(intent.kind==='default'&&first?{kind:'robot',id:first.id}:intent);
  }
  // An unscoped internal link preserves the current selection.
 },[applyIntent]);
 const refreshRobots=useCallback(async(preferredId?:string)=>{
  registryRequest.current?.controller.abort();
  const controller=new AbortController(), requestSerial=++serial.current;
  registryRequest.current={controller,serial:requestSerial};
  const epoch=selectionRef.current.epoch;
  const current=()=>!controller.signal.aborted&&registryRequest.current?.serial===requestSerial;
  try{
   const list=await apiGet<unknown>('/robots',controller.signal);
   if(!current())return;
   if(!validRobotRegistry(list))throw Error('Invalid registry');
   registryRef.current=list;loadedRegistry.current=true;
   setRegistry(old=>({robots:list,revision:old.revision+1}));
   setApiError(null);
   if(preferredId!==undefined&&selectionRef.current.epoch===epoch){
    if(list.some(r=>r.id===preferredId)){
     applyIntent({kind:'robot',id:preferredId});rememberRobot(preferredId);replaceRobotQuery(preferredId);
    }else{
     applyIntent({kind:'robot',id:preferredId});
     throw Error('Istanza non presente nel registro aggiornato.');
    }
   }else if(selectionRef.current.intent?.kind==='default'&&list[0]){
    applyIntent({kind:'robot',id:list[0].id});
   }
  }catch(error){
   if(!current())return;
   if(!loadedRegistry.current||!validRobotRegistry(registryRef.current)){
    registryRef.current=[];setRegistry(old=>({robots:[],revision:old.revision+1}));
   }else if(preferredId===undefined||!(error instanceof Error&&error.message==='Istanza non presente nel registro aggiornato.')){
    registryRef.current=[];loadedRegistry.current=false;setRegistry(old=>({robots:[],revision:old.revision+1}));
   }
   setApiError('Registro robot non disponibile o non valido. Verifica il backend e riprova.');
   throw error;
  }
 },[applyIntent]);
 useEffect(()=>{
  if(!enabled)return;
  const controller=new AbortController();
  if(!loadedRegistry.current)void refreshRobots().catch(()=>{});
  void apiGet<ModuleManifest[]>('/modules',controller.signal).then(value=>{if(!controller.signal.aborted&&Array.isArray(value))setModules(value);}).catch(()=>{});
  void apiGet<ConsoleStatus>('/status',controller.signal).then(value=>{if(!controller.signal.aborted)setStatus(value);}).catch(()=>{});
  return ()=>{controller.abort();registryRequest.current?.controller.abort();};
 },[enabled,refreshRobots]);

 const robots=registry.robots;
 const selectedRobot=useMemo(()=>resolveRobot(robots,selection.intent),[robots,selection.intent]);
 const selectedId=selectedRobot?.id??null;
 const expectedModel=selectedRobot?.rgd_model_id??null;
 const kind=selectedRobot?.kind;
 const scope=workspaceScope(selectedRobot,selection.epoch,registry.revision);
 const selectionError=robots.length>0&&selection.intent!==null&&selection.intent.kind!=='default'&&!selectedRobot
  ?'Robot richiesto non presente nel registro. Seleziona esplicitamente un robot disponibile.':null;
 useEffect(()=>{if(selectedId)rememberRobot(selectedId);},[selectedId]);
 const selectRobot=useCallback((id:string)=>{
  if(!registryRef.current.some(r=>r.id===id))return;
  applyIntent({kind:'robot',id});rememberRobot(id);replaceRobotQuery(id);
 },[applyIntent]);

 // Exactly one in-memory active-scope model read, shared by all consumers.
 useEffect(()=>{
  if(!scope||!selectedId||!expectedModel){setModelRead(null);return;}
  const abort=new AbortController();
  setModelRead({scope,value:null,status:'loading'});
  void apiGet<unknown>('/robots/'+encodeURIComponent(selectedId)+'/model',abort.signal)
   .then(value=>{if(!abort.signal.aborted)setModelRead(matchingModel(value,expectedModel)
     ?{scope,value,status:'ready'}:{scope,value:null,status:'unavailable'});})
   .catch(()=>{if(!abort.signal.aborted)setModelRead({scope,value:null,status:'unavailable'});});
  return ()=>abort.abort();
 },[scope,selectedId,expectedModel]);
 const selectedModel=scopedValue(scope,modelRead);
 const modelStatus:WorkspaceModelStatus=!expectedModel?'none':modelRead?.scope===scope?modelRead.status:'loading';

 // Only one existing read-only subscription per mounted workspace, not per page.
 useEffect(()=>{
  if(!enabled||!scope||!selectedId||!kind){setFeed(null);return;}
  const robot={id:selectedId,kind}, abort=new AbortController();
  let active=true,socket:WebSocket|null=null,retry:ReturnType<typeof setTimeout>|undefined;
  let sawSnapshot=false,sawImu=false;
  setFeed(emptyFeed(scope));
  const patch=(fn:(old:Feed)=>Feed)=>{if(active)setFeed(old=>old?.scope===scope?fn(old):old);};
  const path='/robots/'+encodeURIComponent(selectedId);
  void apiGet<unknown>(path+'/telemetry',abort.signal)
   .then(value=>{if(!sawSnapshot&&isTelemetrySnapshot(value)&&matchesRobot(value,robot))patch(old=>({...old,snapshot:value}));}).catch(()=>{});
  void apiGet<unknown>(path+'/imu',abort.signal)
   .then(value=>{if(!sawImu&&isImuObservation(value)&&matchesRobot(value,robot))patch(old=>({...old,imu:value}));}).catch(()=>{});
  void apiGet<unknown>('/events?robot_id='+encodeURIComponent(selectedId)+'&limit=80',abort.signal)
   .then(value=>{if(Array.isArray(value)){const rows=value.filter((v):v is ConsoleEvent=>isConsoleEvent(v)&&matchesRobot(v,robot));patch(old=>({...old,events:mergeWorkspaceEvents(old.events,rows)}));}}).catch(()=>{});
  const connect=()=>{
   if(!active)return;
   const ws=new WebSocket(streamUrl(selectedId));socket=ws;
   ws.onopen=()=>{if(socket===ws)patch(old=>({...old,streamStatus:'live'}));};
   ws.onmessage=message=>{
    if(!active||socket!==ws)return;
    try{
     const frame=JSON.parse(String(message.data)) as StreamFrame;
     if(frame.schema_version!=='console.v1'||frame.robot_id!==selectedId||!matchesRobot(frame.data,robot))return;
     if(frame.type==='telemetry'&&isTelemetrySnapshot(frame.data)){
      sawSnapshot=true;const value=frame.data;
      patch(old=>({...old,snapshot:value,history:[...old.history,value].slice(-60)}));
     }else if(frame.type==='imu'&&isImuObservation(frame.data)){
      sawImu=true;const value=frame.data;patch(old=>({...old,imu:value}));
     }else if(frame.type==='event'&&isConsoleEvent(frame.data)){
      const value=frame.data;patch(old=>({...old,events:mergeWorkspaceEvents([value],old.events)}));
     }
    }catch{/* Discard malformed or foreign frames. */}
   };
   ws.onerror=()=>{if(socket===ws)patch(old=>({...old,streamStatus:'offline'}));};
   ws.onclose=()=>{
    if(!active||socket!==ws)return;
    patch(old=>({...old,streamStatus:'offline'}));retry=setTimeout(connect,3000);
   };
  };
  connect();
  return ()=>{
   active=false;abort.abort();if(retry)clearTimeout(retry);
   if(socket){socket.onopen=null;socket.onmessage=null;socket.onerror=null;socket.onclose=null;socket.close();}
  };
 },[enabled,scope,selectedId,kind]);
 const current=enabled&&feed?.scope===scope?feed:null;
 return {robots,selectedRobot,selectRobot,refreshRobots,selectionError,selectedModel,modelStatus,workspaceScope:scope,
  snapshot:current?.snapshot??null,imu:current?.imu??null,history:current?.history??[],events:current?.events??[],
  modules,status,streamStatus:current?.streamStatus??(enabled&&selectedRobot?'connecting':'offline') as StreamStatus,apiError,applyLocation};
}
type WorkspaceValue=ReturnType<typeof useWorkspaceState>;
const WorkspaceContext=createContext<WorkspaceValue|null>(null);

function RouteSelection({apply}:{apply:(query:string)=>void}){
 const query=useSearchParams().toString();
 const pathname=usePathname();
 useLayoutEffect(()=>{apply(query);},[pathname,query,apply]);
 return null;
}
export function ConsoleWorkspaceProvider({children}:{children:ReactNode}){
 const path=usePathname();
 const enabled=SECTIONS.some(s=>path==='/'+s.id)||path==='/live'||path==='/live/configure';
 const value=useWorkspaceState(enabled);
 // Suspense is only around the query observer, not the server-rendered page.
 return createElement(WorkspaceContext.Provider,{value},
  enabled?createElement(Suspense,{fallback:null},createElement(RouteSelection,{apply:value.applyLocation})):null,children);
}
export function useConsole(){
 const value=useContext(WorkspaceContext);
 if(!value)throw Error('Console Workspace provider unavailable');
 return value;
}
