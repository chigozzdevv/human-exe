import { Quaternion,Vector3 } from 'three'
import type { Join } from './fit.ts'
import { sleeve } from './sleeve.ts'
import { leaflets } from './leaflets.ts'

function alignRim(join:Join){
  const right=(join.b?.points??join.cuff!.points).slice()
  if(join.b||join.tag>=12)right.reverse()
  const tip=join.b?join.b.normal.clone().negate():join.tangent.clone().multiplyScalar(join.tag>=12?-1:1)
  const target=join.a.points[0].clone().sub(join.a.center).normalize()
    .applyQuaternion(new Quaternion().setFromUnitVectors(join.a.normal,tip))
  let first=0,best=-Infinity
  for(const [i,p]of right.entries()){
    const dot=p.clone().sub(join.end).normalize().dot(target)
    if(dot>best){best=dot;first=i}
  }
  return right.slice(first).concat(right.slice(0,first))
}

function perimeter(points:Vector3[]) {
  const values=[0]
  for(let i=0;i<points.length;i++)values.push(values[i]+points[i].distanceTo(points[(i+1)%points.length]))
  const knots=values.map(n=>n/values.at(-1)!)
  function at(t:number) {
    const i=knots.findIndex(v=>v>t)-1
    const a=points[i],b=points[(i+1)%points.length],u=(t-knots[i])/(knots[i+1]-knots[i])
    return (p:Vector3)=>p.lerpVectors(a,b,u)
  }
  return {knots:knots.slice(0,-1),at}
}

const segments=12
export function conduit(join:Join,count:number) {
  const {a,b}=join
  const other=alignRim(join)
  const near=perimeter(a.points),far=perimeter(other)
  const samples=b?72:count?36:48
  const between=Array.from({length:samples},(_,i)=>i/samples)
  const rows=Array.from({length:segments+1},(_,j)=>j===0?near.knots:j===segments?far.knots:between)
  const jacket=sleeve(rows)
  const row=b?segments/2:1
  const gate=row/segments
  const cusps=count?leaflets(jacket,row,count):undefined
  const source=between.map(near.at),target=between.map(far.at)
  const axis=new Vector3(),tip=new Vector3(),delta=new Vector3()
  const split=join.cuff&&join.tag>=12&&join.tag<=15
  const rotations=Array.from({length:segments},()=>new Quaternion())
  const turn=new Quaternion(),travel=new Vector3()
  const relative=new Quaternion(),inv=new Quaternion(),separation=new Vector3()
  const x=new Vector3(),y=new Vector3(),p=new Vector3(),c=new Vector3()
  const first=new Vector3()
  const from=new Vector3(),to=new Vector3(),start=new Vector3(),finish=new Vector3()
  function along(t:number,out:Vector3) {
    const v=1-t
    return out.copy(from).multiplyScalar(v*v*v).addScaledVector(start,3*v*v*t)
      .addScaledVector(finish,3*v*t*t).addScaledVector(to,t*t*t)
  }
  function align() {
    from.copy(a.center)
    to.copy(join.end)
    const length=from.distanceTo(to)
    axis.copy(join.axis)
    if(b)tip.copy(b.normal).negate()
    else tip.copy(join.tangent).multiplyScalar(count?1:-1)
    start.copy(from).addScaledVector(axis,length*.3)
    finish.copy(to).addScaledVector(tip,-length*.28)
    if(split){
      separation.subVectors(to,join.cuff!.mid).normalize()
      finish.addScaledVector(separation,.115*length)
      relative.setFromUnitVectors(axis,tip)
      inv.copy(relative).invert()
      travel.subVectors(to,from).normalize()
      for(let j=1;j<segments;j++){
        const t=j/segments
        const pose=rotations[j].identity().slerp(relative,t)
        const normal=delta.copy(axis).applyQuaternion(pose)
        turn.setFromUnitVectors(normal,travel)
        pose.premultiply(rotations[0].identity().slerp(turn,.54*Math.sin(Math.PI*t)))
      }
    }
  }
  function update(open:number) {
    align()
    for(let i=0;i<a.points.length;i++)jacket.set(i,0,a.points[i])
    for(let i=0;i<other.length;i++)jacket.set(i,segments,other[i])
    for(let i=0;i<between.length;i++) {
      source[i](x).sub(from)
      target[i](y).sub(to)
      if(split)y.applyQuaternion(inv)
      for(let j=1;j<segments;j++){
        const t=j/segments
        delta.lerpVectors(x,y,t)
        if(split)delta.applyQuaternion(rotations[j])
        along(t,p).add(delta)
        jacket.set(i,j,p)
      }
    }
    if(b){
      const n=between.length
      for(let j=1;j<segments;j++){
        const k=jacket.offset[j]
        const blend=.23*Math.sin(Math.PI*j/segments)**2
        x.fromBufferAttribute(jacket.position,k+n-1)
        first.fromBufferAttribute(jacket.position,k)
        for(let i=0;i<n;i++){
          p.fromBufferAttribute(jacket.position,k+i)
          if(i+1===n)y.copy(first)
          else y.fromBufferAttribute(jacket.position,k+i+1)
          delta.addVectors(x,y).multiplyScalar(blend).addScaledVector(p,1-2*blend)
          jacket.set(i,j,delta)
          x.copy(p)
        }
      }
    }
    jacket.end()
    if(cusps)cusps.update(open,along(gate,c),axis,delta.subVectors(to,from).dot(axis))
  }
  return {jacket:jacket.geometry,cusps:cusps?.geometry,leaf:cusps,row,gate,offset:jacket.offset,rows,along,align,update,
    dispose(){jacket.geometry.dispose();cusps?.geometry.dispose()}}
}
