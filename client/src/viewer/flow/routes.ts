import { acinarSite } from '../chest/connection.ts'
import { bind } from '../arbor/bind.ts'
import { intestinalBed } from '../gut/mesentery.ts'
import { Vector3, type Mesh,type Box3 } from 'three'
import pelvic from '../../../../data/parameters/iliac.json' with {type:'json'}
import viscera from '../../../../data/parameters/viscera.json' with {type:'json'}
import { pulmonaryRoutes,type PulmonaryRoutes } from './lobes.ts'
import { divide,refine } from './iliac.ts'
import { models } from '../../simulation/circulation.ts'
import { walls,wallAt, type Station } from './walls.ts'
import female from '../../../../data/parameters/vessels/anatomy-female.json' with { type: 'json' }
import male from '../../../../data/parameters/vessels/anatomy-male.json' with { type: 'json' }
import overviewFemale from '../../../../data/parameters/vessels/overview-female.json' with { type: 'json' }
import overviewMale from '../../../../data/parameters/vessels/overview-male.json' with { type: 'json' }
import playbackFemale from '../../../../data/parameters/vessels/female.json' with { type: 'json' }
import playbackMale from '../../../../data/parameters/vessels/male.json' with { type: 'json' }

const registrations: Record<string,typeof female> = {
  'anatomy-female':female, 'anatomy-male':male, 'overview-female':overviewFemale,
  'overview-male':overviewMale, female:playbackFemale, male:playbackMale,
}

function attachment(mesh: Mesh, facet: number, u: number, v: number) {
  const geometry = mesh.geometry
  const indices = geometry.index!.array
  const pos = geometry.attributes.position
  const p = new Vector3()
  const read = (i: number) => p.fromBufferAttribute(pos,indices[facet*3+i])
  return new Vector3().addScaledVector(read(0),u).addScaledVector(read(1),v)
    .addScaledVector(read(2),1-u-v).applyMatrix4(mesh.matrixWorld)
}

// Equal fractions of transit time sweep equal volumes through tapered segments.
export function column(stations: Station[]) {
  const cumulative = [0]
  const distance=[0]
  for (let i=1;i<stations.length;i++) {
    const a = stations[i-1], b = stations[i]
    const r = a.radius, s = b.radius
    const length=a.p.distanceTo(b.p)
    distance.push(distance[i-1]+length)
    cumulative.push(cumulative[i-1]+length*(r*r+r*s+s*s))
  }
  const volume = cumulative.at(-1)!
  const length=distance.at(-1)!
  const reach=(i:number)=>Math.min(.45*length,.008+6*stations[i].radius)
  const start=reach(0),end=reach(stations.length-1)
  const taper=distance.map(d=>{
    const t=Math.min(1,d/start,(length-d)/end)
    return 1-t*t*(3-2*t)
  })
  function lighting(station:number,base:number,entry:number,exit:number){
    const nearby=distance[station]<length/2?entry:exit
    return base+taper[station]*(nearby-base)
  }
  function stationAt(t: number) {
    const wanted = volume*Math.max(0,Math.min(1,t))
    let i=0, end=stations.length-1
    while (end>i+1) {
      const k = (i+end)>>1
      if (cumulative[k]<=wanted) i=k
      else end=k
    }
    const a=stations[i], b=stations[i+1]
    const u = (wanted-cumulative[i])/(cumulative[i+1]-cumulative[i])
    const r=a.radius, s=b.radius
    if(u===0||u===1||r===s)return i+u
    const radius=Math.cbrt((1-u)*r*r*r+u*s*s*s)
    // Factoring the difference of cubes keeps nearly cylindrical segments stable.
    return i+u*(s*s+r*s+r*r)/(radius*radius+r*radius+r*r)
  }
  function sampleAt(at:number,p:Vector3) {
    const i=Math.min(stations.length-2,Math.floor(at))
    const a = stations[i], b = stations[i+1]
    p.lerpVectors(a.p,b.p,at-i)
    return a.radius+(b.radius-a.radius)*(at-i)
  }
  const sample=(t:number,p:Vector3)=>sampleAt(stationAt(t),p)
  function phaseAt(station:number){
    const i=Math.floor(station),f=station-i
    if(!f)return cumulative[i]/volume
    const r=stations[i].radius,s=stations[i+1].radius
    const radius=r+f*(s-r)
    const fraction=f*(r*r+r*radius+radius*radius)/(r*r+r*s+s*s)
    return (cumulative[i]+fraction*(cumulative[i+1]-cumulative[i]))/volume
  }
  return { stations, sample, sampleAt, stationAt, phaseAt, lighting,volumeMl:volume*Math.PI*1e6/3 }
}

