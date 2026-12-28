'use client';

import {useVisualExperience} from '../context/VisualExperience';
import {changeVisualMode,visualEnabled,visualLabels,visualModes,type VisualFlag,type VisualMode} from '../utils/visualExperience';

export function VisualExperienceSettings(){
  const {preference,ready,persisted,setPreference}=useVisualExperience();
  const {mode,overrides}=preference;
  const update=(flag:VisualFlag,checked:boolean)=>setPreference({...preference,overrides:{...overrides,[flag]:checked}});
  return <details className="ob-visual mx-auto my-3 w-full max-w-md text-left">
    <summary><span>Experiência visual</span><strong>{visualLabels[mode]}</strong></summary>
    <div className="ob-visual-fields">
      <label>Modo
        <select aria-label="Modo visual" disabled={!ready} value={mode} onChange={event=>setPreference(changeVisualMode(preference,event.target.value as VisualMode))}>
          {visualModes.map(value=><option key={value} value={value}>{visualLabels[value]}</option>)}
        </select>
      </label>
      <p role="status">{mode==='light'?'Planta 2D e transições simples, sem baixar efeitos desligados.':mode==='balanced'?'Casa 3D opcional, sem passeio de câmera ou refração por padrão.':'Casa 3D com passeio de câmera e cabeçalho com refração disponíveis.'}</p>
      <label><input type="checkbox" disabled={!ready} checked={visualEnabled(preference,'house3d')} onChange={event=>update('house3d',event.target.checked)}/> Modelo 3D da casa</label>
      <label><input type="checkbox" disabled={!ready} checked={visualEnabled(preference,'cinematicIntro')} onChange={event=>update('cinematicIntro',event.target.checked)}/> Animação de entrada do modelo 3D</label>
      <label><input type="checkbox" disabled={!ready} checked={visualEnabled(preference,'opticalGlass')} onChange={event=>update('opticalGlass',event.target.checked)}/> Refração no cabeçalho</label>
      {Object.keys(overrides).some(key=>['house3d','cinematicIntro','opticalGlass'].includes(key)) &&
        <button type="button" onClick={()=>{const {house3d:_h,cinematicIntro:_c,opticalGlass:_o,...other}=overrides;setPreference({...preference,overrides:other});}}>Usar padrões deste modo</button>}
      {!persisted&&<p role="status">Este navegador não conseguiu guardar a preferência. Ela vale até você sair da página.</p>}
      {ready&&mode==='light'&&persisted&&<button type="button" onClick={()=>window.location.reload()}>Carregar agora no modo Leve</button>}
    </div>
  </details>;
}
