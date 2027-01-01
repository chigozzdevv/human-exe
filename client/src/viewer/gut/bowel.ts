import { CatmullRomCurve3,MathUtils,Vector3 } from 'three'
import { rings } from './bends.ts'
import { meniscus,type Column } from './liquid.ts'
import { baseline,displacement,frames } from './sections.ts'
import type { Motion } from './format.ts'
import type { Station } from '../flow/walls.ts'

const average=(points:Vector3[],row:number[])=>row.reduce((s,j)=>s.add(points[j]),new Vector3()).divideScalar(row.length)

function bands(station:number[],group:Uint32Array){
  const rows=Array.from({length:265},()=>[] as number[])
  for(const i of new Set(group)){
    const s=station[i]
    if(s>277)rows[2*(s-277)].push(i)
  }
  if(rows.slice(1).some(row=>row.length!==60))throw Error('Unknown colon surface')
  return rows
}

export function registerBowel(points:Vector3[],station:number[],groups:Uint32Array[],shape:Motion,site:Station){
  const lumen=rings(groups[2]),coat=rings(groups[6])
  const radial=points[7025]
  const poses=frames(shape,site,points[lumen[0][0]],points[lumen[480][0]],radial)
  const rest=poses[0]
  function divide(rows:number[][],side:number) {
    const refined=[rows[0]]
    const faces=new Uint32Array(2*groups[side].length)
    let k=0
    for(let i=1;i<rows.length;i++) {
      const middle=Array.from({length:24},()=>{
        station.push(36+(i-.5)/2)
        return points.push(new Vector3())-1
      })
      for(const next of [middle,rows[i]]) {
        const prev=refined.at(-1)!
        for(let j=0;j<prev.length;j++){
          const h=(j+1)%24
          faces[k++]=prev[j]
          faces[k++]=prev[h]
          faces[k++]=next[h]
          faces[k++]=prev[j]
          faces[k++]=next[h]
          faces[k++]=next[j]
        }
        refined.push(next)
      }
    }
    groups[side]=faces
    return refined
  }
  const inside=divide(lumen,2),outside=divide(coat,6)
  const angles=Array.from({length:24},(_,j)=>[Math.cos(j*Math.PI/12),Math.sin(j*Math.PI/12)])
  for(let i=1;i<960;i++){
    const {c,r,t,u,v}=rest[i]
    if(Math.abs(t.dot(u))>1e-6)throw Error('Unstable intestinal frame')
    const free=MathUtils.smoothstep(Math.min(i,960-i,Math.abs(i-444)),0,8)
    const amplitude=.104*free*(.28+.72*MathUtils.smoothstep(i,24,99)*(1-MathUtils.smoothstep(i,506,935)))
    const tilt=.0124*i+.79*Math.sin(.065*i)
    const folds=.916*i+1.42*Math.sin(.19*i)+.97*Math.sin(.062*i)
    const inlet=MathUtils.smoothstep(i,2,4)*(1-MathUtils.smoothstep(i,6,18))
    for(let j=0;j<24;j++){
      const [x,y]=angles[j]
      const p=points[inside[i][j]],q=points[outside[i][j]]
      const a=i===444?c.distanceTo(site.p)-site.radius:r
      const angle=j*Math.PI/12
      const oval=.5+.5*Math.cos(2*angle+tilt)
      const outer=a*(1-free*(.009+.048*oval+.009*Math.sin(3*angle-tilt)))
      const arc=MathUtils.smoothstep(Math.cos(angle+.14*i+.96*Math.sin(.18*i)),-.81,-.045)
      const crest=.5+.5*Math.sin(folds+.87*Math.sin(angle-tilt))
      const wall=Math.min(.00158,outer*.28)*(1-.42*inlet)
      const inner=outer*(1-amplitude*arc*crest*crest)-wall
      p.copy(c).addScaledVector(u,x*inner).addScaledVector(v,y*inner)
      q.copy(c).addScaledVector(u,x*outer).addScaledVector(v,y*outer)
    }
  }
  // At scaffold transitions and tight bends, limit interpolation to the adjacent lumen sections.
  for(let i=1;i<960;i+=2){
    const bend=Math.max(...poses.map(row=>{
      const a=row[i-1],b=row[i+1],m=row[i]
      return Math.max(a.t.distanceTo(m.t),m.t.distanceTo(b.t))*m.r*2/a.c.distanceTo(b.c)
    }))
    const chord=i===1||i===959?1:Math.max(0,Math.min(1,(bend-.42)/.34))
    if(!chord)continue
    const p=new Vector3()
    for(const row of poses) {
      const a=row[i-1],b=row[i+1],m=row[i]
      m.c.lerp(p.lerpVectors(a.c,b.c,.5),chord)
      for(const axis of ['u','v'] as const){
        p.copy(a[axis]).multiplyScalar(a.r).addScaledVector(b[axis],b.r).divideScalar(2*m.r)
        m[axis].lerp(p,chord)
      }
    }
    for(const wall of [inside,outside])for(let j=0;j<24;j++){
      p.lerpVectors(points[wall[i-1][j]],points[wall[i+1][j]],.5)
      points[wall[i][j]].lerp(p,chord)
    }
  }
  for(let i=1;i<4;i++)for(let j=0;j<24;j++){
    points[outside[i][j]].lerpVectors(points[outside[0][j]],points[outside[4][j]],i/4)
  }
  const layers=[bands(station,groups[3]),bands(station,groups[7])]
  const centers=layers[0].map((row,i)=>i===0?average(points,Array.from({length:30},(_,j)=>7025+j)):average(points,row))
  const base=baseline(centers,radial)
  const tmp=new Vector3()
  for(let i=1;i<265;i++){
    const origin=base[i],next=rest[i+961]
    const sweep=(j:number)=>{
      tmp.subVectors(points[j],origin.c)
      const x=tmp.dot(origin.u),y=tmp.dot(origin.v)
      return Math.hypot(x,y)
    }
    const extremes=layers[1][i].map(sweep)
    const r=Math.max(...extremes)
    const zone=MathUtils.smoothstep(i,0,9)*(1-MathUtils.smoothstep(i,221,251))
    const sacs=.748*i+.94*Math.sin(.108*i)+.502*Math.sin(.263*i)
    for(const [side,rows] of layers.entries()){
      for(const j of rows[i]){
        tmp.subVectors(points[j],origin.c)
        const x=tmp.dot(origin.u),y=tmp.dot(origin.v),length=Math.hypot(x,y)
        const angle=Math.atan2(y,x)+.138*Math.sin(.07*i)
        const bands=.5+.5*Math.cos(3*angle)
        const waist=.5+.5*Math.cos(sacs+.94*Math.sin(angle+.05*i))
        const ridges=.082*bands**3+.115*waist**3*(1-.62*bands)
        const radius=next.r*(.61+.38*length/r)*(1-zone*ridges)-(side?0:.00118)
        const ratio=radius/length
        points[j].copy(next.c).addScaledVector(next.u,x*ratio).addScaledVector(next.v,y*ratio)
      }
    }
  }
  const count=rest.length
  const steps=poses.length
  const data=displacement(poses)
  const center=(u:number)=>u>=36&&u<=276?rest[4*(u-36)].c:u>277?rest[961+2*(u-277)].c:undefined
  const index=(s:number)=>s>=36&&s<=276?4*(s-36):s>277?961+2*(s-277):-1
  const delta=new Vector3()
  function transform(p:Vector3,s:number,t:number,out:Vector3) {
    const i=index(s)
    if(i<0||t===0)return out.copy(p)
    const time=t*(steps-1),k=Math.min(steps-2,Math.floor(time)),f=time-k
    const at=12*(k*count+i),size=12*count
    const read=(j:number)=>data[at+j]*(1-f)+data[at+j+size]*f
    const {x,y,z}=delta.subVectors(p,rest[i].c)
    return out.set(x*read(0)+y*read(4)+z*read(8)+read(3),
      x*read(1)+y*read(5)+z*read(9)+read(7),x*read(2)+y*read(6)+z*read(10)+read(11))
  }
  const section=inside.map(ring=>ring.map(i=>points[i]))
  const edge=section.length-1
  const liquid=meniscus(points,inside,rest)
  const along=new Vector3()
  function content(u:number,angle:number,radius:number,t:number,out:Vector3,column?:Column){
    const row=Math.max(0,Math.min(1,u))*edge
    const index=Math.min(edge-1,Math.floor(row))
    const turn=angle/(2*Math.PI)
    const phase=Math.min(24-1e-12,24*(turn-Math.floor(turn)))
    const j=Math.floor(phase),next=(j+1)%24
    const amount=Math.max(0,Math.min(.65,radius))
    const at=(i:number,p:Vector3)=>{
      p.lerpVectors(section[i][j],section[i][next],phase-j).lerp(rest[i].c,1-amount)
      if(column)liquid.immerse(p,i,j,next,phase-j,amount,column)
      return transform(p,36+i*.25,t,p)
    }
    return at(index,out).lerp(at(index+1,along),row-index)
  }
  const path=new CatmullRomCurve3(section.map((_,i)=>rest[i].c.clone()))
  path.arcLengthDivisions=edge
  let at=-1
  function travel(t:number){
    if(at===t)return path
    at=t
    for(let j=0;j<=edge;j++)transform(rest[j].c,36+j*.25,t,path.points[j])
    path.updateArcLengths()
    return path
  }
  const left=angles.map(()=>new Vector3()),right=angles.map(()=>new Vector3())
  const a=new Vector3(),b=new Vector3(),cross=new Vector3()
  const volume=(x:Vector3,y:Vector3,z:Vector3)=>x.dot(cross.crossVectors(y,z))
  function measure(t:number,cumulative:Float64Array) {
    let prev=left,next=right
    transform(rest[0].c,36,t,a)
    for(let j=0;j<24;j++)transform(section[0][j],36,t,prev[j])
    for(let i=1;i<=edge;i++){
      const s=36+i/4
      transform(rest[i].c,s,t,b)
      for(let j=0;j<24;j++)transform(section[i][j],s,t,next[j])
      let v=0
      for(let j=0;j<24;j++){
        const h=(j+1)%24
        v+=volume(prev[j],prev[h],next[h])+volume(prev[j],next[h],next[j])
        v+=volume(a,prev[h],prev[j])+volume(b,next[j],next[h])
      }
      if(!(v>0)) throw Error('Invalid moving intestinal section '+i)
      cumulative[i]=cumulative[i-1]+v*1e6/6
      a.copy(b)
      const swap=prev
      prev=next
      next=swap
    }
  }
  return {data,count,steps,center,transform,travel,content,measure,surface:liquid.surface}
}
