export type HouseLayer='all'|'power'|'water';

export function houseCut(ratio:number,width:number){
 return Math.round(Math.max(0,Math.min(1,Number.isFinite(ratio)?ratio:.55))*Math.max(0,Math.floor(width)));
}
export function houseCutFromPointer(x:number,left:number,width:number){
 return width>0?Math.max(0,Math.min(1,(x-left)/width)):.55;
}
