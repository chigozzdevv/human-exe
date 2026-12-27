import { readFileSync } from 'node:fs'
import { Box3,Vector3,type Triangle } from 'three'
import type { extract } from './extract.ts'
import { surface } from '../alignment/surface.ts'
import { reserve } from './reserve.ts'
import { separate } from './spacing.ts'
import { field } from './wall.ts'

type Chest=Awaited<ReturnType<typeof extract>>

function axis(points:Vector3[],center:Vector3) {
  const extent=new Box3().setFromPoints(points).getSize(new Vector3())
  const dir=extent.x>extent.y&&extent.x>extent.z?new Vector3(1,0,0):extent.y>extent.z?new Vector3(0,1,0):new Vector3(0,0,1)
  const sum=new Vector3(),v=new Vector3()
  for(let i=0;i<4;i++) {
    sum.setScalar(0)
    for(const p of points){
      v.subVectors(p,center)
      sum.addScaledVector(v,v.dot(dir))
    }
    if(sum.lengthSq()>1e-15)dir.copy(sum).normalize()
  }
  return dir
}


export function tree(base:string,count:number,reference:Chest,side:string,faces:Triangle[]){
  const {airways,blood}=reference
  const tissue=Array.from({length:count},(_,i)=>field(readFileSync(base+'.lobe'+i)))
  const starts=airways.filter(r=>r.side===side)
  const ends=starts.map(r=>r.markers.at(-1)!.clone().multiplyScalar(1000))
  const directions=starts.map((r,i)=>ends[i].clone().addScaledVector(r.markers.at(-7)!,-1000).normalize())
  const roots=ends.map(q=>{
    const scores=tissue.map(f=>f.sample(q.toArray()))
    if(Math.max(...scores)<1.5)throw Error('Bronchus outside the fitted lobe at '+q.toArray())
    return scores.indexOf(Math.max(...scores))
  })
  const hit=new Vector3(),normal=new Vector3(),offset=new Vector3()
  const buckets=starts.map(()=>[] as Vector3[])
  const stride=3.45
  for(const [i,{bounds,sample}] of tissue.entries()){
    const ids=roots.flatMap((v,j)=>v===i?[j]:[])
    if(!ids.length)throw Error('No conducting bronchus in '+side+' lobe '+i)
    const [a,b,c]=bounds.min,[u,v,w]=bounds.max
    for(let z=c;z<w;z+=stride)for(let y=b;y<v;y+=stride)for(let x=a;x<u;x+=stride){
      if(sample([x,y,z])<2.05)continue
      const q=new Vector3(x,y,z)
      let best=Infinity,nearest=-1
      for(const j of ids){
        offset.subVectors(q,ends[j])
        const d=offset.length()-.29*offset.dot(directions[j])
        if(d<best){nearest=j;best=d}
      }
      buckets[nearest].push(q)
    }
  }
  const rows:number[]=[]
  const p=new Vector3(),d=new Vector3()
  function grow(root:number,a:Vector3,cloud:Vector3[],level:number,parent:number,radius:number){
    const center=new Vector3()
    for(const v of cloud)center.add(v)
    center.divideScalar(cloud.length)
    const terminal=cloud.length<16||level===8
    const tip=radius*(terminal?.51:.89)
    const sample=tissue[roots[root]].sample
    function toward(q:Vector3) {
      d.subVectors(q,a)
      const length=d.length()
      const n=Math.ceil(length/.45)
      for(let i=1;i<=n;i++){
        p.copy(a).addScaledVector(d,i/n)
        const space=radius+(tip-radius)*i/n+.93
        if(sample(p.toArray())<space||blood.nearest(p,hit,normal,space)<space)
          return a.clone().addScaledVector(d,(i-1)/n)
      }
      return q
    }
    const wanted=terminal?cloud.reduce((x,m)=>m.distanceToSquared(center)<x.distanceToSquared(center)?m:x):a.clone().lerp(center,.48)
    let b=toward(wanted)
    if(a.distanceToSquared(b)<Math.max(2.6,.52*a.distanceToSquared(wanted))){
      const cost=(m:Vector3)=>m.distanceTo(wanted)-.64*m.distanceTo(a)
      let score=a.distanceTo(b)<1?Infinity:cost(b)
      for(let j=0;j<cloud.length;j+=Math.ceil(cloud.length/26)){
        const t=toward(terminal?cloud[j]:a.clone().lerp(cloud[j],.43))
        if(a.distanceTo(t)<1)continue
        const c=cost(t)
        if(c<score){score=c;b=t}
      }
    }
    if(a.distanceToSquared(b)<.09){
      if(parent===-1)throw Error('No clearance at airway '+root)
      return false
    }
    b.multiplyScalar(100).round().multiplyScalar(.01)
    const next=rows.length/7
    rows.push(airways.indexOf(starts[root]),parent,Math.round(b.x*100),Math.round((b.y-1200)*100),Math.round(b.z*100),Math.round(radius*1000),Math.round(tip*1000))
    let count=0
    if(!terminal){
      const dir=axis(cloud,center)
      cloud.sort((x,y)=>x.dot(dir)-y.dot(dir))
      const half=cloud.length>>1
      for(const points of [cloud.slice(0,half),cloud.slice(half)])
        if(grow(root,b,points,level+1,next,tip*Math.cbrt(points.length/cloud.length)))count++
    }
    if(!count)rows[7*next+6]*=-1
    return true
  }
  for(const [i,group]of buckets.entries()){
    if(!group.length)throw Error('Empty lobular territory')
    const radius=starts[i].radius.at(-1)!*920
    grow(i,ends[i],group,0,-1,radius)
  }
  const space={air:reference.wall,blood,lung:surface(faces)}
  separate(rows,airways.map(r=>r.markers.at(-1)!.clone().multiplyScalar(1000)),space)
  reserve(rows,airways,reference.taps.find(t=>t.side===side)!,reference.exchange)
  if(rows.some(x=>!Number.isInteger(x)||Math.abs(x)>32767))throw Error('Airway packing overflow')
  return Buffer.from(Int16Array.from(rows).buffer).toString('base64')
}
