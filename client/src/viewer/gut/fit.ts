import { Box3, BufferAttribute, BufferGeometry, CatmullRomCurve3, Euler, Sphere, Vector3 } from 'three'
import type { Body } from '#player'
import type { Station } from '../flow/walls.ts'
import fits from '../../../../data/parameters/tract.json' with {type:'json'}
import { registerBowel } from './bowel.ts'
import { reconcileBends } from './bends.ts'
import { unpack, wallRegions } from './format.ts'

const point=(p:number[])=>new Vector3().fromArray(p)
const start=(s:number)=>s<=20 ? s*16 : s===21 ? 356 : s===22 ? 372 : s===23 ? 340 : 484+24*(s-27)
const tubeSteps=12
const outlet=23+tubeSteps
const average=(pts:Vector3[])=>pts.reduce((sum,p)=>sum.add(p),new Vector3()).divideScalar(pts.length)

function register(body:Body,source:ReturnType<typeof unpack>) {
  const map=fits[body]
  const [sx,sy,sz,x0,y0,z0]=map.abdomen
  const {center,shift,angles,scale}=map.caecum
  const pivot=point(center),next=pivot.clone().add(point(shift))
  const turn=new Euler(...angles)
  const tmp=new Vector3()
  const neck=new CatmullRomCurve3(map.neck.map(point))
  const {xyz,count,stage}=source
  const src=(i:number)=>new Vector3().fromArray(xyz,i*3).multiplyScalar(.05)
  const reference=new CatmullRomCurve3(Array.from({length:21},(_,i)=>
    average(Array.from({length:8},(_,j)=>src(start(i)+j)))))
  const points:Vector3[]=[]
  const indices:number[]=[]
  for(let i=0;i<count;i++) {
    const p=src(i)
    const s=stage[i]/8
    const pos=new Vector3(p.x*sx+x0,p.z*sy+y0,-p.y*sz+z0)
    if(s<20) {
      const along=s/20
      const delta=p.sub(reference.getPoint(along))
      const center=neck.getPoint(along)
      const oriented=new Vector3(delta.x*sx,delta.z*.86,-delta.y*.98).add(center)
      pos.lerp(oriented,Math.min(1,(20-s)/2))
    }
    if(s>17 && s<23) pos.z+=map.cardia*(1-Math.abs(s-20)/3)
    if(s===277) {
      const pinch=Math.max(0,Math.min(1,(-pos.x-67)/26))*Math.max(0,Math.min(1,(956-pos.y)/18))
      pos.x+=pinch*5
      pos.z+=pinch*4
    }
    if(s>264&&s<290) {
      const t=Math.min(1,(s-264)/12,(290-s)/13)
      pos.lerp(tmp.subVectors(pos,pivot).multiplyScalar(scale).applyEuler(turn).add(next),t)
    }
    points.push(pos.multiplyScalar(.001))
    indices.push(s)
  }
  return {points,indices}
}

function inlet(faces:Uint32Array,side:number) {
  const first=side*8
  const rim:number[]=[]
  for(let i=0;i<8;i++) {
    const a=first+i,offset=i*24
    if(faces[offset]!==a || faces[offset+6]!==first+(i+1)%8) throw Error('Unrecognized lumen ring')
    rim.push(a,faces[offset+1])
  }
  return rim
}

function pharynx(body:Body,points:Vector3[],indices:number[],groups:Uint32Array[]) {
  const {mouth,palate,throat}=fits[body]
  const origin=average(points.slice(0,8))
  const inletPath=new CatmullRomCurve3([...[mouth,palate,throat].map(p=>point(p).multiplyScalar(.001)),origin])
  const path=Array.from({length:tubeSteps},(_,i)=>inletPath.getPointAt(i/tubeSteps))
  const walls=[0,1].map(side=>{
    const faces=groups[side*4]
    let next=inlet(faces,side)
    const triangles:number[]=[]
    for(let i=tubeSteps-1;i>=0;i--) {
      const center=path[i], tangent=inletPath.getTangentAt(i/tubeSteps)
      const vertical=tangent.cross(new Vector3(1,0,0)).normalize()
      const ring=next.map((_,k)=>{
        const theta=2*Math.PI*k/16
        const p=center.clone().addScaledVector(vertical,(.004+side*.0017)*Math.sin(theta))
        p.x+=(.0075+side*.0017)*Math.cos(theta)
        indices.push(i-tubeSteps)
        return points.push(p)-1
      })
      for(let k=0;k<16;k++) {
        const j=(k+1)%16
        triangles.push(ring[k],ring[j],next[j],ring[k],next[j],next[k])
      }
      next=ring
    }
    groups[4*side]=Uint32Array.from([...triangles,...faces])
    return next
  })
  return {path,walls}
}

