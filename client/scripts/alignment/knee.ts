import { Box3, CatmullRomCurve3, Vector3, type Mesh } from 'three'
import { posePoint, posture } from '../../src/viewer/muscle/joints.ts'
import { registerFrame } from '../../src/viewer/atlas/registration.ts'
import { surface, triangles, vertices } from './surface.ts'
import type { ReferenceMesh } from '../reference.ts'
import type { Body } from '#player'

const down=new Vector3(0,-1,0),up=new Vector3(0,1,0)
const center=(box:Box3)=>box.getCenter(new Vector3())
const size=(box:Box3)=>box.getSize(new Vector3())
const bounds=(v:Vector3[])=>new Box3().setFromPoints(v)
function end(points:Vector3[],top:boolean,depth=26) {
  const {min,max}=bounds(points)
  return bounds(points.filter(p=>top?p.y>=max.y-depth:p.y<=min.y+depth))
}

export function fitKnee(body:Body,side:'l'|'r',parts:Map<string,Mesh>,data:ReferenceMesh[]){
  const sign=side==='l'?1:-1
  const source=(k:string)=>data.find(p=>p.name===k+'_'+side.toUpperCase())!
  function sample(name:string){
    const {positions}=source(name)
    return Array.from({length:positions.length/3},(_,i)=>new Vector3().fromArray(positions,i*3).multiplyScalar(1000))
  }
  function target(name:string,top:boolean){
    const key=name+'_'+side
    const m=parts.get(key)!
    registerFrame(body,key,m.geometry,m.matrixWorld)
    const pts=vertices(m),box=end(pts,top)
    return {hull:surface(triangles(m,pts)),box,origin:center(box)}
  }
  const upper=target('femur',false),lower=target('lower_leg',true)
  const cap=target('patella',false)
  const femur=end(sample('femur'),false),tibia=end(sample('tibia'),true)
  const fibula=end(sample('fibula'),true,14)
  const plateau=lower.origin.clone()
  const width=size(upper.box).x/size(femur).x
  const out=upper.origin.clone().sub(plateau)
  plateau.x+=out.x*.39
  plateau.z+=out.z*.67
  const height=(upper.box.min.y+lower.box.max.y)*.5
  const q=new Vector3(),n=new Vector3(),probe=new Vector3()
  const range=(p:Vector3)=>{
    const a=upper.hull.distance(probe.set(p.x,height-35,p.z),up,75)
    const b=lower.hull.distance(probe.set(p.x,height+35,p.z),down,75)
    const bottom=b<75?height+35-b:height-5
    const top=a<75?height-35+a:Math.max(height+11,bottom+3.2)
    return {bottom,top}
  }
  const away=(t:Pick<typeof upper,'hull'>,p:Vector3,gap:number)=>{
    const d=t.hull.nearest(p,q,n)
    if(d<gap||t.hull.inside(p)){
      const dir=p.sub(q).normalize()
      if(t.hull.inside(q.clone().addScaledVector(dir,gap)))dir.negate()
      p.multiplyScalar(gap).add(q)
    }
  }
  const from=center(tibia)
  const cartilage=center(femur),origin=upper.origin.clone()
  origin.y+=4
  cartilage.y+=4
  const ratio=size(upper.box).divide(size(femur))
  const outer=new Vector3(sign,0,0)
  const inner=outer.clone().negate()
  const cycle=Array.from({length:18},(_,i)=>1-i/18).map(flex=>{
    const step={hip:-(.281-.066*Math.sqrt(1-flex))*flex,knee:.617*flex,activation:0}
    const pose=posture(body,{l:step,r:step,phase:0,effort:1})
    function station(name:string){
      const key=name+'_'+side
      const g=parts.get(key)!
      const pts=vertices(g).map(p=>posePoint(p.multiplyScalar(.001),pose,key).multiplyScalar(1000))
      return {hull:surface(triangles(g,pts))}
    }
    return {pose,lower:station('lower_leg'),upper:station('femur')}
  })
  function seat(p:Vector3,key:string) {
    const moved=new Vector3(),delta=new Vector3()
    for(let pass=0;pass<4;pass++){
      let diff=0
      for(const state of cycle) {
        posePoint(moved.copy(p).multiplyScalar(.001),state.pose,key,moved).multiplyScalar(1000)
        delta.copy(moved)
        away(state.upper,moved,.139)
        away(state.lower,moved,.139)
        delta.sub(moved)
        if(delta.lengthSq()<1e-8)continue
        diff+=delta.lengthSq()
        const sin=state.pose!.transforms[key==='meniscus'?1:0].y
        const cos=Math.sqrt(1-sin*sin)
        p.x-=delta.x
        p.y-=cos*delta.y+sin*delta.z
        p.z-=cos*delta.z-sin*delta.y
        away(upper,p,.14)
        away(lower,p,.14)
      }
      if(diff<1e-5)break
    }
  }
  function adjust(key:string,fit:(p:Vector3,u:number)=>void){
    const pts=sample(key),box=bounds(pts)
    const {positions,indices}=source(key)
    for(const p of pts)fit(p,(p.y-box.min.y)/(box.max.y-box.min.y))
    if(key==='meniscus'){
      const links=pts.map(()=>new Set<number>())
      for(let i=0;i<indices.length;i+=3)for(let j=0;j<3;j++)links[indices[i+j]].add(indices[i+(j+1)%3]).add(indices[i+(j+2)%3])
      for(let pass=0;pass<5;pass++){
        const result=pts.map((p,i)=>{
          const t=new Vector3()
          for(const j of links[i])t.add(pts[j])
          return p.clone().lerp(t.divideScalar(Math.max(1,links[i].size)),links[i].size?.31:0)
        })
        pts.splice(0,pts.length,...result)
      }
    }
    for(const [i,p]of pts.entries()){
      for(let repeat=0;repeat<2;repeat++){
        away(upper,p,.13)
        away(lower,p,.13)
        away(cap,p,.21)
      }
      seat(p,key)
      if(!Number.isFinite(p.lengthSq()))throw Error('Knee registration failed for '+key)
      p.multiplyScalar(.001).toArray(positions,3*i)
    }
  }

  adjust('articular_cartilage_of_knee',p=>{
    p.sub(cartilage).multiply(ratio).add(origin)
    const d=upper.hull.nearest(p,q,n)
    p.lerp(q,1-.92/Math.max(.92,d))
    const {bottom}=range(p)
    p.y=Math.max(p.y,bottom+.28)
  })
  adjust('meniscus',(p,u)=>{
    p.sub(from)
    p.x=p.x*width*.94+plateau.x
    p.z=p.z*Math.min(1.02,size(upper.box).z/size(tibia).z)*.91+plateau.z
    const {top,bottom}=range(p)
    p.y=bottom+.22+u*Math.min(5.2,Math.max(.16,top-bottom-.66))
  })
  function anchor(t:typeof lower,x:number,y:number,z:number) {
    const v=new Vector3(plateau.x+sign*x,height+y,plateau.z+z)
    t.hull.nearest(v,q,n)
    v.lerp(q,.993)
    away(t,v,.18)
    return v
  }

  function fitBand(name:string,path:Vector3[],x:number,z:number){
    const profile=sample(name)
    const box=bounds(profile)
    const local=Array.from({length:17},(_,i)=>{
      const y=box.min.y+size(box).y*i/16
      const total=new Vector3()
      let sum=0
      for(const v of profile){
        const weight=1/(1+((v.y-y)/3)**4)
        total.addScaledVector(v,weight)
        sum+=weight
      }
      return total.divideScalar(sum)
    })
    const guide=new CatmullRomCurve3(path),axis=new CatmullRomCurve3(local)
    adjust(name,(p,u)=>{
      p.sub(axis.getPoint(u))
      const landing=.36+.64*Math.sin(u*Math.PI)**.58
      p.set(p.x*x*landing,0,p.z*z*landing).add(guide.getPoint(u))
    })
  }

  for(const direction of ['anterior','posterior']){
    const front=direction==='anterior'
    const start=front?anchor(lower,1,1,10):anchor(lower,-2,-3,-20)
    const stop=front?anchor(upper,6,14,-8):anchor(upper,-6,14,-3)
    const mid=start.clone().lerp(stop,.54)
    mid.x+=sign*(front?1:-1)
    mid.z+=front?1:-1
    fitBand(direction+'_cruciate_ligament_of_knee',[start,mid,stop],.53,.47)
  }
  for(const name of ['fibular','tibial']){
    const lateral=name==='fibular',dir=lateral?outer:inner
    const low=lateral?Math.max(-32,fibula.max.y-tibia.max.y-7):-58
    const high=lateral?21:24
    const start=anchor(lower,lateral?42:-24,low,lateral?-13:9)
    const end=anchor(upper,lateral?39:-38,high,-7)
    const curve=Array.from({length:25},(_,i)=>{
      const u=i/24
      const p=start.clone().lerp(end,u)
      const pt=p.clone().addScaledVector(dir,44)
      const toward=dir.clone().negate()
      const gap=Math.min(upper.hull.distance(pt,toward,44),lower.hull.distance(pt,toward,44))
      return p.addScaledVector(dir,44-gap+(lateral?2:1.2)*Math.sin(Math.PI*u))
    })
    for(let k=0;k<6;k++)for(let i=1;i<curve.length-1;i++){
      const now=curve[i],before=curve[i-1],after=curve[i+1]
      const s=.5*dir.x*(before.x+after.x-2*now.x)
      if(s>0)now.x+=dir.x*s
    }
    fitBand(name+'_collateral_ligament',curve,lateral?.3:.26,lateral?.61:.71)
  }
}
