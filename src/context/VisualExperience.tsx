'use client';

import {createContext,useContext,useEffect,useState,type ReactNode} from 'react';
import {parseVisualPreference,VISUAL_EXPERIENCE_KEY,visualDefaults,type VisualPreference} from '../utils/visualExperience';

const VisualContext = createContext({preference:visualDefaults,ready:false,persisted:true,reducedMotion:false,
  setPreference: (_value:VisualPreference)=>{}});

export function VisualExperienceProvider({children}:{children:ReactNode}) {
  const [preference,setValue] = useState(visualDefaults);
  const [ready,setReady] = useState(false);
  const [persisted,setPersisted] = useState(true);
  const [reducedMotion,setReducedMotion] = useState(false);
  useEffect(()=>{
    const read=()=>{
      let value=visualDefaults;
      try {value=parseVisualPreference(window.localStorage.getItem(VISUAL_EXPERIENCE_KEY));setPersisted(true);}
      catch {setPersisted(false);}
      setValue(value);
    };
    const mq=window.matchMedia("(prefers-reduced-motion: reduce)");
    const motion=()=>setReducedMotion(mq.matches);
    mq.addEventListener("change",motion);
    motion();
    read();
    setReady(true);
    const storage=(event:StorageEvent)=>{if(event.key===VISUAL_EXPERIENCE_KEY||event.key===null)read();};
    window.addEventListener('storage',storage);
    return ()=>{window.removeEventListener('storage',storage);mq.removeEventListener('change',motion);};
  },[]);
  useEffect(()=>{
    if(!ready)return;
    const root=document.documentElement;
    root.dataset.obraVisual=preference.mode;
    return ()=>{delete root.dataset.obraVisual;};
  },[preference.mode,ready]);
  function setPreference(value:VisualPreference){
    setValue(value);
    try {
      window.localStorage.setItem(VISUAL_EXPERIENCE_KEY,JSON.stringify(value));
      setPersisted(true);
    } catch {setPersisted(false);}
  }
  return <VisualContext.Provider value={{preference,ready,persisted,reducedMotion,setPreference}}>{children}</VisualContext.Provider>;
}
export const useVisualExperience=()=>useContext(VisualContext);
