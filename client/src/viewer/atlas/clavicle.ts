import { Box3, Float32BufferAttribute, MathUtils, Vector3, type BufferGeometry, type Matrix4 } from 'three'
import type { Body } from '#player'
import { cuff, meshData, rings, trim } from '../flow/collar.ts'

// Start each profile at its highest point, then sample at equal intervals around the rim.
function profile(points:Vector3[],rim:number[],center:Vector3,count:number){
  const top=rim.reduce((a,b)=>points[a].y>points[b].y?a:b)
  const first=rim.indexOf(top)
  const loop=Array.from({length:rim.length+1},(_,i)=>points[rim[(first+i)%rim.length]])
  const length=[0]
  for(let i=1;i<loop.length;i++){
    const step=loop[i].distanceTo(loop[i-1])
    if(!(step>0))throw Error('Collapsed clavicle rim')
    length.push(length[i-1]+step)
  }
  let j=1
  const samples=Array.from({length:count},(_,i)=>{
    const d=i*length[rim.length]/count
    while(length[j]<d)j++
    return loop[j-1].clone().lerp(loop[j],(d-length[j-1])/(length[j]-length[j-1])).sub(center)
  })
  return samples.map((p,i)=>p.clone().multiplyScalar(.5)
    .addScaledVector(samples[(i+1)%count],.25).addScaledVector(samples[(i+count-1)%count],.25))
}

// Cut beyond the joint surfaces in world millimetres.
export function fitClavicle(body:Body,key:string,geometry:BufferGeometry,matrix:Matrix4){
  if(body!=='female'||(key!=='clavicle_l'&&key!=='clavicle_r'))return
  if(geometry.userData.clavicleFitted)return
  const side=key==='clavicle_l'?1:-1
  const source=meshData(geometry)
  // Weld the duplicate positions at normal seams before tracing the two cut rims.
  const ids=new Map<string,number>()
  const welded=source.points.map((p,i)=>{
    p.applyMatrix4(matrix).multiplyScalar(1000)
    const id=p.toArray().join(',')
    if(!ids.has(id))ids.set(id,i)
    return ids.get(id)!
  })
  source.index=source.index.map(i=>welded[i])
  const ends=trim(source,p=>Math.max(30.5-side*p.x,side*p.x-133.5))
  const {points,index}=ends
  const rims=rings(ends)
  if(rims.length!==2||rims.some(r=>r.length<3))throw Error('Invalid clavicle rims for '+key)
  const [inner,outer]=rims.sort((a,b)=>side*(points[a[0]].x-points[b[0]].x))
  const bounds=(rim:number[])=>new Box3().setFromPoints(rim.map(i=>points[i]))
  const medial=bounds(inner),lateral=bounds(outer)
  const start=medial.getCenter(new Vector3()),end=lateral.getCenter(new Vector3())

  // The left notch needs relief only on the detailed mesh with split normals.
  const detailed=ids.size<source.points.length
  if(side<0||detailed){
    const relief=side>0?new Vector3(3,1.5,-2):new Vector3(-2.5,1.5,-1.5)
    const axis=relief.clone().normalize(),rim=start.dot(axis)
    for(const p of points){
      const w=MathUtils.smoothstep(rim-p.dot(axis),8,16)
      if(!w)continue
      // Taper the backward shift where the thoracic vein hugs the posterior face.
      p.x+=relief.x*w
      p.y+=relief.y*w
      p.z+=relief.z*w*MathUtils.smoothstep(p.z,14,23)
    }
  }

  const steps=28,samples=20
  let previous=inner.reverse()
  const a=profile(points,previous,start,samples),b=profile(points,outer,end,samples)

  // Bow forward and up over the vessels between the fixed joint rims.
  for(let i=1;i<steps;i++){
    const t=i/steps,s=t*t*(3-2*t),waist=Math.sin(Math.PI*t)**2
    const center=start.clone().lerp(end,s)
    center.x=start.x+(end.x-start.x)*t
    center.y+=(6+8*t)*waist-t*(1-t)*(30-15*t)
    center.z+=(15-6*t)*waist-t*(1-t)*(16-8*t)
    // The left shaft passes behind the phrenic nerve and in front of the brachial plexus.
    if(side>0){
      const phrenic=t*(1-t)**6,brachial=t*waist**2
      center.y+=4*brachial-12*phrenic
      center.z+=9*brachial-48*phrenic
    }
    const ring=a.map((p,j)=>{
      const angle=side*j*2*Math.PI/samples
      const mid=new Vector3(0,7.5*Math.cos(angle),9*Math.sin(angle))
      const offset=p.clone().lerp(b[j],s).lerp(mid,waist)
      return points.push(offset.add(center))-1
    })
    if(i===1)cuff(ends,previous,ring)
    else for(let j=0;j<samples;j++){
      const k=(j+1)%samples
      index.push(previous[j],previous[k],ring[j],ring[j],previous[k],ring[k])
    }
    previous=ring
  }
  cuff(ends,previous,outer)
  const position=new Float32Array(points.length*3)
  for(const [i,p] of points.entries())p.multiplyScalar(.001).toArray(position,3*i)
  matrix.identity()
  geometry.setAttribute('position',new Float32BufferAttribute(position,3))
  geometry.setIndex(index)
  geometry.deleteAttribute('normal')
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  geometry.userData={...geometry.userData,clavicleFitted:true}
}
