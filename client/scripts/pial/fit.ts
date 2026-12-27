import { Vector3 } from 'three'
import type { Site,Segment } from './branch.ts'
import { course, direction, inlet } from '../../src/viewer/flow/tree.ts'

const clamp=(t:number)=>Math.max(0,Math.min(1,t))

type Span=Segment & {points:Vector3[],fixed:boolean}
function separate(){
  const u=new Vector3(),v=new Vector3(),d=new Vector3(),shift=new Vector3()
  return (e:Span,f:Span,pad:number)=>{
    const {a,b}=e,{a:c,b:g}=f
    if(a===c||b===c||a===g||b===g)return 0
    const limit=(e.r+f.r)*(e.fixed||f.fixed?pad:1.19)+.045
    const n=e.points.length-1,m=f.points.length-1
    let best=limit*limit,x=0,y=0
    for(let k=0;k<n;k++){
      u.subVectors(e.points[k+1],e.points[k])
      const l=u.lengthSq()
      for(let j=0;j<m;j++){
        v.subVectors(f.points[j+1],f.points[j])
        d.subVectors(e.points[k],f.points[j])
        const r=v.lengthSq(),h=u.dot(v)
        const i=u.dot(d),w=v.dot(d),det=l*r-h*h
        let s=det>1e-12?clamp((w*h-i*r)/det):0
        let t=(s*h+w)/r
        if(t<0){t=0;s=clamp(-i/l)}
        else if(t>1){t=1;s=clamp((h-i)/l)}
        d.addScaledVector(u,s).addScaledVector(v,-t)
        const length=d.lengthSq()
        if(length>=best)continue
        shift.copy(d)
        if(length<1e-16)shift.crossVectors(u,v)
        best=length
        x=(k+s)/n
        y=(j+t)/m
      }
    }
    if(best>=limit*limit)return 0
    const w0=a.weight?1-x:0,w1=b.weight?x:0,w2=c.weight?1-y:0,w3=g.weight?y:0
    const freedom=w0*w0+w1*w1+w2*w2+w3*w3
    if(freedom<1e-6)return 0
    const gap=limit-Math.sqrt(best)
    shift.setLength(gap*.82/Math.max(.25,freedom))
    a.p.addScaledVector(shift,w0)
    b.p.addScaledVector(shift,w1)
    c.p.addScaledVector(shift,-w2)
    g.p.addScaledVector(shift,-w3)
    return gap
  }
}

function clearance(paths:Segment[],sign:number){
  const push=separate()
  const table=paths.map(({a,b,r})=>{
    const fixed=!a.weight&&!b.weight
    const points=[a.p,b.p]
    return {a,b,r,fixed,points,x:0,y:0,z:0,end:0,top:0,front:0}
  })
  const axes=[inlet(sign,false).axis,inlet(sign,true).axis]
  function tangent(a:Site,b:Site){
    if(!a.weight)return axes[a.r>.76?1:0]
    if(a.adjacent.length===3)return b.p.clone().sub(a.p).normalize()
    const prev=a.adjacent[0]===b?a.adjacent[1]:a.adjacent[0]
    return direction(prev.p,a.p,b.p)
  }
  return (curved:boolean,pad:number)=>{
    for(const q of table){
      const {a,b,r,points}=q
      const pad=r*1.21+.042
      if(curved&&!q.fixed){
        const path=course(a.p,b.p,tangent(a,b),tangent(b,a).clone().negate())
        if(points.length===2)points.splice(1,0,new Vector3(),new Vector3(),new Vector3(),new Vector3())
        for(let i=1;i<points.length-1;i++)path.getPoint(i/(points.length-1),points[i])
      }
      q.x=Math.min(a.p.x,b.p.x)-pad
      q.y=Math.min(a.p.y,b.p.y)-pad
      q.z=Math.min(a.p.z,b.p.z)-pad
      q.end=Math.max(a.p.x,b.p.x)+pad
      q.top=Math.max(a.p.y,b.p.y)+pad
      q.front=Math.max(a.p.z,b.p.z)+pad
      for(let j=1;j<points.length-1;j++){
        const v=points[j]
        q.x=Math.min(q.x,v.x-pad);q.y=Math.min(q.y,v.y-pad);q.z=Math.min(q.z,v.z-pad)
        q.end=Math.max(q.end,v.x+pad);q.top=Math.max(q.top,v.y+pad);q.front=Math.max(q.front,v.z+pad)
      }
    }
    table.sort((a,b)=>a.z-b.z)
    let worst=0
    for(let i=0;i<table.length;i++){
      const e=table[i]
      for(let k=i+1;k<table.length;k++){
        const f=table[k]
        if(e.front<f.z)break
        if(e.fixed&&f.fixed||e.x>f.end||e.end<f.x||e.y>f.top||e.top<f.y)continue
        worst=Math.max(worst,push(e,f,pad))
      }
    }
    return worst
  }
}

