import { BufferAttribute,BufferGeometry,Vector3 } from 'three'
import { bronchiolePoint,type Branch } from './branches.ts'

type Socket={axis:Vector3,center:Vector3,radius:number,distance:number,time:number,first:number}

export const inletTime=.574
export const inletSides=10

export function socketTime(b:Branch,end:boolean){
  if(end&&b.terminal)return 1
  if(!end&&b.parent<0)return inletTime
  const trim=Math.min(.32,(end?b.tip:b.radius)*1.52/b.a.distanceTo(b.b))
  return end?1-trim:trim
}

export function inletRing(b:Branch,t=inletTime){
  const center=bronchiolePoint(b,t,new Vector3())
  const d=b.control.clone().sub(b.a).lerp(b.b.clone().sub(b.control),t).normalize()
  const y=Math.abs(b.control.y-b.a.y)<=b.control.distanceTo(b.a)*.8
  const u=new Vector3(Number(!y),Number(y),0)
  u.addScaledVector(d,-d.dot(u)).normalize()
  const v=new Vector3().crossVectors(d,u)
  const radius=b.radius+(b.tip-b.radius)*t*t*(3-2*t)
  const points=Array.from({length:inletSides},(_,j)=>{
    const angle=2*Math.PI*j/inletSides
    return center.clone().addScaledVector(u,radius*Math.cos(angle)).addScaledVector(v,radius*Math.sin(angle))
  })
  return {center,points}
}

