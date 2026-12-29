import type { OrthographicCamera, Vector3, WebGLRenderer, WebGLRenderTarget } from 'three'
import { parcelField } from './volume.ts'
import { packetLimit } from '../arbor/bed.ts'
import { airPoint, expansion } from '../chest/motion.ts'
import { cardiacOrigin, chestPoint } from '../heart/motion.ts'
import { posePoint, type Posture } from '../muscle/joints.ts'
import type { Vitals } from '../../simulation/vitals.ts'
import type { VascularModel } from './routes.ts'
import {
  detailPackets,detailPasses,distribution,markers,passageLimit,passageMarkers,perfusedBeds,proximity,tributaries,type Concentrations,
} from './markers.ts'

const capacity=detailPasses*Math.max(distribution.female.length,distribution.male.length)+detailPackets+passageLimit+packetLimit

export function lumenField(){
  const field=parcelField(capacity)
  function update(renderer:WebGLRenderer,camera:OrthographicCamera,out:WebGLRenderTarget|null,network:VascularModel,
    vital:Vitals,source:Concentrations|undefined,move:(p:Vector3)=>Vector3,stance?:Posture,light?:Float32Array){
    field.begin()
    if(!source)return
    const focus=proximity(camera)
    const h=out?.height??renderer.domElement.height
    const pixels=h/(camera.top-camera.bottom)
    const core=cardiacOrigin(network),inflation=expansion(vital)
    const project:Parameters<typeof markers>[3]=(p,r,alpha,product,index,_t,_id,channel=index)=>{
      if(r*pixels<.19)return
      const unit=network.acini.get(index)
      if(unit)airPoint(p,unit.tap.site,core,vital.lung.breath,inflation,p)
      else chestPoint(p,core,vital.lung.breath,p)
      move(p)
      if(stance)posePoint(p,stance,'supply',p)
      const opacity=alpha*focus.strength(p)
      if(opacity<.002)return
      const guided=Math.max(0,Math.min(1,((light?.[index]??0)-1)*1.7))
      const diameter=r*(.175+.754/(1+(r*pixels/5.9)**2))*(1+.29*guided)
      field.add(p,diameter,r,opacity,product,channel)
    }
    markers(network,source,vital,project,focus.detail)
    if(light||focus.close)tributaries(network,source,vital,light,project,focus.close)
    perfusedBeds(network,source,vital,focus.close,project)
    if(light)passageMarkers(network,source,vital,light,project)
    field.resolve(renderer,camera,out)
  }
  return {uniforms:field.uniforms,update,dispose:field.dispose}
}
