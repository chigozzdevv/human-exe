import { BufferAttribute, BufferGeometry, CubicBezierCurve3, Vector3 } from 'three'
import type { Contents } from '../../simulation/nutrition.ts'
import type { Balance, Field } from '../../simulation/oral.ts'
import { ease } from '../atlas/journey.ts'
import type { Digestive } from './trace.ts'

type Supply={
  serving:Pick<Field['serving'],'pourSeconds'|'transitSeconds'|'intervalSeconds'|'sips'|'drinkMl'>
  seconds:number
  solidity?:number
  outflow?:number
}

function path(a:Digestive,level:number,held:number) {
  const start=a.swallow.getPoint(1),tangent=a.swallow.getTangent(1)
  const fall=Math.max(0,start.y-level)
  const distance=start.distanceTo(a.reservoir.points[2])*.76*Math.min(1,(fall+.018)/.048)
  const end=start.clone().add(new Vector3(distance,-fall,.52*fall))
  if(held<28) {
    const bottom=a.storage.moved.reduce((p,q)=>p.y<q.y?p:q)
    end.lerp(bottom,1-ease(held,1,28))
    end.y=level
  }
  const launch=start.clone().addScaledVector(tangent,.63*distance)
  const turn=start.clone().add(new Vector3(distance*.98,-.39*fall,(end.z-start.z)*.64))
  return new CubicBezierCurve3(start,launch,turn,end)
}

export function gastric(a:Digestive,b:Pick<Balance,'freshMl'|'gastricMl'>&{outflow?:number},field?:Supply) {
  const total=b.gastricMl
  const gate=Math.max(field?.solidity??0,1-Math.exp(-(b.outflow??field?.outflow??0)))
  let volume=0,tail=0,head=0,impact=0
  if(field) {
    const {serving,seconds}=field
    const dt=seconds-serving.transitSeconds
    const sip=Math.min(serving.sips-1,Math.floor(dt/serving.intervalSeconds))
    const age=dt-sip*serving.intervalSeconds
    const fall=serving.pourSeconds
    if(sip>=0){
      impact=ease(age,fall,fall+.15)*Math.exp(-3.5*Math.max(0,age-1))
      if(age>0 && age<1+fall) {
        const weight=Math.min(age,1)-Math.max(0,age-fall)
        volume=Math.min(total,b.freshMl,weight*serving.drinkMl/serving.sips)
        head=Math.min(1,age/fall)
        tail=Math.max(0,(age-1)/fall)
        if(head-tail<1e-4 || a.storage.fill(total-volume,field?.seconds,gate).level>=a.swallow.points.at(-1)!.y-.005)volume=0
      }
    }
  }
  const pool=a.storage.fill(total-volume,field?.seconds,gate)
  const inlet=path(a,pool.level,total-volume)
  return {...pool,volume,head,tail,impact,inlet}
}

export function stomachPool(a:Digestive,food:Contents) {
  const gastricMl=food.water??0
  return gastric(a,{gastricMl,freshMl:food.oral?.fresh??gastricMl},food.serving??food.oral)
}

const rows=40,sides=26
export function stream(a:Digestive) {
  const geometry=new BufferGeometry()
  const data=new BufferAttribute(new Float32Array(((rows+1)*sides+2)*3),3)
  const faces:number[]=[]
  for(let i=0;i<rows;i++) for(let j=0;j<sides;j++) {
    const x=i*sides+j,y=i*sides+(j+1)%sides
    faces.push(x,y,y+sides,x,y+sides,x+sides)
  }
  for(let j=0;j<sides;j++) {
    const a=rows*sides+j,b=rows*sides+(j+1)%sides
    faces.push((rows+1)*sides,(j+1)%sides,j,(rows+1)*sides+1,a,b)
  }
  geometry.setAttribute('position',data)
  geometry.setIndex(faces)
  const ring=[...new Set(a.groups[1])].filter(i=>a.axis.getW(i)===1)
    .map(i=>new Vector3().fromBufferAttribute(a.positions,i).sub(a.swallow.points.at(-1)!))
    .sort((a,b)=>Math.atan2(a.z,a.y)-Math.atan2(b.z,b.y))
  const mouth=ring.reduce((n,p,i)=>n.add(new Vector3().crossVectors(p,ring[(i+1)%ring.length])),new Vector3()).normalize()
  const gravity=new Vector3(0,-1,0)
  const x=new Vector3(),y=new Vector3(),axis=new Vector3(),normal=new Vector3()
  const centers=Array.from({length:rows+1},()=>new Vector3())
  const offsets=Array.from({length:(rows+1)*sides},()=>new Vector3())
  const edge=new Vector3(),cross=new Vector3(),next=new Vector3()
  function enclosed() {
    let sum=0
    for(let i=0;i<faces.length;i+=3){
      edge.fromBufferAttribute(data,faces[i]).sub(centers[0])
      cross.fromBufferAttribute(data,faces[i+1]).sub(centers[0])
      next.fromBufferAttribute(data,faces[i+2]).sub(centers[0])
      sum+=edge.dot(cross.cross(next))
    }
    return Math.abs(sum)*1e6/6
  }
  function update({head,tail,volume,inlet,impact}:ReturnType<typeof gastric>,time:number) {
    if(!volume){geometry.setDrawRange(0,0);return 0}
    for(let i=0;i<=rows;i++)inlet.getPoint(tail+(head-tail)*i/rows,centers[i])
    y.set(0,0,1)
    for(let i=0;i<=rows;i++) {
      const u=i/rows
      const t=tail+(head-tail)*u
      const a=Math.max(0,i-1),b=Math.min(rows,i+1)
      axis.subVectors(centers[b],centers[a])
      const length=axis.length()*rows/(b-a)
      const radius=Math.sqrt(volume*1e-6/(Math.PI*length))
      axis.normalize().lerp(mouth,1-ease(t,0,.15)).lerp(gravity,ease(t,.83,1)).normalize()
      x.crossVectors(y,axis).normalize()
      y.crossVectors(axis,x)
      const neck=.71+.29*ease(t,0,.19)
      const nose=head<1?Math.sqrt(1-ease(u,.87,1))+.012:1
      const round=tail>0?.018+Math.sqrt(ease(u,0,.14)):1
      const r=radius*neck*nose*round*(1+impact*.33*ease(t,.89,1))
      const swirl=Math.sin(t*21-time*9)*.138+.066*Math.sin(t*38-time*17)
      for(let j=0;j<sides;j++) {
        const angle=2*Math.PI*j/sides
        const ripple=.12*Math.sin(angle*3+t*19-time*8)+.093*Math.cos(angle*5.0-t*26+time*7)
        const d=r*(1+.59*swirl+ripple)
        offsets[i*sides+j].copy(x).multiplyScalar(d*Math.cos(angle)*1.11)
          .addScaledVector(y,d*Math.sin(angle)*.89)
      }
    }
    for(const [i,k] of [0,rows].entries()){
      const p=centers[k]
      data.setXYZ((rows+1)*sides+i,p.x,p.y,p.z)
    }
    function ring(scale:number) {
      for(let i=0;i<=rows;i++)for(let j=0;j<sides;j++){
        const k=i*sides+j
        normal.copy(centers[i]).addScaledVector(offsets[k],scale)
        data.setXYZ(k,normal.x,normal.y,normal.z)
      }
    }
    ring(1)
    const ml=enclosed()
    if(ml>0)ring(Math.sqrt(volume/ml))
    data.needsUpdate=true
    geometry.setDrawRange(0,faces.length)
    geometry.computeVertexNormals()
    return enclosed()
  }
  return {geometry,update}
}
