import {Vector3,type BufferGeometry} from 'three'
import {envelope} from '../flow/envelope.ts'
import {boundaries,cuff,geometry,meshData,rings,trim,type Surface} from '../flow/collar.ts'
import type {Nephron} from './paths.ts'

export function capillaryReturn(model:Nephron,arteriole:BufferGeometry) {
  const output:Surface={points:[],index:[]}
  const openings=boundaries(arteriole)
  const termini:Vector3[][]=[]
  const end=model.vein.getPointAt(1)
  const tangent=model.vein.getTangentAt(1)
  const x=new Vector3(0,1,0).cross(tangent).normalize()
  const y=tangent.clone().cross(x)
  for(const [layer,rim]of openings.entries()){
    const shrink=layer?.342:0
    const base=envelope(model.links.map(e=>({...e,r:e.r-shrink,end:e.end-shrink})),.536)
    const cut=trim(meshData(base),v=>-16.38-v.y)
    base.dispose()
    const piece=trim(cut,v=>76.34-v.x)
    const loops=rings(piece).sort((a,b)=>piece.points[a[0]].x-piece.points[b[0]].x)
    if(loops.length!==2)throw Error('Incomplete peritubular wall')
    const [start,finish]=loops
    const inlet=rim.map(p=>piece.points.push(p)-1)
    if(!layer)inlet.reverse()
    cuff(piece,inlet,start)
    const outlet=Array.from({length:34},(_,i)=>{
      const a=2*Math.PI*i/34
      const r=3.3-shrink
      return piece.points.push(end.clone().addScaledVector(x,r*Math.cos(a)).addScaledVector(y,r*Math.sin(a)))-1
    })
    termini.push(outlet.map(i=>piece.points[i]))
    cuff(piece,finish.reverse(),outlet)
    const offset=output.points.length
    for(const q of piece.points)output.points.push(q)
    if(layer)piece.index.reverse()
    for(const id of piece.index)output.index.push(offset+id)
  }
  return {geometry:geometry(output),termini}
}