export function airwayTree(branches:Branch[],coarse=false){
  const sides=coarse?6:10,half=sides/2
  const line=new Vector3(),off=new Vector3()
  function steps({a,b,control,radius,tip,parent}:Branch){
    if(parent<0)return coarse?1:2
    const extended=a.distanceToSquared(b)>(radius*13)**2
    if(!coarse)return extended?4:3
    line.subVectors(b,a).normalize()
    off.subVectors(control,a)
    const sag=.5*off.addScaledVector(line,-line.dot(off)).length()
    const need=Math.ceil(Math.sqrt(sag/(.26*tip)))
    return Math.min(extended?4:3,Math.max(extended?2:1,need))
  }
  const rows=branches.reduce((n,b)=>n+steps(b)+1+(b.terminal?(coarse?1:3):0),0)
  const extra=coarse?branches.filter(b=>b.parent<0).length*(inletSides-sides):0
  const points=new Float32Array((sides*rows+branches.length+extra)*3)
  const index:number[]=[]
  const cos=Array.from({length:sides},(_,i)=>Math.cos(2*Math.PI*i/sides))
  const sin=Array.from({length:sides},(_,i)=>Math.sin(2*Math.PI*i/sides))
  const u=new Vector3(),v=new Vector3(),point=new Vector3(),center=new Vector3()
  const normal=new Vector3(),axis=new Vector3()
  const roots:number[]=[]
  let count=0
  function ring(c:Vector3,r:number,d:Vector3,up:Vector3){
    u.copy(up).addScaledVector(d,-d.dot(up)).normalize()
    v.crossVectors(d,u)
    const first=count
    for(let j=0;j<sides;j++){
      point.copy(c).addScaledVector(u,r*cos[j]).addScaledVector(v,r*sin[j])
      point.toArray(points,3*count++)
    }
    return first
  }
  function socket(b:Branch,end:boolean){
    const p=end?b.b:b.a,r=end?b.tip:b.radius
    const time=socketTime(b,end)
    const c=bronchiolePoint(b,time,new Vector3())
    const axis=time===0||time===1?b.control.clone().sub(p):c.clone().sub(p)
    const distance=axis.length()
    return {axis:axis.normalize(),center:c,radius:r,distance,time,first:-1}
  }
  function link(a:number,b:number,reversed=false,width=sides){
    let shift=0
    if(reversed){
      let best=Infinity
      point.fromArray(points,a*3)
      for(let j=0;j<sides;j++){
        const d=point.distanceToSquared(v.fromArray(points,(b+j)*3))
        if(d<best){shift=j;best=d}
      }
    }
    if(width===sides){
      for(let i=0;i<sides;i++){
        const j=(i+1)%sides
        const c=b+(reversed?(sides+shift-i)%sides:i),d=b+(reversed?(sides+shift-j)%sides:j)
        index.push(a+i,a+j,c,c,a+j,d)
      }
      return
    }
    const dest=(k:number)=>b+(sides+shift+(reversed?-k:k))%sides
    for(let i=0,j=0;i<width||j<sides;){
      if((i+1)*sides<=(j+1)*width){
        index.push(a+i%width,a+(i+1)%width,dest(j))
        i++
      }else{
        index.push(dest(j),a+i%width,dest(j+1))
        j++
      }
    }
  }
  const starts=branches.map(b=>socket(b,false))
  const ends=branches.map(b=>socket(b,true))
  const ports:Socket[][]=ends.map(end=>[end])
  for(const [i,b]of branches.entries())if(b.parent>=0)ports[b.parent].push(starts[i])
  function polar(d:Vector3){
    return normal.set(Number(Math.abs(d.y)>.8),Number(Math.abs(d.y)<=.8),0)
  }
  for(const [k,list]of ports.entries()){
    const a=list[0].axis
    if(list.length===1)continue
    if(list.length===2)normal.crossVectors(a,list[1].axis)
    else normal.subVectors(list[1].axis,a).cross(v.subVectors(list[2].axis,a))
    if(normal.lengthSq()<1e-11)polar(a)
    normal.normalize()
    for(const port of list){
      let limit=port.radius
      for(const other of list)if(other!==port){
        const angle=port.axis.angleTo(other.axis)
        limit=Math.min(limit,port.distance*Math.tan(.46*angle))
      }
      port.first=ring(port.center,limit,port.axis,normal)
    }
    const tips=list.map(s=>s.first)
    for(const [i,p]of tips.entries()){
      const q=tips[(i+tips.length-1)%tips.length]
      for(let j=0;j<half;j++){
        const c=q+(sides-j)%sides,d=q+sides-j-1
        index.push(p+j,c,p+j+1,p+j+1,c,d)
      }
    }
    if(tips.length===3){
      const [l,m,r]=tips
      index.push(l,m,r,l+half,r+half,m+half)
    }
    if(list.length>3||branches[k].terminal)throw Error('Invalid airway fork')
  }
  for(const [i,b]of branches.entries()){
    const {a,control,tip,radius}=b,start=starts[i],end=ends[i]
    if(b.parent<0){
      const inlet=inletRing(b)
      start.center=inlet.center
      start.first=count
      start.time=inletTime
      for(const p of inlet.points)p.toArray(points,3*count++)
      roots.push(start.first)
    }
    let previous=start.first
    let width=b.parent<0?inletSides:sides
    const segments=steps(b)
    u.fromArray(points,previous*3).sub(start.center).normalize()
    for(let j=1;j<segments;j++){
      const t=start.time+(end.time-start.time)*j/segments
      bronchiolePoint(b,t,center)
      axis.subVectors(control,a).lerp(point.subVectors(b.b,control),t).normalize()
      const current=ring(center,radius+(tip-radius)*t*t*(3-2*t),axis,u)
      link(previous,current,false,width)
      width=sides
      previous=current
    }
    if(!b.terminal){
      link(previous,end.first,true,width)
      continue
    }
    axis.copy(end.axis).negate()
    const n=coarse?2:4
    for(let i=0;i<n;i++){
      const angle=i*Math.PI/(2*n)
      center.copy(b.b).addScaledVector(axis,Math.sin(angle)*tip)
      const next=ring(center,tip*Math.cos(angle),axis,u)
      link(previous,next,false,width)
      width=sides
      previous=next
    }
    point.copy(b.b).addScaledVector(axis,tip).toArray(points,count*3)
    for(let j=0;j<sides;j++)index.push(previous+j,previous+(j+1)%sides,count)
    count++
  }
  const geometry=new BufferGeometry()
  geometry.setAttribute('position',new BufferAttribute(points.subarray(0,3*count),3))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  geometry.userData.roots=roots
  return geometry
}
