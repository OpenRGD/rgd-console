'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {apiGet} from '@/lib/api';
import type {ModuleCatalog} from '@/lib/contracts';

/** Shared read-only catalog consumer for the Manager and Studios; not a second registry. */
export function useModuleCatalog(){
 const [catalog,setCatalog]=useState<ModuleCatalog|null>(null);
 const [error,setError]=useState<string|null>(null);
 const [loading,setLoading]=useState(true);
 const request=useRef<AbortController|null>(null);
 const mounted=useRef(false);
 const loadCatalog=useCallback(async()=>{
  if(!mounted.current)return;
  request.current?.abort();
  const controller=new AbortController();request.current=controller;
  const current=()=>mounted.current&&!controller.signal.aborted&&request.current===controller;
  setLoading(true);setCatalog(null);setError(null);
  try{
   const value=await apiGet<ModuleCatalog>('/modules/catalog',controller.signal);
   if(value.manager_contract!=='console.module-manager.v0.4a'||value.registry_contract!=='0.1.0-candidate'||value.actuation_enabled!==false||value.auto_install!==false||!Array.isArray(value.catalog))
    throw Error('Contratto Registry non atteso');
   if(current())setCatalog(value);
  }catch{if(current())setError('Catalogo Registry non disponibile o non compatibile.');}
  finally{if(current())setLoading(false);}
 },[]);
 useEffect(()=>{
  mounted.current=true;void loadCatalog();
  return()=>{mounted.current=false;request.current?.abort();request.current=null;};
 },[loadCatalog]);
 return {catalog,error,loading,loadCatalog};
}