function bridge(points:Vector3[],indices:number[],groups:Uint32Array[],returnSite:Station) {
  const {p,radius}=returnSite
  let outer=groups[6][0]
  for(const i of groups[6]) if(points[i].distanceToSquared(p)<points[outer].distanceToSquared(p)) outer=i
  const before=points[outer].clone()
  const offset=p.clone().sub(before)
  const length=offset.length()
  if(length> .01 || length<radius-1e-12) throw Error('Mesenteric outlet misses its tissue bed')
  offset.setLength(Math.max(0,length-radius))
  for(const point of points) {
    const t=Math.max(0,1-before.distanceToSquared(point)/.025**2)
    point.addScaledVector(offset,t*t)
  }
  let inner=-1
  for(const i of groups[2]) {
    if(indices[i]!==indices[outer]) continue
    if(inner<0 || points[i].distanceToSquared(points[outer])<points[inner].distanceToSquared(points[outer])) inner=i
  }
  if(inner<0) throw Error('Unpaired intestinal wall')
  return {inner:points[inner],outer:points[outer],station:indices[outer],returnSite}
}

export function fitTract(body:Body,source:ReturnType<typeof unpack>,returnSite:Station) {
  const {points,indices}=register(body,source)
  const shape=source.poses?.[body]
  if(shape)shape.ids.forEach((id,j)=>{
    if(indices[id]>1 && indices[id]<36) points[id].fromArray(shape.origin,3*j)
  })
  const groups=source.groups.map(g=>Uint32Array.from(g))
  if(!shape)reconcileBends(points,groups)
  const sweep=shape?registerBowel(points,indices,groups,shape,returnSite):undefined
  const villus=bridge(points,indices,groups,returnSite)
  const {path,walls}=pharynx(body,points,indices,groups)
  const center=(s:number)=>average(points.slice(start(s),start(s)+(s<24?8:12)))
  const oesophagus=Array.from({length:24},(_,s)=>center(s))
  const bowel=Array.from({length:241},(_,i)=>center(36+i))
  const swallow=new CatmullRomCurve3([...path,...oesophagus])
  const outletPath=Array.from({length:10},(_,i)=>center(27+i))
  const intestine=new CatmullRomCurve3(bowel)
  const stomach=outletPath[2].clone()
  const reservoir=new CatmullRomCurve3([oesophagus[23],outletPath[0].clone().lerp(oesophagus[23],.49),...outletPath])
  const axis=new BufferAttribute(new Float32Array(4*points.length),4)
  const positions=new BufferAttribute(new Float32Array(3*points.length),3)
  const anchor=new Vector3()
  for(let i=0;i<points.length;i++) {
    const p=points[i],s=indices[i]
    const ring=sweep?.center(s)
    if(ring)anchor.copy(ring)
    else if(s<=23) swallow.getPoint((s+tubeSteps)/outlet,anchor)
    else if(s>=36 && s<=276) intestine.getPoint((s-36)/240,anchor)
    else if(s>=27 && s<36) reservoir.getPoint((s-25)/11,anchor)
    else if(s<27) anchor.copy(outletPath[0])
    else anchor.copy(p)
    positions.setXYZ(i,p.x,p.y,p.z)
    axis.setXYZW(i,anchor.x,anchor.y,anchor.z,s<=23 ? (s+tubeSteps)/outlet : s)
  }
  const collar:number[]=[]
  for(let i=0;i<16;i++) {
    const j=(i+1)%16
    collar.push(walls[0][i],walls[0][j],walls[1][i],walls[0][j],walls[1][j],walls[1][i])
  }
  const surfaces=wallRegions.map((name,i)=>{
    const geometry=new BufferGeometry()
    geometry.setAttribute('position',positions)
    geometry.setAttribute('axis',axis)
    const outer=groups[i+4]
    const inner=groups[i].slice().reverse()
    const rim=i===0?collar:[]
    const faces=new Uint32Array(outer.length+inner.length+rim.length)
    faces.set(outer)
    faces.set(inner,outer.length)
    faces.set(rim,outer.length+inner.length)
    geometry.setIndex(new BufferAttribute(faces,1))
    geometry.addGroup(0,outer.length,0)
    geometry.addGroup(outer.length,inner.length+rim.length,1)
    const box=new Box3()
    for(const j of faces) box.expandByPoint(points[j])
    geometry.boundingBox=box
    geometry.boundingSphere=box.getBoundingSphere(new Sphere())
    geometry.computeVertexNormals()
    return {name,geometry,inner,outer}
  })
  return {body,shape,sweep,surfaces,swallow,stomach,reservoir,intestine,positions,axis,groups,villus}
}
export type Tract=ReturnType<typeof fitTract>
