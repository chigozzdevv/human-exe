import { CatmullRomCurve3,Vector3 } from 'three'
import { rings } from './bends.ts'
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
    for(let j=0;j<24;j++){
      const [x,y]=angles[j]
      const p=points[inside[i][j]],q=points[outside[i][j]]
      const a=i===444?c.distanceTo(site.p)-site.radius:r
      const outer=i===444?a:a*(1-.023*(.5+.5*Math.cos(j*Math.PI/4+i*.2)))
      const inner=outer-Math.min(.00158,outer*.28)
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
    for(const [side,rows] of layers.entries()){
      for(const j of rows[i]){
        tmp.subVectors(points[j],origin.c)
        const x=tmp.dot(origin.u),y=tmp.dot(origin.v),length=Math.hypot(x,y)
        const radius=next.r*(.61+.38*length/r)-(side?0:.00118)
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
  const along=new Vector3()
  function content(u:number,angle:number,radius:number,t:number,out:Vector3){
    const row=Math.max(0,Math.min(1,u))*edge
    const index=Math.min(edge-1,Math.floor(row))
    const turn=angle/(2*Math.PI)
    const phase=Math.min(24-1e-12,24*(turn-Math.floor(turn)))
    const j=Math.floor(phase),next=(j+1)%24
    const amount=Math.max(0,Math.min(.65,radius))
    const at=(i:number,p:Vector3)=>{
      p.lerpVectors(section[i][j],section[i][next],phase-j).lerp(rest[i].c,1-amount)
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
  return {data,count,steps,center,transform,travel,content}
}