// Project the three angle gradients together so a sharp turn can move without detaching its neighbours.
function openAngle(){
  const u=new Vector3(),v=new Vector3(),da=new Vector3(),db=new Vector3(),dc=new Vector3()
  return (a:Site,c:Site,b:Site,limit:number)=>{
    u.subVectors(a.p,c.p)
    v.subVectors(b.p,c.p)
    const x=u.length(),y=v.length()
    u.divideScalar(x)
    v.divideScalar(y)
    const dot=u.dot(v)
    if(dot<=limit)return 0
    da.copy(v).addScaledVector(u,-dot).divideScalar(x)
    db.copy(u).addScaledVector(v,-dot).divideScalar(y)
    dc.addVectors(da,db).negate()
    if(!a.weight)da.setScalar(0)
    if(!b.weight)db.setScalar(0)
    const gradient=Math.max(1e-6,da.lengthSq()+db.lengthSq()+dc.lengthSq())
    const step=-Math.min(.45/Math.sqrt(gradient),(dot-limit)*.92/gradient)
    a.p.addScaledVector(da,step)
    b.p.addScaledVector(db,step)
    c.p.addScaledVector(dc,step)
    return dot-limit
  }
}

export function fit(nodes:Site[],paths:Segment[],sign:number,reserve:Segment[]){
  const gap=clearance(paths.concat(reserve),sign),angle=openAngle()
  const d=new Vector3(),t=new Vector3()
  const forks=nodes.filter(s=>s.adjacent.length===3)
  if(forks.length!==1022)throw Error('Unexpected number of branching vessels')
  for(let step=0;step<840;step++){
    let error=0
    const ease=Math.max(0,1-step/86)
    for(const n of nodes){
      if(!n.weight)continue
      const {adjacent,p}=n
      if(ease){
        p.lerp(n.target,.11*n.weight*ease)
        const a=adjacent[0],b=adjacent[1]
        if(adjacent.length===2){
          t.copy(a.p).lerp(b.p,p.distanceTo(a.p)/(p.distanceTo(a.p)+p.distanceTo(b.p)))
          p.lerp(t,.14*ease)
        }else{
          t.setScalar(0)
          for(const next of adjacent)t.add(d.subVectors(next.p,p).normalize())
          p.addScaledVector(t,.1*ease)
        }
      }
      const limit=adjacent.length===2?-.39:.42
      for(let i=1;i<adjacent.length;i++)for(let j=0;j<i;j++)
        error=Math.max(error,angle(adjacent[j],n,adjacent[i],limit))
      const width=n.r*1.3+.13
      if(p.x*sign<width)p.x=sign*width
    }
    for(const {a,b,r} of paths){
      d.subVectors(b.p,a.p)
      const distance=d.length()
      const length=Math.max(.48,(a.r+b.r)*1.48+r*.86)
      if(distance>=length)continue
      error=Math.max(error,length-distance)
      d.setLength((length-distance)*.95/(a.weight?2:1))
      b.p.add(d)
      if(a.weight)a.p.sub(d)
    }
    // Relax the extra clearance around the fixed anatomy after the mobile branches settle.
    error=Math.max(error,gap(step>=100,1.19-.118*clamp((step-490)/176)))
    if(step===839&&error>.01)throw Error('Cortical constraints did not resolve, error '+error)
    if(step>488&&error<.001)break
  }
  const shifts=nodes.map(n=>n.p.distanceTo(n.target)).sort((a,b)=>a-b)
  console.log('Cortex',sign,paths.length,'displacement',...[.5,.95,1].map(q=>shifts[Math.round(q*(shifts.length-1))]))
}
