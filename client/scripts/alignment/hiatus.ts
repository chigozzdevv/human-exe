import { Float32BufferAttribute, Box3, Vector3, type Mesh, type Triangle } from 'three'
import type { Body } from '#player'
import { ease } from '../../src/viewer/atlas/journey.ts'
import type { Tract } from '../../src/viewer/gut/fit.ts'
import { corridor } from './corridor.ts'
import { carve, loft, sleeve, solid, type Solid } from './solid.ts'
import { vertices,triangles } from './surface.ts'

function vessel(body:Body,mesh:Mesh,changes:number[]){
  const points=vertices(mesh)
  for(let i=0;i<changes.length;i+=4)
    points[changes[i]].addScaledVector(new Vector3().fromArray(changes,i+1),.001)
  for(const p of points)corridor(p,body,mesh.name)
  return triangles(mesh,points)
}

function passage(wall:Triangle[],start:number,end:number,margin:number) {
  const rows:Vector3[][]=[]
  const rays=Array.from({length:40},(_,j)=>new Vector3(Math.cos(j*Math.PI/20),0,-Math.sin(j*Math.PI/20)))
  for(let y=start;y<end;y+=1.44){
    const points:Vector3[]=[]
    for(const {a,b,c} of wall)for(const [u,v] of [[a,b],[b,c],[c,a]]) {
      if(u.y<=y&&v.y>y)points.push(u.clone().lerp(v,(y-u.y)/(v.y-u.y)))
    }
    if(points.length<5)continue
    const center=new Box3().setFromPoints(points).getCenter(new Vector3())
    const clearance=rays.map(v=>Math.max(...points.map(q=>v.dot(q)-v.dot(center)))+margin)
    const ring=rays.map(v=>{
      let radius=100
      for(let j=0;j<rays.length;j++) {
        const cosine=v.dot(rays[j])
        if(cosine>0)radius=Math.min(radius,clearance[j]/cosine)
      }
      return center.clone().addScaledVector(v,radius)
    })
    rows.push(ring)
  }
  if(rows.length<3)throw Error('Incomplete vascular boundary')
  return loft(rows)
}

function largest(value:Solid) {
  const [whole,...fragments]=value.decompose().sort((a,b)=>b.volume()-a.volume())
  for(const part of fragments) {
    if(Math.abs(part.volume())>1)throw Error('Disconnected diaphragm surface')
    part.delete()
  }
  value.delete()
  return whole
}

export function hiatus(body:Body,model:Map<string,Mesh>,shifts:Record<string,number[]>,swallow:Tract['swallow']) {
  const f=body==='female'
  const muscle=model.get('diaphragm')!
  const pos=vertices(muscle)
  for(const p of pos) {
    const x=p.x,y=p.y-(f?1153:1223),z=p.z
    const shift=(1-ease(Math.abs(x+6),27,65))*(1-ease(Math.abs(z-8),24,62))*ease(y,-47,-7)*(1-ease(y,34,61))
    const medial=ease(x,-15,10)
    p.x-=shift*(f?10.7:10.1)
    p.y+=shift*(f?7.4:5.5)*medial*(1-ease(y,5,22))*(1-ease(z,10,33))
    p.z+=shift*(f?10:8)*medial*(1-ease(y,5,23))
  }
  muscle.geometry.setAttribute('position',new Float32BufferAttribute(pos.flatMap(p=>p.multiplyScalar(.001).toArray()),3))
  muscle.matrixWorld.identity()
  const base=largest(solid(muscle))
  const hull=(key:string)=>vessel(body,model.get(key)!,shifts[key]??[])
  const route=Array.from({length:26},(_,i)=>swallow.getPointAt(.63+i*.34/25).multiplyScalar(1000))
  const cutters=[
    sleeve(route,12.05,38),
    passage(hull('aorta'),f?1048:1095,f?1195:1250,.85),
    passage(hull('vena_cava_inferior'),f?1110:1167,f?1189:1270,.9),
  ]
  const adjusted=largest(carve(base,cutters))
  if(adjusted.genus()!==2||adjusted.volume()<.92*base.volume())throw Error('Inconsistent diaphragm clearance on '+body)
  const mesh=adjusted.getMesh()
  const position=Array.from(mesh.vertProperties,v=>Math.round(v*10000))
  const index=Array.from(mesh.triVerts)
  for(const shape of [base,adjusted,...cutters])shape.delete()
  return {position,index}
}
