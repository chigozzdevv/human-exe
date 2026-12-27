import { Box3, BufferGeometry, Float32BufferAttribute, Vector3 } from 'three'
import type { Body } from '#player'
import dataset from '../../../../data/parameters/nerves.json' with {type:'json'}
import { conduction, kinds, type Cable, type Nerve } from '../../simulation/nerves.ts'
import { ease } from '../atlas/journey.ts'
import { attach } from '../muscle/joints.ts'

const sections=new Map<Body,ReturnType<typeof conduction>>()
export function network(body:Body) {
  let graph=sections.get(body)
  if(!graph) {
    graph=conduction(dataset[body] as Cable[])
    sections.set(body,graph)
  }
  return graph
}

export function nerveBounds(body:Body,bounds:Map<string,Box3>) {
  const p=new Vector3()
  for(const {path,kind} of network(body).fibres) {
    const key='nerve_'+kind
    const box=bounds.get(key)??new Box3()
    for(let j=0;j<path.length;j+=4)box.expandByPoint(p.fromArray(path,j).multiplyScalar(.001))
    bounds.set(key,box)
  }
  for(const kind of kinds)bounds.get('nerve_'+kind)!.expandByScalar(.004)
}

function group(kind:Nerve) {
  if(kind==='phrenic')return 1
  if(kind==='vagus'||kind==='pulmonary')return 2
  if(kind==='femoral'||kind==='motor')return 3
  return 0
}

export function fascicles(body:Body) {
  const {fibres}=network(body)
  const sides=9
  const geometry=new BufferGeometry()
  const count=fibres.reduce((sum,v)=>sum+(v.positions.length+2)*sides,0)
  const coords=new Float32BufferAttribute(new Float32Array(count*3),3)
  const normals=new Float32BufferAttribute(new Float32Array(count*3),3)
  const strands=new Float32BufferAttribute(new Float32Array(count*4),4)
  const bundle=new Float32BufferAttribute(new Float32Array(count*3),3)
  const index:number[]=[]
  const tangent=new Vector3(),v=new Vector3(),w=new Vector3(),offset=new Vector3(),p=new Vector3(),point=new Vector3()
  let at=0
  for(const {kind,path,side,positions} of fibres) {
    const drive=group(kind)
    const n=positions.length-1
    for(let j=-1;j<=n+1;j++) {
      const k=Math.min(n,Math.max(0,j))
      const length=positions[k],r=path[4*k+3]*.001
      const remaining=positions[n]-length
      const motion=kind==='gastric'?1-ease(remaining,1.7,10):kind==='cardiac'?1-ease(remaining,1.7,24):0
      const endpoint=j===-1||j>n
      tangent.fromArray(path,4*Math.min(n,k+1)).sub(p.fromArray(path,4*Math.max(0,k-1))).normalize()
      p.fromArray(path,4*k).multiplyScalar(.001)
      if(endpoint)p.addScaledVector(tangent,j<0?-.86*r:.86*r)
      if(j===-1)v.set(Number(Math.abs(tangent.x)<.82),Number(Math.abs(tangent.x)>=.82),0)
      v.addScaledVector(tangent,-tangent.dot(v)).normalize()
      w.crossVectors(tangent,v)
      for(let l=0;l<sides;l++) {
        const angle=l*2*Math.PI/sides
        const a=Math.cos(angle),b=Math.sin(angle)
        offset.copy(v).multiplyScalar(a).addScaledVector(w,b)
        point.copy(p)
        if(endpoint)offset.copy(tangent).multiplyScalar(j<0?-1:1)
        else point.addScaledVector(offset,r)
        coords.setXYZ(at,point.x,point.y,point.z)
        normals.setXYZ(at,offset.x,offset.y,offset.z)
        strands.setXYZW(at,length,a,b,motion)
        bundle.setXYZ(at,kinds.indexOf(kind),drive,side)
        if(j>-1) {
          const next=at+(l===sides-1?1-sides:1)
          index.push(at-sides,next-sides,at,at,next-sides,next)
        }
        at++
      }
    }
  }
  geometry.setAttribute('position',coords)
  geometry.setAttribute('normal',normals)
  geometry.setAttribute('strand',strands)
  geometry.setAttribute('bundle',bundle)
  geometry.setIndex(index)
  attach(body,geometry,'nerve')
  return geometry
}
