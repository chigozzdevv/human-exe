import {Vector3} from 'three'
import {approach,ease,type Framing} from '../atlas/journey.ts'
import type {RespiratoryPose} from '../heart/motion.ts'
import type {conduit} from './tributaries.ts'
import {micron,type Lobule} from './lobule.ts'

type Branches=ReturnType<typeof conduit>

export function objective(phase:number,active:boolean,section:boolean,forming:boolean,focus:Vector3,enzyme:Vector3,protein?:{group:{position:Vector3},span:number}){
  const close=active?ease(phase,.186,.338)*(1-ease(phase,.674,.765)):ease(phase,.105,.489)*(1-ease(phase,.586,.894))
  const detail=section?(active?ease(phase,.299,.437)*(1-ease(phase,.647,.756)):
    .742*ease(phase,.274,.49)*(1-ease(phase,.56,.78))*Number(forming)):0
  const progress=phase-.5
  const center=new Vector3(progress*78,6.7*close,4.4*close)
  if(active||detail)center.lerp(focus,active?ease(close,.03,.986):ease(detail,0,.36))
  center.lerp(enzyme,ease(detail,.18,.82))
  const span=166*.257**close*.0089**detail
  const plane={center,span,yaw:.14+.67*progress-.46*detail,pitch:.067+.12*close+.058*detail,shift:0}
  const contact=active&&protein?ease(phase,.393,.487)*(1-ease(phase,.623,.694)):0
  const pocket=contact&&protein?approach(plane,protein.group.position,protein.span*1.17,contact,(phase-.492)*4.8,.044):plane
  return {...pocket,detail,contact}
}

export function field(body:Framing,lens:Framing,phase:number,aspect:number,unit:Lobule,channels:Branches,motion?:RespiratoryPose) {
  const cover=1/Math.min(1,aspect**.64)
  const returning=phase>.5
  const parent=channels.passages[returning?2:0]
  const gate=ease(phase,.056,.158)*(1-ease(phase,.762,.821))
  const descent=ease(phase,.139,.265)*(1-ease(phase,.707,.78))
  const vessel=new Vector3()
  const distance=returning?ease(phase,.766,.829):1-ease(phase,.056,.156)
  if(distance>0)parent.lumen.sample(Math.min(7200,parent.lumen.length*.69)*distance,vessel)
  else parent.sample(returning?1-descent:descent,vessel)
  function position(point:Vector3){
    point.applyMatrix4(unit.world)
    return motion?motion.point(point):point
  }
  const sector=approach(body,position(vessel.clone()),.0086*cover,gate,unit.yaw+.16,.19)
  const cross=position(lens.center.clone().lerp(vessel,1-ease(descent,.14,.875)))
  return approach(sector,cross,lens.span*micron*cover,descent,unit.yaw-lens.yaw,-lens.pitch)
}
