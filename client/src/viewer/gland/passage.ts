import { Matrix4,Vector3 } from 'three'
import { tributary } from '../arbor/course.ts'
import { approach,ease,type Framing } from '../atlas/journey.ts'
import type { VascularModel } from '../flow/routes.ts'
import type { RespiratoryPose } from '../heart/motion.ts'
import type { Supply } from './join.ts'

export function passage(net:VascularModel,link:Supply,rest:Matrix4){
  const tracks=link.branches.map(b=>tributary(net,b.link,b.end.clone().applyMatrix4(rest)))
  const p=new Vector3(),q=new Vector3()
  function follow(base:Framing,back:boolean,t:number,aspect:number,motion:RespiratoryPose){
    const track=tracks[Number(back)]
    const span=1/Math.min(1,aspect**.62)
    const u=back?1-ease(t,0,.573):ease(t,.581,1)
    const weight=back?1-ease(t,.414,.99):ease(t,.561,.917)
    if(!weight)return base
    const first=back?track.lengths[track.origin]/track.total:0
    const x=first+(1-first)*u
    const delta=Math.sin(u*Math.PI)*.068
    p.setScalar(0)
    for(let i=-5;i<=5;i++)
      p.addScaledVector(track.point(x+delta*i/5,q),6-Math.abs(i))
    motion.point(p.divideScalar(36),p)
    const size=.0131*Math.pow(7.57,1-u)
    const goal=approach(base,p,size*span,weight,.17+.41*(1-u),.069)
    return {...goal,center:p.lerp(base.center,1-weight)}
  }
  function illuminate(outflow:boolean,amount:number,route?:Float32Array){
    const track=tracks[Number(outflow)]
    const light=route??new Float32Array(net.branches.length).fill(1)
    for(let j=0;j<light.length;j++)
      light[j]+=((j===track.branch.index?2.03:.126)-light[j])*amount
    return {light,patch:track.chain.at(-1)!.patch,weight:amount}
  }
  return {tracks,follow,illuminate}
}
