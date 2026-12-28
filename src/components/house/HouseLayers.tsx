'use client';

import {useEffect,useId,useRef,useState,type CSSProperties,type PointerEvent} from 'react';
import {ArrowUpRight,Box,ChevronLeft,ChevronRight,Droplets,Layers3,Ruler,Zap} from 'lucide-react';
import {specialtySites} from '../../utils/specialtySites';
import {houseCutFromPointer,type HouseLayer} from './house-cut';
import {useVisualExperience} from '../../context/VisualExperience';
import {visualEnabled} from '../../utils/visualExperience';
import './house-layers.css';

type HouseScene=ReturnType<typeof import('./house-scene').mountHouse>;
const layers=[{id:'all',label:'Tudo',Icon:Layers3},{id:'water',label:'Água e esgoto',Icon:Droplets},{id:'power',label:'Energia',Icon:Zap}] as const;

function Draft({layer}:{layer:HouseLayer}){
 const grid=useId().replaceAll(':','');
 return <><svg className="ob-house-draft" viewBox="0 0 620 360" aria-hidden="true">
  <defs><pattern id={grid} width="19" height="19" patternUnits="userSpaceOnUse"><path d="M 19 0H0V19" stroke="#b4d3ed25" fill="none"/></pattern>
   </defs>
  <rect x="0" y="0" width="620" height="360" fill={'url(#'+grid+')'}/>
  <g fill="none" stroke="#759bb5" strokeWidth="1" opacity=".76">
   <path d="M95 42H525M95 46V37M525 46V37M103 37l-11 9M530 37l-11 9M67 74V281M61 74H74M61 281H74M61 80l11-11M61 287l11-11"/>
   <path d="M94 291H525M115 291V310M485 290V309M115 306H485" strokeDasharray="4 5"/>
   <rect x="81" y="60" width="455" height="235" rx="5"/>
  </g>
  <g fill="#afc9da" fontFamily="ui-monospace, monospace" fontSize="11" letterSpacing="1.8">
   <text x="294" y="31">10,50 m</text><text transform="rotate(-90 55 192)" x="55" y="192">6,35 m</text>
   <text x="260" y="338">PLANTA · TÉRREO</text>
  </g>
  <rect x="95" y="74" width="430" height="207" fill="#193247" stroke="#ebd2b4" strokeWidth="4"/>
  <path d="M345 75V169M345 212V282M345 167H525M116 281h98m25 0h21m55 0h65m22 0h99" fill="none" stroke="#ebd2b4" strokeWidth="4"/>
  <g fill="#698a9f" stroke="#87aabd" strokeWidth="1">
   <rect x="134" y="119" width="131" height="42" rx="5"/><rect x="137" y="119" width="121" height="12" rx="3"/>
   <rect x="153" y="187" width="98" height="53" rx="25"/><rect x="373" y="96" width="137" height="23" rx="3"/>
   <rect x="403" y="106" width="41" height="27" rx="5"/><rect x="418" y="232" width="76" height="27" rx="5"/>
   <ellipse cx="387" cy="233" rx="13" ry="17"/><rect x="112" y="244" width="21" height="34" rx="2"/>
  </g>
  <g fill="#d8e8f3" fontSize="10" fontFamily="ui-monospace, monospace" letterSpacing="1.1">
   <text x="152" y="108">SALA</text><text x="409" y="154">COZINHA</text><text x="410" y="198">BANHEIRO</text>
  </g>
  <g stroke="#698d9c" fill="#213b40"><circle cx="526" cy="289" r="13"/><circle cx="112" cy="299" r="13"/><circle cx="101" cy="57" r="10"/></g>
 </svg><svg className="ob-house-draft ob-house-draft-systems" viewBox="0 0 620 360" aria-hidden="true">
  <g fill="none" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
   <rect x="95" y="74" width="430" height="207" fill="#1a4763" opacity=".34"/>
   {layer!=='water'&&<g stroke="#ffc354"><path d="M123 249v-73h119v-37h-20m20 37h72v52"/><circle cx="222" cy="139" r="6" fill="#ffc354"/><circle cx="314" cy="228" r="5" fill="#ffc354"/></g>}
   {layer!=='power'&&<><g stroke="#63c3ff"><path d="M514 267h-24V138h-60v-19m60 131h-38v-12"/><circle cx="430" cy="119" r="5" fill="#63c3ff"/><circle cx="452" cy="238" r="5" fill="#63c3ff"/></g><path d="M444 249h-64v40" stroke="#64daca" strokeDasharray="4 7"/></>}
  </g>
 </svg></>;
}

