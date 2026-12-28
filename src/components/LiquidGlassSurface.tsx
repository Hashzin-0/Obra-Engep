'use client';

import {useEffect,useState,type ComponentType} from 'react';
import type {LiquidGlassSurfaceProps} from './LiquidGlassOptical';
import {useVisualExperience} from '../context/VisualExperience';
import {visualEnabled} from '../utils/visualExperience';

export const LiquidGlassSurface=({children,className,style,...optics}:LiquidGlassSurfaceProps)=>{
  const {preference,ready,reducedMotion}=useVisualExperience();
  const allowed=ready&&!reducedMotion&&visualEnabled(preference,'opticalGlass');
  const [Surface,setSurface]=useState<ComponentType<LiquidGlassSurfaceProps>|null>(null);
  useEffect(()=>{
    if(!allowed)return;
    let active=true;
    void import('./LiquidGlassOptical').then(module=>{if(active)setSurface(()=>module.LiquidGlassSurface);}).catch(()=>{});
    return ()=>{active=false;};
  },[allowed]);
  if(allowed&&Surface)return <Surface {...optics} className={className} style={style}>{children}</Surface>;
  return <div className={className} style={{background:'var(--surface)',...style}}>{children}</div>;
};
