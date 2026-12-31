import { BufferAttribute,CatmullRomCurve3,DynamicDrawUsage,Vector3 } from 'three'
import type { Tract } from './fit.ts'
import { ease } from '../atlas/journey.ts'

function ranges(ids:Uint16Array) {
  const sorted=ids.slice().sort()
  const blocks:{start:number,count:number}[]=[]
  for(const i of sorted){
    const block=blocks.at(-1)
    if(!block||block.start+block.count+96<3*i)blocks.push({start:3*i,count:3})
    else block.count=3*(i+1)-block.start
  }
  return blocks
}

export function dilation({shape,positions,axis,groups,surfaces,reservoir}:Tract){
  if(!shape)throw Error('Missing stomach registration')
  const {ids,delta,steps}=shape
  const normal=surfaces[1].geometry.getAttribute('normal') as BufferAttribute
  const offset=new BufferAttribute(new Float32Array(positions.count*3),3)
  const moving=Array.from(ids).filter(i=>axis.getW(i)>1 && axis.getW(i)<36)
  const rangesByIndex=ranges(ids)
  offset.setUsage(DynamicDrawUsage)
  normal.setUsage(DynamicDrawUsage)
  const route=new CatmullRomCurve3(reservoir.points.map(p=>p.clone()))
  const current:Vector3[]=[]
  const gradients:Vector3[]=[]
  const inside=new Set(groups[1])
  const rings=Array.from({length:19},()=>[] as number[])
  const u=new Vector3(),v=new Vector3(),normalAxis=new Vector3()
  ids.forEach(i=>{
    current[i]=new Vector3().fromBufferAttribute(positions,i)
    gradients[i]=new Vector3()
    const station=axis.getW(i)
    if(station>=27&&station<=36&&inside.has(i))rings[2*(station-27)].push(i)
  })
  if(rings.some(r=>r.length!==24))throw Error('Invalid stomach centreline')
  const centers=rings.map(()=>new Vector3())
  function normals(){
    for(const i of ids)gradients[i].setScalar(0)
    for(const layer of [1,5]){
      const f=groups[layer]
      for(let j=0;j<f.length;j+=3){
        const x=f[j],y=f[j+1],z=f[j+2]
        u.subVectors(current[y],current[x]).cross(v.subVectors(current[z],current[x]))
        if(layer===1)u.negate()
        gradients[x].add(u)
        gradients[y].add(u)
        gradients[z].add(u)
      }
    }
    for(const i of ids){
      u.copy(gradients[i]).normalize()
      normal.setXYZ(i,u.x,u.y,u.z)
    }
  }
  function update(t:number,time:number,gate:number) {
    const x=t*(steps-1),k=Math.min(steps-2,Math.floor(x)),f=x-k
    const stride=3*ids.length
    for(let j=0;j<ids.length;j++) {
      const i=ids[j],s=axis.getW(i)
      if(s<=1||s>=36)continue
      const index=k*stride+3*j
      u.fromArray(delta,index)
      if(k)u.lerp(v.fromArray(delta,index-stride),1-f)
      else u.multiplyScalar(f)
      current[i].fromBufferAttribute(positions,i).addScaledVector(u,.00001)
    }
    for(const [j,row] of rings.entries()){
      const c=centers[j].setScalar(0)
      for(const i of row)c.add(current[i])
      c.divideScalar(row.length)
      if(j%2===0)route.points[2+j/2].copy(c)
    }
    route.points[1].lerpVectors(route.points[2],route.points[0],.49)
    const tangent=normalAxis.subVectors(centers[18],centers[16]).normalize()
    const bend=ease(t,.07,.30)
    const opening=(.0044-.0016*bend)*gate*ease(t,0,.022)
    for(const i of moving){
      const s=axis.getW(i),p=current[i]
      if(s>31 && s<36 && t>0) {
        const wave=.5+.5*Math.sin(s*1.88-time*.32)
        const squeeze=ease(s,31,33)*(1-ease(s,34,36))*(.045+.145*wave)*(1-.61*gate)*ease(t,0,.03)
        const center=centers[2*(s-27)]
        p.lerp(center,squeeze)
        if(s>=35&&inside.has(i)&&opening>0){
          // The pyloric muscle relaxes around the carrier while the outer wall stays constrained.
          u.lerpVectors(centers[16],center,bend)
          v.subVectors(p,u).addScaledVector(tangent,-v.dot(tangent))
          const radius=v.length()
          if(radius>0&&radius<opening)p.addScaledVector(v,opening/radius-1)
        }
      }
      u.subVectors(p,v.fromBufferAttribute(positions,i)).multiplyScalar(t>0?1/t:0)
      offset.setXYZ(i,u.x,u.y,u.z)
    }
    normals()
    for(const a of [normal,offset]){
      a.clearUpdateRanges()
      for(const {start,count} of rangesByIndex)a.addUpdateRange(start,count)
      a.needsUpdate=true
    }
  }
  return {current,route,offset,update,rings}
}