export type VascularModel = ReturnType<typeof connect>

export function backbone(id:string,parts:Map<string,Mesh>) {
  const records:typeof female = parts.get('aorta')?.geometry.userData.anchors ?? registrations[id]
  if(!records)throw Error('Missing vascular registration for '+id)
  return records.map(({from,to,names,rings,native},index) => {
    if(native.length+1!==rings.length)throw Error('Invalid vascular binding '+id+' '+from)
    const stations = rings.map(([r,source,a,b,c,d,e,f,t]) => {
      const owner = parts.get(names[source])!
      const p = source<0 ? new Vector3(a,b,c).multiplyScalar(.001)
        : attachment(owner,a,b,c).lerp(attachment(owner,d,e,f),t)
      if (!Number.isFinite(p.lengthSq()) || r<=0) throw Error('Invalid wall for '+from)
      const point:Station={p,radius:r*.001}
      if(source>=0&&owner.geometry.userData.regions){
        const ix=owner.geometry.index!
        const part=wallAt(owner,ix.getX(3*a))
        if(part&&part===wallAt(owner,ix.getX(3*d)))point.wall=part
      }
      return point
    })
    const lumen = column(stations)
    if (Math.abs(lumen.volumeMl-records[index].volume) > .005) throw Error('Stale vessel geometry for '+id+' '+from)
    return {from,to,names,native,...lumen}
  })
}

export function connect(id:string,parts:Map<string,Mesh>,bounds?:Map<string,Box3>) {
  const body:'female'|'male'=id.endsWith('female')?'female':'male'
  const circuit=models[body]
  const film=!id.includes('-')
  const key=film?body:`anatomy-${body}` as const
  const prior=circuit.slice(0,pelvic.volumes[body].length)
  const major=divide(backbone(id,parts),prior,pelvic.set[key],film)
  const channels=refine(major,circuit,viscera.set[key],film)
  const branches=channels.map((line,i)=>{
    const edge=circuit[i],lumen=column(line.stations)
    if(!film&&Math.abs(lumen.volumeMl-viscera.volumes[body][i])>.005)
      throw Error('Outdated circulation fit for '+edge.name)
    return {...line,...edge,...lumen}
  })
  const beds=new Map<number,PulmonaryRoutes>()
  for(const branch of branches)if(branch.from.endsWith('Lung')){
    const packed=parts.get('lung_'+branch.from[0])?.geometry.userData.perfusion
    if(packed)beds.set(branch.index,pulmonaryRoutes(packed,branch))
  }
  const gut=branches.find(b=>b.to==='gut')
  const mesentery=gut&&!film?intestinalBed(gut,gut.index):undefined
  const lungs=film?[]:branches.filter(b=>b.from.endsWith('Lung')).map(b=>acinarSite(b,body))
  const tree=parts.get('aorta')?.geometry.userData.arbor
  const limbs=tree&&bounds?{body,branches,bounds}:undefined
  const network=walls(parts,branches,beds,mesentery,lungs,limbs)
  const arbor=tree?bind(tree,parts,network,id.startsWith('anatomy-'),branches):undefined
  return {id,body:body as 'female'|'male',branches,...network,arbor,dispose(){
    arbor?.dispose()
    network.dispose()
  }}
}
