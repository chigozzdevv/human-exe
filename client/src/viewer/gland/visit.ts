import shape from '../../../../data/parameters/gland.json' with {type:'json'}
import { Vector3 } from 'three'
import { approach,ease,type Framing } from '../atlas/journey.ts'
import type { RespiratoryPose } from '../heart/motion.ts'
import { lookInside,orientation } from '../micro/window.ts'
import type { molecular } from './apical.ts'
import type { Supply } from './join.ts'
import { channel,micron,type Corpus,type lining } from './site.ts'
import type { Bed } from './vessels.ts'

function fromPit(u:number){
  const climb=ease(u,.086,.34)
  return {point:channel(-shape.depthUm*climb),span:1350*Math.pow(.132,climb),
    yaw:-.18+.3*climb,pitch:.42-.31*climb,enter:.157,weight:ease(u,.047,.15)}
}

function fromBlood(bed:Bed,connector:Supply,u:number,leaving:boolean){
  const point=new Vector3()
  const segment=connector.branches[Number(leaving)]
  const feed=ease(u,.047,.257)
  const climb=ease(u,.229,.374)
  const distance=segment.length
  const d=520*Math.expm1((1-feed)*Math.log1p(distance/520))
  segment.path.getPointAt(Math.min(1,d/distance),point)
  connector.flex(point)
  if(climb>0){
    const arc=leaving?bed.branches.at(-1)!:bed.branches[1]
    const tip=arc.path.getPointAt(leaving?1-.92*climb:.559*climb)
    if(!leaving)tip.lerp(bed.near(-shape.depthUm),ease(climb,.78,1))
    point.lerp(tip,ease(climb,0,.51))
  }
  const span=(d*.233+873)*Math.pow(.237,climb)
  return {point,span,yaw:leaving?.23:-.17,pitch:.024+.18*climb,enter:.091,weight:ease(u,.018,.089)}
}

type Entry={surface?:boolean,hold?:boolean,microscope?:ReturnType<typeof molecular>}

export function visit(unit:Corpus,bed:Bed,field:ReturnType<typeof lining>,connector:Supply,
  base:Framing,t:number,aspect:number,motion:RespiratoryPose,water:number,{surface,hold,microscope}:Entry={}){
  field.update(water)
  connector.update()
  const leaving=t>.665&&!hold
  const u=leaving?(1-t)*1.47:t
  const {point,span,yaw,pitch,enter,weight}=surface?fromPit(u):fromBlood(bed,connector,u,leaving)
  const target=motion.point(point.applyMatrix4(unit.world))
  const outer=approach(base,target,span*micron/Math.min(1,aspect**.53),ease(u,0,enter))
  const parallel=orientation(outer,unit.world,yaw,pitch,ease(u,0,Math.max(enter,.13)))
  const phase=Math.max(0,Math.min(1,(t-.41)/.297))
  const inward=ease(u,.314,.46)
  const {pose,wall}=lookInside(parallel,field.site,phase,inward,aspect,motion,true)
  const pump=microscope&&wall.weight===1?microscope(pose,t,aspect,motion):undefined
  return {pose:pump?.pose??pose,weight,wall,pump}
}
