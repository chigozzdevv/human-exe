import { orientation } from '../micro/window.ts'
import { CatmullRomCurve3, Matrix4, Vector3 } from 'three'
import type { VascularModel } from '../flow/routes.ts'
import { type Digestive,lumen,sweptVolume } from './trace.ts'
import { expansion } from './storage.ts'
import { entry } from '../lymph/entry.ts'
import { ease, approach, type Framing } from '../atlas/journey.ts'

const point=(x:number,y:number,z:number)=>new Vector3(x,y,z)
export function swallowSpan(u:number) {
  return .153+.014*u-.036*ease(u,.025,.29)*(1-ease(u,.53,.94))
}

export function liningFrame(tract:Digestive) {
  const {inner,outer,station}=tract.villus
  const up=inner.clone().sub(outer).normalize()
  const across=(tract.sweep?.travel(0)??tract.intestine).getTangent((station-36)/240).negate()
  across.addScaledVector(up,-across.dot(up)).normalize()
  const normal=across.clone().cross(up)
  return new Matrix4().makeBasis(across,up,normal).scale(point(1e-6,1e-6,1e-6)).setPosition(inner)
}

function build(tract:Digestive,vessels:VascularModel) {
  const {returnSite}=tract.villus
  const supply=vessels.branches.find(b=>b.to==='gut')!
  const vein=vessels.branches.find(b=>b.from==='gut')!
  const incoming=new Vector3()
  if(vessels.mesentery)incoming.copy(supply.stations[vessels.mesentery.fork].p)
  else supply.sample(.973,incoming)
  const world=liningFrame(tract)
  const local=world.clone().invert()
  const source=incoming.clone().applyMatrix4(local),target=returnSite.p.clone().applyMatrix4(local)
  const root=point(-42,-28,4),tip=point(42,-28,4)
  const capillary=new CatmullRomCurve3([root,point(-44,78,9),point(-55,209,13),point(-37,314,13),
    point(-39,420,11),point(-28,468,12),point(-13,484,12),point(0,486,12),point(15,483,12),point(31,467,12),
    point(39,426,9),point(36,375,10),point(45,280,14),point(36,200,13),point(51,110,6),tip])
  capillary.arcLengthDivisions=450
  const inlet=new CatmullRomCurve3([source,source.clone().add(point(190,673,-104)),source.clone().lerp(root,.55),point(-187,-415,115),point(-87,-140,23),root])
  const outlet=new CatmullRomCurve3([tip,point(75,-165,7),point(113,-514,2),point(104,-1120,66),target])
  const lacteal=new CatmullRomCurve3([point(-4,-1022,1),point(6,0,8),point(-4,184,10),point(2,293,10),point(-5,408,10)])
  const drain=(u:number)=>5.65+17*ease(u,0,.14)+34*ease(u,.12,.35)+47*ease(u,.31,.78)
  const feeder=(u:number)=>5.65+9*ease(u,0,.064)+41*ease(u,.063,.33)
  const collector=entry(tract.body,lacteal,world)
  const apex=capillary.getLengths()[capillary.arcLengthDivisions*7/15]/capillary.getLength()
  return {vessels,apex,collector,local,supply,vein,incoming,world,inlet,capillary,outlet,lacteal,drain,feeder}
}

type Portal=ReturnType<typeof build>
const sites=new WeakMap<Digestive,Portal>()

export function registerVillus(tract:Digestive,network:VascularModel){
  const current=sites.get(tract)
  if(current&&network.branches[current.vein.index]===current.vein)return current
  const data=build(tract,network)
  sites.set(tract,data)
  return data
}

export function bendView(tract:Digestive,start:Framing,amounts:{gastricMl?:number|null,emptiedMl?:number|null},phase:number,portrait:number) {
  const distention=expansion(amounts.gastricMl??0)
  const front=tract.capacity.distance(sweptVolume(amounts.emptiedMl??0),distention)
  const end=(tract.villus.station-36)/240
  const center=new Vector3(),sample=new Vector3()
  const u=Math.min(end,front)
  const width=.079*(1-ease(phase,.117,.179))
  // Average nearby points along the occupied lumen to avoid snapping across tight folds.
  for(let i=0;i<=12;i++){
    const v=Math.max(0,u-i*width/12)
    center.addScaledVector(lumen(tract,distention,v,0,0,sample),13-i)
  }
  center.divideScalar(91)
  const step=ease(phase,0,.066)
  const bend=approach(start,center,.161*portrait,step,.09,-.094)
  const near=ease(front,end-.081,end)
  const framing=approach(bend,tract.villus.inner,.012*portrait,near*ease(phase,.132,.213),-.28,-.215)
  return {framing,arrival:ease(front,end,end+.012)}
}

export function foldView(tap:Portal,t:number,aspect:number,widen=true){
  const along=ease(t,.504,.641)
  const drainage=ease(t,.64,.781)
  const lens=new Vector3(0,257,0)
  const brush=ease(t,.306,.424)
  lens.lerp(new Vector3(0,505,13),brush)
  const cap=tap.capillary
  const apex=tap.apex
  if(t>.486){
    lens.lerp(cap.getPointAt(apex+(1-apex)*along),ease(t,.486,.536))
    if(drainage)lens.lerp(tap.outlet.getPointAt(drainage),ease(t,.64,.664))
  }
  const span=684*.132**brush*6.4**(1-ease(t,.187,.312))*3.98**ease(t,.458,.606)*(widen?10.8**drainage:1)
  const turn=ease(t,.529,.711)
  const yaw=.21+.525*turn
  const pitch=-.43-.605*turn
  return {lens,span:span/Math.min(1,aspect**.29),yaw,pitch,apex,brush,along,drainage}
}

export function focusFold(base:Framing,tap:Portal,t:number,aspect:number,weight:number,
  route:'venule'|'lacteal'|'portal',pose?:(v:Vector3)=>Vector3) {
  const {lens,span,yaw,pitch,along,drainage,brush}=foldView(tap,t,aspect,route!=='portal')
  if(route==='lacteal'){
    lens.lerpVectors(point(0,257,0),point(-4,402,12),brush)
    lens.lerp(tap.lacteal.getPointAt((1-along*.29)*(1-drainage)),ease(t,.516,.558))
  }
  const target=lens.applyMatrix4(tap.world)
  const mounted=approach(base,pose?pose(target):target,span*1e-6,weight,yaw,pitch)
  const turn=ease(t,.156,.206)*(1-ease(t,.546,.702))*ease(weight,0,.386)
  const side=ease(t,.208,.338)
  const azimuth=.036+side*(-.505+.848*t-.174*drainage)
  const angle=1.407+side*(.146-.175*brush-1.407)
  return orientation(mounted,tap.world,azimuth,angle,turn)
}
