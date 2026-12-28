import { BufferAttribute,Triangle,Vector3,type Mesh } from 'three'
import joints from '../../../data/parameters/muscle.json' with {type:'json'}
import lobule from '../../../data/parameters/lobule.json' with {type:'json'}
import type { Body } from '#player'
import type { backbone } from '../../src/viewer/flow/routes.ts'
import type { Region } from './archive.ts'
import { fitPatch,type anatomy } from '../alignment/space.ts'
import { refineContacts } from './refine.ts'

type Columns=ReturnType<typeof backbone>
type Cell={p:Vector3,d:number}
const isolated=new Set([lobule.artery,lobule.portal,lobule.vein])
const portal=/portal|\bgastric |mesenteric|gastroepiploic|pancreatic|splenic|ileocolic|colic vein|ileal|appendicular|cecal|sigmoid|superior rectal/i

export function circulation(region:Region){
  if(!region.vein)return 0
  return portal.test(region.label??'')?2:1
}

function corridors(source:Columns){
  const grids=[0,1,2].map(()=>new Map<number,Cell[]>())
  const key=(x:number,y:number,z:number)=>x+2048*(y+2048*z)
  const cell=(x:number)=>Math.floor(x/7)
  const lo=new Vector3(),hi=new Vector3(),near=new Vector3()
  function visit(f:(key:number)=>boolean|void){
    for(let i=cell(lo.x);i<=cell(hi.x);i++)for(let j=cell(lo.y);j<=cell(hi.y);j++)for(let k=cell(lo.z);k<=cell(hi.z);k++){
      if(f(key(i,j,k)))return true
    }
    return false
  }
  for(const {stations,native}of source){
    for(const [i,index]of native.entries()){
      if(index<0)continue
      const a=stations[i],b=stations[i+1]
      const r=a.wall??b.wall
      if(!r)continue
      const grid=grids[circulation(r)]
      const length=a.p.distanceTo(b.p)*1000
      const n=Math.ceil(length/.91)
      for(let j=0;j<n;j++){
        const t=(j+.5)/n
        const d=1000*(a.radius+(b.radius-a.radius)*t)+2.08+.5*length/n
        const p=a.p.clone().lerp(b.p,t).multiplyScalar(1000)
        lo.copy(p).addScalar(-d)
        hi.copy(p).addScalar(d)
        visit(c=>{
          const points=grid.get(c)??[]
          grid.set(c,points)
          points.push({p,d})
        })
      }
    }
  }
  return (cls:number,t:Triangle)=>{
    lo.copy(t.a).min(t.b).min(t.c)
    hi.copy(t.a).max(t.b).max(t.c)
    return visit(c=>{
      for(const [i,grid] of grids.entries()){
        if(cls===i)continue
        const points=grid.get(c)
        if(!points)continue
        for(const {p,d} of points)if(t.closestPointToPoint(p,near).distanceToSquared(p)<d*d)return true
      }
    })
  }
}

export function resolve(parts:Map<string,Mesh>,source:Columns,body:Body,frame:ReturnType<typeof anatomy>){
  const touches=corridors(source)
  for(const [name,m]of parts){
    if(name==='pulmonary_vessels')continue
    const g=m.geometry,position=g.attributes.position,indices=g.index!.array
    const xyz:number[]=[],index:number[]=[]
    const [y,z]=joints[body].hinges[name.endsWith('_l')?'l':'r'][1]
    const knee=name.includes('_leg_')
    const bends=(p:Vector3)=>Math.hypot(p.y-y*1000,p.z-z*1000)<57
    let offset=0
    for(const r of g.userData.regions as Region[]){
      const {count,length,first}=r
      const points=Array.from({length:count},(_,i)=>new Vector3().fromBufferAttribute(position,first+i).multiplyScalar(1000))
      const faces=Array.from(indices.subarray(offset,offset+length),i=>i-first)
      offset+=length
      const patch={points,faces}
      const cls=circulation(r)
      if(!isolated.has(r.id))refineContacts(patch,t=>touches(cls,t)||knee&&(bends(t.a)||bends(t.b)||bends(t.c)),2.55)
      r.first=xyz.length/3
      r.count=points.length
      r.length=patch.faces.length
      for(const p of points)xyz.push(p.x/1000,p.y/1000,p.z/1000)
      for(const v of patch.faces)index.push(v+r.first)
    }
    g.setAttribute('position',new BufferAttribute(new Float32Array(xyz),3))
    g.setIndex(index)
    if(knee)fitPatch(name,m,frame)
  }
}
