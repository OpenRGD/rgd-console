'use client';
import {useCallback,useLayoutEffect,useState} from 'react';

/** UI comparison with a recoverable baseline. Not a canonical hash or persistence layer. */
export function useDraftBaseline<T>(value:T){
  const [baseline,setBaseline]=useState(()=>JSON.stringify(value));
  const markClean=useCallback((next:T)=>setBaseline(JSON.stringify(next)),[]);
  return {dirty:JSON.stringify(value)!==baseline,markClean};
}
export function useReportDraftDirty(dirty:boolean,report?: (dirty:boolean)=>void){
  useLayoutEffect(()=>{
    report?.(dirty);
    return ()=>report?.(false);
  },[dirty,report]);
}
