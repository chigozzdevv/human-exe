import { Vector3 } from 'three'
import type { records } from './structure.ts'

type Atom=ReturnType<typeof records>[number]
const step=.25,size=32,side=2*size+1,area=side*side
const offsets=Array.from({length:area},(_,i)=>[(i%side-size)*step,(Math.floor(i/side)-size)*step])
const moves=offsets.filter(([x,z])=>x*x+z*z<=.65**2).map(([x,z])=>({
  delta:(x+side*z)/step,cost:2.1*(x*x+z*z),
}))

export function waterPath(atoms:Atom[],chain:string,normal:number[]){
  const wall=atoms.filter(a=>a.chain===chain)
  const groups=new Map(wall.map(a=>[a.seq,a.type]))
  const npa=wall.filter(a=>a.type==='ASN'&&a.atom==='ND2'&&groups.get(a.seq+1)==='PRO'&&groups.get(a.seq+2)==='ALA')
  if(npa.length!==2)throw Error('Expected both NPA motifs')
  const [a,b]=npa.map(r=>r.p)
  const origin=a.clone().lerp(b,.5)
  const y=new Vector3(...normal).normalize()
  const z=b.clone().sub(a).cross(y).normalize()
  const x=y.clone().cross(z)
  const local=(u:number,v:number,w:number)=>origin.clone().addScaledVector(x,u).addScaledVector(y,v).addScaledVector(z,w)
  const sites=atoms.map(({p,el})=>{
    const r=p.clone().sub(origin)
    return {u:r.dot(x),v:r.dot(y),w:r.dot(z),radius:el==='O'?1.52:el==='N'?1.55:el==='S'?1.8:1.7}
  }).filter(r=>Math.max(Math.abs(r.u),Math.abs(r.w))<13)
  const band=28
  const steps:number[][]=[]
  let previous=new Float64Array(area)
  for(let j=-band;j<=band;j++){
    const v=j*.5
    const border=sites.filter(atom=>Math.abs(atom.v-v)<5)
    const best=new Float64Array(area).fill(Infinity)
    const next:number[]=[]
    for(const [id,[u,w]] of offsets.entries()){
      const radius=u*u+w*w
      if(radius>7.7**2)continue
      let space=2.35
      for(const atom of border){
        const d=(atom.u-u)**2+(atom.w-w)**2+(atom.v-v)**2
        if(d<16)space=Math.min(space,Math.sqrt(d)-atom.radius)
        if(space<.62)break
      }
      if(space<.62)continue
      const penalty=7*Math.max(0,1.48-space)**2+.021*radius+.33*(2.35-space)
      const proximity=j===0?local(u,v,w):undefined
      const anchor=proximity?3*((a.distanceTo(proximity)-3)**2+(b.distanceTo(proximity)-3)**2):0
      for(const {delta,cost} of moves){
        const parent=id+delta
        if(parent<0||parent>=area)continue
        const distance=previous[parent]+cost+penalty+anchor
        if(distance<best[id]){best[id]=distance;next[id]=parent}
      }
    }
    steps.push(next)
    previous=best
  }
  const least=Math.min(...previous)
  if(!Number.isFinite(least))throw Error('No connected solvent path')
  let id=previous.indexOf(least)
  const path=steps.reverse().map((next,i)=>{
    const [u,w]=offsets[id]
    id=next[id]
    return local(u,(band-i)*.5,w)
  }).reverse()
  const points=path.map((p,i)=>i===0||i===path.length-1?p:p.clone().multiplyScalar(.5)
    .addScaledVector(path[i-1],.25).addScaledVector(path[i+1],.25))
  const probes=points.flatMap((p,i)=>i?[points[i-1].clone().lerp(p,.5),p]:[p])
  const distance=(a:Atom)=>Math.min(...probes.map(p=>a.p.distanceTo(p)))
  const filter=wall.filter(a=>a.type==='ARG'&&a.seq===npa[1].seq+3&&a.atom==='NE')
  if(filter.length!==1||[...npa,...filter].some(a=>distance(a)>3.7))throw Error('Missed a water-channel constriction')
  if(atoms.some(a=>distance(a)<2.43))throw Error('Insufficient space for a water oxygen')
  return {points,npa:npa.map(a=>a.key),filter:filter[0].key}
}
