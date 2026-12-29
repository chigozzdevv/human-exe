import {SphereGeometry,Vector3,type WebGLRenderer} from 'three'
import {ease} from '../atlas/journey.ts'
import { discPaint,erythrocyte } from '../flow/erythrocyte.ts'
import {fraction,sampleSolute,suspension,scatter,seed} from '../flow/particles.ts'
import {approachTime,streamline} from '../flow/streamline.ts'
import type {Slide} from '../micro/slide.ts'
import {route,type Lobule,type liverSample} from './lobule.ts'
import type {conduit} from './tributaries.ts'

type Channels=ReturnType<typeof conduit>
type Field=ReturnType<typeof liverSample>
type Passage=Channels['passages'][number]

function interval(stem:Passage,line:Lobule['returnVein']){
  const radius=line.stations.at(stem.entering?0:-1)!.radius
  const speed=line.volumeMl/(Math.PI*1e6*radius**2*line.transit)
  const {elapsed}=approachTime(stem.length,speed,111)
  const length=stem.length+stem.lumen.length
  const approach=approachTime(length,speed,111)
  return {elapsed,beyond:approach.elapsed-elapsed,sample(t:number,p:Vector3){
    const d=approach.position(t)*length
    if(d>stem.length)return stem.lumen.sample(d-stem.length,p)
    const u=d/stem.length
    return stem.sample(stem.entering?1-u:u,p)
  }}
}

export function crossing(unit:Lobule,vessels:Channels,input:number,lane:number) {
  const start=interval(vessels.passages[input],unit.supply[input])
  const end=interval(vessels.passages[2],unit.returnVein)
  const bed=route(unit,input,lane)
  const first=start.elapsed,last=first+bed.duration
  const duration=last+end.elapsed
  function travel(t:number,p:Vector3) {
    if(t<=first)return start.sample(first-t,p)
    if(t>=last)return end.sample(t-last,p)
    return bed.travel(t-first,p)
  }
  const cycle=start.beyond+duration+end.beyond
  const carry=streamline((elapsed,p)=>travel(elapsed-start.beyond,p),cycle,Math.ceil(cycle*210))
  const offsetAt=(t:number,p:Vector3,angle:number,radial:number,r:number)=>carry(t+start.beyond,p,angle,radial,r)
  return {input,first,last,duration,cycle,lead:start.beyond,trail:end.beyond,travel,offsetAt,entry:first+bed.entry,exit:first+bed.exit,share:bed.share}
}

export function perfusion(s:Slide,unit:Lobule,vessels:Channels) {
  const routes=unit.supply.flatMap((_,a)=>unit.rows.map((_,b)=>crossing(unit,vessels,a,b)))
  const packets=routes.flatMap((path,i)=>{
    const n=Math.ceil(34*path.cycle*path.share)
    return Array.from({length:n},(_,j)=>({path,offset:(j+.34*scatter(j+i*22)+seed(i))/n}))
  })
  const blood=s.group(packets.length,discPaint(s,0xbb1529),erythrocyte(18))
  const far=s.group(packets.length,s.membrane(0x961935,.14,1,.18),new SphereGeometry(1,7,5))
  const solute=suspension(packets.length*3+372)
  s.scene.add(solute.points)
  const p=new Vector3(),q=new Vector3()
  function draw(renderer:WebGLRenderer,clock:number,sample:Field,effect:number,detail:number,enzyme:Vector3,span:number,bend?:(v:Vector3)=>Vector3){
    const {incoming,mixed,outgoing}=sample
    const extended=span>170
    blood.reset()
    far.reset()
    solute.begin(renderer.domElement.height,renderer.getPixelRatio(),0,21,1-.25*detail)
    for(const [i,{path,offset}]of packets.entries()){
      const {input,first,last,duration,offsetAt,entry,exit,lead,trail,cycle}=path
      const t=fraction(clock/cycle+offset)*cycle-lead
      if(!extended&&(t<first-.2||t>last+.2))continue
      const theta=seed(i)*Math.PI*2+.63*clock
      offsetAt(t,p,theta,Math.sqrt(scatter(i)),3.87)
      bend?.(p)
      const mesh=span>735?far:blood
      mesh.add(p.x,p.y,p.z,mesh===far?3.8:.94,mesh===far?1.55:.89,mesh===far?3.8:.96,theta,2.37*i,.76*clock+i)
      for(let j=0;j<3;j++){
        const u=t+.037*(j+1)
        if(u>=duration+trail)continue
        const size=offsetAt(u,p,theta+2.4*j,Math.sqrt(scatter(i+173*j))*.78,.91)
        bend?.(p)
        const mixing=ease(u,entry,exit),conversion=ease(u,exit,last)
        const level=(k:number)=>incoming[input][k]*(1-mixing)+mixed[k]*(mixing-conversion)+outgoing[k]*conversion
        const {weight,violet}=sampleSolute(level(0),level(1),3*i+j)
        const near=ease(u,-lead,-lead+.17)*(1-ease(u,duration+trail-.17,duration+trail))
        solute.add(p,Math.min(size*.64,Math.max(1.74,size*.36)),near*weight,violet)
      }
    }
    const exchange=Math.sqrt(effect)*(1-ease(span,246,540))*(1-detail)
    if(exchange>0)for(const [i,line]of unit.rows.entries())for(let j=0;j<46;j++){
      if(!i&&j%2)continue
      const k=i*51+j
      const t=fraction(clock*.64+seed(k))
      const u=ease(t,0,.5)*(1-ease(t,.5,1))
      const d=line.sample(.19+.62*scatter(k)+.046*t,q)
      const side=i===0?1:i===unit.rows.length-1?-1:j%2===0?1:-1
      p.copy(q)
      p.y+=side*(d*.58+u*8.26)
      p.z+=(1-u)*d*.62+u*11
      p.x+=.54*Math.sin(t*9+j)
      bend?.(p)
      solute.add(p,1.93,exchange*Math.sin(t*Math.PI),ease(t,.41,.63))
    }
    if(detail>0)for(let i=0;i<42;i++){
      const t=fraction(clock*.66+seed(i))
      const h=(.16+.89*scatter(i))*(t-.5)
      p.copy(enzyme)
      p.x+=h*2.82
      p.y+=h*.39*Math.sin(23*h+i)+.082*Math.sin(i*2.43)
      p.z+=.035+Math.abs(h)*.27
      bend?.(p)
      solute.add(p,.043,detail*Math.sin(t*Math.PI)*Math.sqrt(effect),ease(t,.496,.542))
    }
    solute.end()
  }
  return {draw,dispose:solute.dispose}
}
