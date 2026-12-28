import type { BindingSite } from '../../simulation/sites.ts'
import { carrierView,type CarrierMount } from './carrier.ts'
import type { Visit } from '../../simulation/itinerary.ts'
import { approach,ease,type Framing } from '../atlas/journey.ts'
import type { RespiratoryPose } from '../heart/motion.ts'
import { lookInside,type WallMount } from '../micro/window.ts'
import type { Renal } from './fit.ts'
import { objective } from './lens.ts'
import { proximal } from './paths.ts'
import { unit } from './site.ts'

type Shot=Visit&{effect:string}
type Field={pose:Framing,filter?:number,wall?:WallMount,carrier?:CarrierMount}
type Kidney=Renal['sides'][number]

export function renalVisit(base:Framing,k:Kidney,shot:Shot,aspect:number,motion:RespiratoryPose,binding?:BindingSite,advance=1):Field|undefined{
  const {site,from,next,phase:t,locked,effect}=shot
  const sugar=binding?.membrane?.source==='P31639'?binding:undefined
  const salt=effect==='diuresis'
  if(locked){
    if(!(site==='binding'&&sugar||site==='carrier'&&salt))return
    const wall=salt?k.wall.ascending:k.wall.proximal
    const origin=advance<1?lookInside(base,wall,.586,1,aspect,motion).pose:base
    const {pose,region}=carrierView(origin,wall,aspect,motion,ease(advance,.19,.825),ease(advance,.755,.989),.577,sugar)
    return {pose,carrier:region,wall:{site:wall,phase:.586,weight:1}}
  }
  const cover=1/Math.min(1,aspect**.68)
  function filter(phase:number) {
    const lens=objective(phase,aspect)
    return {center:motion.point(lens.center.applyMatrix4(k.world)),span:lens.span*unit,
      yaw:k.yaw+lens.yaw,pitch:lens.pitch,shift:0}
  }
  if(site==='glomerulus'){
    const p=k.inlet.getPointAt(ease(t,.066,.279))
    p.lerp(k.tuft,ease(t,.258,.312))
    const kidney=approach(base,motion.point(p),.0043*cover,ease(t,0,.283),k.yaw-.31,.086)
    const close=filter(ease(t,.377,.987))
    if(t>=.404)return {pose:close,filter:1}
    const eye=approach(kidney,close.center,close.span,ease(t,.238,.404),close.yaw,close.pitch)
    return {pose:eye,filter:ease(t,.303,.392)}
  }
  if(site==='ureter'&&from==='tubule'){
    const left=motion.point(k.papilla)
    const start={center:left,span:.049*cover,yaw:3.08,pitch:.1,shift:0}
    const p=t<.213?k.pelvis.getPointAt(ease(t,0,.213)):k.canal.getPointAt(ease(t,.213,1))
    const view=approach(start,motion.point(p),.169/Math.min(1,aspect**.84),ease(t,0,.25),3.06,.1)
    view.center=motion.point(p)
    return {pose:view}
  }
  const direct=site==='kidney'&&next==='binding'&&!!sugar
  if(direct&&t<.447)return
  const pocket=site==='binding'&&(from==='tubule'&&effect==='glucose'||!!sugar&&from==='kidney')
  if(site!=='tubule'&&!pocket&&!direct)return
  const wall=effect==='diuresis'?k.wall.ascending:k.wall.proximal
  const hold=next==='binding'&&(effect==='glucose'||!!sugar)
  const via=from==='glomerulus'
  const a=via?.149:direct?.447:0
  const travel=via?.343:direct?.657:.278
  const phase=pocket?.586:(hold?.586:1)*ease(t,travel+.059,hold?1:.846)
  const returning=hold||pocket?0:ease(t,.855,1)
  const target=k.tubule.getPointAt(wall.distance*ease(t,a,travel)+(1-wall.distance)*returning)
  const arrive=ease(t,a,travel)
  const center=motion.point(target)
  const exit=next==='ureter'
  const neutral=exit?{...base,span:.049*cover,center,yaw:3.08,pitch:.1}:base
  const turn=pocket?1-ease(t,sugar?.812:.347,sugar?1:.684):ease(t,a,travel)*(exit?1:1-ease(t,.86,1))
  const span=.0068*cover
  const tube=approach(neutral,pocket?motion.point(wall.center):center,span,turn,k.yaw,.071)
  if(via&&t<=a){
    const eye=filter(1)
    const tip=proximal.getPointAt(.514+.486*ease(t,0,a*.67)).applyMatrix4(k.world)
    const back=approach(eye,motion.point(tip),.00091*cover,ease(t,0,a*.69),k.yaw+.12,.155)
    const wide=approach(back,center,.0046*cover,ease(t,a*.55,a),k.yaw,.071)
    return {pose:wide,filter:1-ease(t,a*.49,a*.811)}
  }
  if(via){
    tube.center=center
    tube.span=(.0046+.0022*arrive)*cover
    tube.yaw=k.yaw
    tube.pitch=.071
  }
  if(exit&&returning){
    tube.span=span+(.049*cover-span)*returning
    tube.yaw+=returning*Math.atan2(Math.sin(3.08-tube.yaw),Math.cos(3.08-tube.yaw))
    tube.pitch+=returning*(.1-tube.pitch)
  }
  const zoom=pocket?1-ease(t,sugar?.79:.294,sugar?.96:.673):
    ease(t,travel-.057,travel+(salt?.087:direct?.095:.15))*(hold?1:1-ease(t,salt?.829:.765,salt?.937:.911))
  const visit=lookInside(tube,wall,phase,zoom,aspect,motion)
  if(!salt&&!sugar)return visit
  const amount=salt?ease(t,.444,.576)*(1-ease(t,.681,.826)):
    pocket?1-ease(t,.572,.791):ease(t,direct?.766:.607,1)
  if(!amount)return visit
  const focus=salt?ease(t,.49,.615)*(1-ease(t,.67,.79)):
    pocket?ease(t,.016,.284)*(1-ease(t,.481,.614)):0
  const angle=salt?ease(t,.444,.826):pocket?ease(t,0,.763):0
  const {pose,region}=carrierView(visit.pose,wall,aspect,motion,amount,focus,angle,sugar)
  return {...visit,pose,carrier:region}
}
