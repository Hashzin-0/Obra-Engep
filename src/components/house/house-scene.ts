import type * as Three from 'three';

export type HouseLayer='all'|'power'|'water';

export function houseCut(ratio:number,width:number){
 return Math.round(Math.max(0,Math.min(1,Number.isFinite(ratio)?ratio:.55))*Math.max(0,Math.floor(width)));
}
export function houseCutFromPointer(x:number,left:number,width:number){
 return width>0?Math.max(0,Math.min(1,(x-left)/width)):.55;
}

export function mountHouse(T:typeof Three,host:HTMLElement,onFailure:()=>void){
 const renderer=new T.WebGLRenderer({antialias:true,alpha:true,powerPreference:'low-power'});
 renderer.outputColorSpace=T.SRGBColorSpace;
 renderer.setClearColor(0x161d24,0);
 renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.45));
 renderer.autoClear=false;
 renderer.domElement.className='ob-house-canvas';
 renderer.domElement.setAttribute('aria-hidden','true');
 const scene=new T.Scene(),camera=new T.OrthographicCamera(),out=new T.Group(),cut=new T.Group();
 const electric=new T.Group(),water=new T.Group();cut.add(electric,water);scene.add(out,cut);
 const mats=new Map<string,Three.MeshStandardMaterial>();
 const baseBox=new T.BoxGeometry(1,1,1);
 const geom=new Set<Three.BufferGeometry>([baseBox]);
 const material=(color:string)=>{
  if(!mats.has(color))mats.set(color,new T.MeshStandardMaterial({color,roughness:.76,metalness:.07}));
  return mats.get(color)!;
 };
 const box=(owner:Three.Group|Three.Scene,c:string,x:number,y:number,z:number,w:number,h:number,d:number)=>{
  const mesh=new T.Mesh(baseBox,material(c));mesh.position.set(x,y,z);mesh.scale.set(w,h,d);owner.add(mesh);return mesh;
 };
 const skin='#f4e1bc',edge='#d5c5ac',wood='#bb7850',base='#92897d',accent='#26404e',metal='#90b4bc',floor='#d8b691',ceramic='#b8ccc8';
 // The two cameras are identical: only the two bakes of the same building are scissored.
 box(scene,'#293548',0,-.24,.15,13.5,.42,9.8);
 box(scene,'#435044',0,-.04,.13,13,.12,9.4);
 box(scene,base,0,.18,0,10.75,.36,6.6);
 box(scene,floor,0,.39,0,10.5,.12,6.35);
 box(scene,'#998475',0,.12,3.7,10.6,.18,1.3);
 box(scene,'#868075',-2.6,.015,4.58,2.2,.06,.48);
 for(let i=0;i<16;i++)box(scene,'#b8a393',i*.63-4.74,.222,4.0,.605,.012,.92);
 for(let i=0;i<12;i++)box(scene,i%2?'#c5a17d':'#d3ac86',i*.86-4.74,.457,-.74,.835,.012,4.7);
 box(scene,ceramic,3.24,.46,1.99,3.95,.028,2.32);
 for(let i=0;i<5;i++)box(scene,'#8da9a9',1.34+i*.92,.48,1.97,.016,.012,2.18);
 // Furnishings and interior divisions belong to both views.
 box(scene,edge,1.06,1.34,-1.46,.16,1.75,3.55);
 box(scene,edge,3.26,1.19,.83,4.17,1.48,.14);
 box(scene,'#9f6649',-2.76,.71,-1.78,2.83,.58,1.15);
 box(scene,'#c3916a',-2.76,1.03,-2.22,2.85,1.04,.24);
 for(const x of [-3.53,-2.76,-1.99])box(scene,'#d6a47a',x,.96,-1.64,.73,.21,.76);
 box(scene,'#605549',-3.12,.469,.28,3.14,.026,2.11);
 box(scene,'#cc9770',-3.0,.89,.3,1.72,.13,.91);
 for(const x of [-3.6,-2.4])for(const z of [.03,.58])box(scene,'#563b33',x,.65,z,.09,.4,.09);
 box(scene,'#7d7471',3.49,.89,-2.54,3.2,1.05,.73);
 box(scene,'#f2dcc2',3.49,1.46,-2.54,3.22,.13,.9);
 box(scene,metal,3.81,1.525,-2.55,1.12,.045,.62);
 box(scene,'#757473',4.58,1.52,-2.55,.59,.055,.54);
 box(scene,'#234755',3.62,.85,2.42,1.75,.86,.7);
 box(scene,'#f4ebd9',3.62,1.34,2.42,1.86,.14,.83);
 box(scene,'#688a98',3.66,1.43,2.43,.81,.061,.55);
 box(scene,'#d7d0b7',1.81,.74,2.55,.64,.61,.83);
 box(scene,'#2f4d55',-.38,.93,2.39,1.0,.92,.53);
 // Façade: leave real openings for the glazing and door. The alternate view
 // removes these outside skins, not the geometry used on the finished side.
 box(out,skin,0,1.69,-3.11,10.48,2.49,.16);
 box(out,skin,-5.17,1.69,0,.18,2.49,6.24);
 box(out,skin,5.17,1.69,0,.18,2.49,6.24);
 for(const [x,w] of [[-4.88,.61],[-1.48,.32],[.39,.45],[2.1,.38],[4.89,.59]])box(out,skin,x,1.69,3.12,w,2.49,.16);
 for(const [x,w] of [[-3.11,3.0],[1.25,1.32],[3.49,2.55]]){
  box(out,skin,x,2.62,3.12,w,.66,.16);
  if(x!==1.25)box(out,skin,x,.64,3.12,w,.41,.17);
  box(out,accent,x,x===1.25?1.42:1.55,3.12,w-.07,x===1.25?1.94:1.4,.11);
  if(x!==1.25){
   for(const dx of [-.33,0,.33])box(out,metal,x+dx*w,1.56,3.185,w*.285,1.27,.022);
   box(out,'#cad7d7',x,1.75,3.20,w-.14,.044,.026);
  }
 }
 box(out,wood,1.25,1.41,3.207,1.14,1.9,.06);box(out,'#edd4a0',1.59,1.41,3.25,.24,.055,.044);
 for(let i=0;i<8;i++)box(out,'#ac7650',2.21+i*.23,1.69,3.168,.083,2.49,.105);
 box(out,'#473932',-.24,2.75,3.39,2.28,.18,1.04);
 const rise=1.19,run=3.56,angle=Math.atan2(rise,run);
 for(const sign of [-1,1]){
  const roof=box(out,'#243640',0,3.51,sign*run*.5,11.26,.16,Math.hypot(run,rise)+.12);roof.rotation.x=sign*angle;
  for(let i=0;i<23;i++){const seam=box(out,'#3a4b53',i*.48-5.28,3.605,sign*run*.5,.026,.025,Math.hypot(run,rise));seam.rotation.x=sign*angle;}
 }
 box(out,'#52606a',0,4.13,0,11.32,.12,.11);
 for(const side of [-1,1]){
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute([side*5.17,2.90,-3.13,side*5.17,2.90,3.13,side*5.17,4.08,0],3));
  g.computeVertexNormals();geom.add(g);
  const m=material('#e0cdaa');m.side=T.DoubleSide;;
  out.add(new T.Mesh(g,m));
 }
 // Modelled routes illustrate the systems; not dimensioned installation plans.
 function route(owner:Three.Group,color:string,points:number[][],radius:number){
  const vertices=points.map(([x,y,z])=>new T.Vector3(x,y,z));
  const group=new T.Group();owner.add(group);
  for(let i=1;i<vertices.length;i++){
   const a=vertices[i-1],b=vertices[i],dir=new T.Vector3().subVectors(b,a);
   const g=new T.CylinderGeometry(radius,radius,dir.length(),8);geom.add(g);
   const m=new T.Mesh(g,material(color));m.position.addVectors(a,b).multiplyScalar(.5);
   m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),dir.normalize());group.add(m);
  }
 }
 const power='#ffb93f',cold='#369ffa',returnPipe='#45ccbf';
 box(electric,'#272e35',-4.8,1.19,2.92,.52,.84,.22);
 box(electric,'#d6b775',-4.8,1.24,3.064,.44,.59,.055);
 for(let i=0;i<4;i++)box(electric,'#464f58',-4.95+i*.103,1.31,3.103,.062,.21,.04);
 route(electric,power,[[-4.8,1.24,2.87],[-4.8,.66,2.87],[-4.8,.66,-.84],[-2.2,.66,-.84],[-2.2,2.44,-.84],[-2.2,2.44,-.14]],.054);
 route(electric,power,[[-2.2,.66,-.84],[.72,.66,-.84],[.72,1.15,-.84]],.05);
 box(electric,'#fcdb8c',-2.2,2.40,-.14,.64,.17,.40);box(electric,'#f3b94c',.72,1.18,-.80,.32,.42,.13);
 route(water,cold,[[5.02,.60,2.94],[4.77,.60,2.94],[4.77,.60,-.46],[4.77,.60,-2.32],[3.82,.60,-2.32],[3.82,1.62,-2.32]],.073);
 route(water,cold,[[4.77,.60,2.35],[3.65,.60,2.35],[3.65,1.53,2.35]],.064);
 route(water,returnPipe,[[3.72,1.22,2.46],[3.72,.57,2.46],[2.13,.57,2.46],[2.13,.57,3.03],[2.13,.22,3.83]],.088);
 // A little garden makes the volume and its scale legible on small screens.
 const crown=new T.IcosahedronGeometry(1,1);geom.add(crown);
 for(const [x,z,r] of [[5.71,3.65,.56],[-5.73,3.47,.55],[-5.88,-2.72,.73],[5.74,-2.67,.66]]){
  box(scene,'#654535',x,.58,z,.12,1.04,.12);
  const m=new T.Mesh(crown,material(x>0?'#617b58':'#467371'));m.position.set(x,1.17,z);m.scale.set(r,r*.97,r);scene.add(m);
 }
 const light=new T.DirectionalLight(0xffe5c1,2.5);light.position.set(-4,11,7);
 const back=new T.DirectionalLight(0xccdcff,1.2);back.position.set(3,6,-5);
 scene.add(new T.HemisphereLight(0xe7f4ff,0x655140,2.3),light,back);
 host.append(renderer.domElement);
 let width=1,height=1,frame=0,dead=false,interactive=false,ratio=.55,layer:HouseLayer='all',angleProgress=0,last=0;
 const reduce=matchMedia('(prefers-reduced-motion: reduce)');
 const invalidate=()=>{if(!dead&&!frame&&!document.hidden)frame=requestAnimationFrame(draw);};
 const onLost=(event:Event)=>{event.preventDefault();dispose();onFailure();};
 renderer.domElement.addEventListener('webglcontextlost',onLost);
 function draw(now:number){
  frame=0;
  if(dead)return;
  if(interactive&&angleProgress<1)angleProgress=reduce.matches?1:Math.min(1,angleProgress+Math.min(44,now-last||17)/720);
  last=now;
  const smooth=1-(1-angleProgress)**3;
  const theta=.012+.56*smooth,azimuth=.66*smooth;
  camera.position.set(21*Math.sin(theta)*Math.sin(azimuth),21*Math.cos(theta),21*Math.sin(theta)*Math.cos(azimuth));
  camera.lookAt(0,.15,0);camera.updateMatrixWorld();
  const split=houseCut(ratio,width);
  renderer.setScissorTest(false);renderer.clear();
  renderer.setScissorTest(true);
  if(split>0){out.visible=true;cut.visible=false;renderer.setScissor(0,0,split,height);renderer.render(scene,camera);}
  if(split<width){
   out.visible=false;cut.visible=true;electric.visible=layer!=='water';water.visible=layer!=='power';
   renderer.setScissor(split,0,width-split,height);renderer.render(scene,camera);
  }
  renderer.setScissorTest(false);
  if(interactive&&angleProgress<1)invalidate();
 }
 function resize(){
  width=Math.max(1,host.clientWidth);height=Math.max(1,host.clientHeight);
  const a=width/height,spread=Math.max(6.6,8.35/a);
  camera.left=-spread*a;camera.right=spread*a;camera.top=spread;camera.bottom=-spread;
  camera.near=.1;camera.far=100;camera.updateProjectionMatrix();
  renderer.setSize(width,height,false);invalidate();
 }
 function dispose(){
  if(dead)return;
  dead=true;cancelAnimationFrame(frame);observer.disconnect();
  document.removeEventListener('visibilitychange',invalidate);
  renderer.domElement.removeEventListener('webglcontextlost',onLost);
  geom.forEach(g=>g.dispose());mats.forEach(m=>m.dispose());renderer.dispose();
  renderer.forceContextLoss();renderer.domElement.remove();
 }
 const observer=new ResizeObserver(resize);observer.observe(host);resize();
 document.addEventListener('visibilitychange',invalidate);
 return {set(r:number,value:HouseLayer){ratio=r;layer=value;invalidate();},play(){interactive=true;last=performance.now();invalidate();},dispose};
}