export function HouseLayers(){
 const {preference,ready}=useVisualExperience();
 const available=ready&&visualEnabled(preference,'house3d');
 const cinematic=visualEnabled(preference,'cinematicIntro');
 const [split,setSplit]=useState(.55),[layer,setLayer]=useState<HouseLayer>('all');
 const [phase,setPhase]=useState<'draft'|'starting'|'model'|'fallback'>('draft');
 const node=useRef<HTMLDivElement>(null), stage=useRef<HTMLDivElement>(null), handle=useRef<HTMLButtonElement>(null);
 const scene=useRef<HouseScene|null>(null);
 const generation=useRef(0),working=useRef(false),alive=useRef(false),drag=useRef<number|null>(null);
 const current=useRef({split,layer,available,cinematic});current.current={split,layer,available,cinematic};
 useEffect(()=>{
  alive.current=true;
  return ()=>{alive.current=false;scene.current?.dispose();scene.current=null;};
 },[]);
 useEffect(()=>{
  if(available)return;
  generation.current+=1;working.current=false;
  scene.current?.dispose();scene.current=null;
  setPhase('draft');
 },[available]);
 useEffect(()=>{if(!cinematic)scene.current?.play(false);},[cinematic]);
 useEffect(()=>{scene.current?.set(split,layer);},[split,layer]);
 async function open(){
  if(!current.current.available||working.current||!node.current)return;
  const ticket=++generation.current;
  setPhase('starting');working.current=true;
  try{
   const [three,mod]=await Promise.all([import('three'),import('./house-scene')]);
   if(!alive.current||!current.current.available||ticket!==generation.current||!node.current)return;
   scene.current=mod.mountHouse(three,node.current,()=>{scene.current=null;if(alive.current)setPhase('fallback');});
   scene.current.set(current.current.split,current.current.layer);
   scene.current.play(current.current.cinematic);setPhase('model');handle.current?.focus({preventScroll:true});
  }catch{if(alive.current&&ticket===generation.current)setPhase('fallback');}
  finally{if(ticket===generation.current)working.current=false;}
 }
 function pointerMove(event:PointerEvent<HTMLButtonElement>){
  if(drag.current!==event.pointerId)return;
  const rect=stage.current?.getBoundingClientRect();
  if(rect)setSplit(houseCutFromPointer(event.clientX,rect.left,rect.width));
 }
 function cancel(event:PointerEvent<HTMLButtonElement>){
  if(drag.current===event.pointerId)drag.current=null;
 }
 return <section className="ob-house" aria-labelledby="ob-house-title">
  <header className="ob-house-header">
   <div><span className="ob-house-kicker"><Ruler size={14}/> OBRA ENGEP / CORTE 01</span>
   <h2 id="ob-house-title">A casa em <em>camadas.</em></h2>
   <p>Deslize o corte e veja o que fica por trás das paredes. Cada sistema leva às ferramentas do seu Obra.</p></div>
   {available&&phase!=='model'&&phase!=='fallback'&&<button type="button" className="ob-house-open" onClick={()=>void open()} disabled={phase==='starting'}><Box size={18}/>{phase==='starting'?'Abrindo o modelo…':'Explorar em 3D'}</button>}
  </header>
  <div ref={stage} className="ob-house-stage" data-model={phase==='model'} style={{'--ob-house-cut':`${split*100}%`} as CSSProperties}>
   <span className="ob-house-stamp"><i/> {phase==='model'?'MODELO 3D · CORTE VIVO':'PRANCHA 01 · PLANTA'}</span>
   <Draft layer={layer}/>
   <div ref={node} className="ob-house-scene" aria-hidden="true"/>
   <div className="ob-house-divider" aria-hidden="true"/>
   <button ref={handle} className="ob-house-handle" type="button" role="slider" aria-label="Posição do corte da casa" aria-orientation="horizontal"
    aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(split*100)}
    onPointerDown={e=>{if(e.button!==0||!e.isPrimary)return;drag.current=e.pointerId;e.currentTarget.setPointerCapture(e.pointerId);pointerMove(e);}}
    onPointerMove={pointerMove} onPointerCancel={cancel} onPointerUp={cancel} onLostPointerCapture={cancel}
    onKeyDown={e=>{
     const target={ArrowLeft:split-.03,ArrowDown:split-.03,ArrowRight:split+.03,ArrowUp:split+.03,Home:0,End:1,PageUp:split+.15,PageDown:split-.15}[e.key];
     if(target!==undefined){e.preventDefault();setSplit(Math.min(1,Math.max(0,target)));}
    }}><ChevronLeft size={15}/><ChevronRight size={15}/></button>
   <span className="ob-house-label ob-house-label-outer">{phase==='model'?'Acabamento':'Planta'}</span><span className="ob-house-label ob-house-label-inner">Instalações</span>
  </div>
  {phase==='fallback'&&<p className="ob-house-fallback" role="status">O 3D não abriu neste navegador. A planta e o corte continuam interativos.</p>}
  <div className="ob-house-controls" aria-label="Camadas da casa" role="group">
   {layers.map(({id,label,Icon})=><button key={id} type="button" aria-pressed={layer===id} onClick={()=>{setLayer(id);if(id==="power")setSplit(v=>Math.min(v,.29));if(id==="water")setSplit(v=>Math.min(v,.63));}}><Icon size={15}/>{label}</button>)}
  </div>
  <div className="ob-house-links">
   <a href={specialtySites.eletrica.href} data-line="power"><Zap size={19}/><span><strong>Eletrodutos e quadro</strong><small>{specialtySites.eletrica.label}</small></span><ArrowUpRight size={16}/></a>
   <a href={specialtySites.hidraulica.href} data-line="water"><Droplets size={19}/><span><strong>Água e esgoto</strong><small>{specialtySites.hidraulica.label}</small></span><ArrowUpRight size={16}/></a>
   <a href={specialtySites.engenharia.href} data-line="build"><Box size={19}/><span><strong>Planta e estrutura</strong><small>{specialtySites.engenharia.label}</small></span><ArrowUpRight size={16}/></a>
  </div>
 </section>;
}
