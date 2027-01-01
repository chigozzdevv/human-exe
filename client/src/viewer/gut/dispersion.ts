import { Vector3,type OrthographicCamera } from 'three'
import type { Contents } from '../../simulation/nutrition.ts'
import type { Transport } from '../../simulation/transport.ts'
import type { RespiratoryPose } from '../heart/motion.ts'
import { parcelField } from '../flow/volume.ts'
import { suspension,scatter,seed } from '../flow/particles.ts'
import { ease } from '../atlas/journey.ts'
import { digestiveTrace,displaced,intestinalTrace,liquidColumn,lumen,sweptVolume,type Digestive,type Marker } from './trace.ts'
import { registerVillus } from './site.ts'
import { effluxCount,returnFlow,uptake } from './return.ts'
import type { VascularModel } from '../flow/routes.ts'

export function dissolved(a:Digestive,food:Contents,fill:number,clock:number,put:Marker){
  const oral=food.oral
  if(!oral||oral.transit<0)return
  const p=new Vector3()
  if(!oral.coating&&food.water&&oral.solidity<1){
    const fraction=oral.liquid?1:1-oral.solidity
    const retained=oral.granules??1-oral.gate
    const rate=fraction*retained*ease(oral.transit,0,7)
    for(let i=0;i<96&&rate>.001;i++){
      const theta=2.4*i+clock*.51
      const r=.386*Math.sqrt(scatter(i+15))
      const h=.18+.63*seed(i)+.075*Math.sin(theta)
      if(a.storage.sample(h,.5+r*Math.cos(theta),.5+r*Math.sin(theta),p))
        put(p,oral.granules?.00086+.00032*scatter(i):.0012+.0014*scatter(i),rate*(oral.granules?.93:.69),1)
    }
  }
  if(!food.chyme||!oral.moved||!oral.lumen)return
  const liquid=liquidColumn(a,fill,oral.moved,food.chyme,clock)
  displaced(a,fill,sweptVolume(oral.moved),(id,t)=>{
    const angle=2.4*id+.71*clock
    lumen(a,fill,t,angle,.6*Math.sqrt(scatter(id+35)),p,liquid)
    put(p,.00087+.00063*scatter(id),oral.lumen,2)
  })
}

export function dispersion(a:Digestive,pose:RespiratoryPose,vessels:VascularModel){
  const field=parcelField(535,.072)
  const tap=registerVillus(a,vessels)
  const bed=suspension(effluxCount+125,pose)
  bed.points.renderOrder=5
  const q=new Vector3()
  function update(camera:OrthographicCamera,height:number,ratio:number,fill:number,t:number,
    perfusion:number,s?:Transport,food?:Contents){
    const span=camera.top-camera.bottom
    field.begin()
    bed.begin(height,ratio,0,14,perfusion)
    const put:Marker=(p,d,w,region=2)=>{
      if(region===3)bed.add(p,Math.min(d,.000012),w)
      else field.add(pose.point(p,q),d,region===1?.072:.012,w,0,region)
    }
    const bulk=ease(span,.0064,.021)
    if(bulk){
      if(s?.balance){
        digestiveTrace(a,s,(p,d,w,r)=>put(p,d,w*bulk,r))
        intestinalTrace(a,s,(p,d,w,r)=>put(p,d,w*bulk,r))
      }else if(food?.oral)dissolved(a,food,fill,t,put)
    }
    if(perfusion>.001){
      const flux=s?uptake(a,s):food?.absorption
      if(flux)returnFlow(tap,t,flux,bed.add)
    }
    bed.end()
  }
  return {field,bed:bed.points,update,dispose(){field.dispose();bed.dispose()}}
}
