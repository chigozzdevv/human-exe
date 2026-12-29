import { Vector3,type Box3,type OrthographicCamera } from 'three'
import { ease } from './journey.ts'
import { urinaryPart } from '../renal/drainage.ts'
import { localView,reproductive } from '../pelvis/fit.ts'
import { belongs, catalog, muscleLayers } from './catalog.ts'
import type { Anatomy } from './assets.ts'
import type { View } from './state.ts'

const enclosing = new Set(['skull', 'ribs_l', 'ribs_r', 'costal_cartilage', 'sternum', 'mandible', 'teeth'])
export function cranialExposure(view:View,depth:number,camera:OrthographicCamera,bounds?:Box3) {
  if(!bounds||view.focus||view.surface!=='glass'||view.system!=='all'||depth>=.8)return 0
  const span=camera.top-camera.bottom
  const ratio=bounds.getSize(new Vector3()).y/span
  const center=bounds.getCenter(new Vector3()).project(camera)
  const visible=1-ease(Math.hypot(center.x,center.y),.67,1.63)
  const close=.8*visible*ease(ratio,.19,.42)
  const entry=Math.max(close,ease(depth,.036,.296))
  return entry*(1-ease(depth,.445,.799))*ease(view.opacity,0,14)
}

export function layer(key: string, model: Anatomy, state: View) {
  const { focus, surface, system } = state
  if(model.scale==='body'&&surface==='glass'&&(focus==='spinal_cord'||focus?.startsWith('nerve_'))){
    if(key==='skin')return 'shell'
    if(key==='spinal_cord'||key==='brainstem')return 'inner'
    if(focus==='nerve_phrenic'&&key==='diaphragm')return 'inner'
    if(!model.digestive&&['nerve_vagus','nerve_gastric'].includes(focus)&&['esophagus','stomach'].includes(key))return 'inner'
    if(['nerve_cardiac','nerve_vagus'].includes(focus)&&key==='heart')return 'inner'
    if((focus==='nerve_motor'||focus==='nerve_femoral')&&key.startsWith('quadriceps'))return 'inner'
    if(focus==='nerve_sciatic'&&key.startsWith('hamstrings'))return 'inner'
    if(focus==='nerve_tibial'&&key.startsWith('calf'))return 'inner'
    if(focus==='nerve_fibular'&&key.startsWith('shin_muscles'))return 'inner'
    if(['nerve_median','nerve_radial','nerve_ulnar'].includes(focus)&&key.startsWith('forearm_muscles'))return 'inner'
    if(focus==='nerve_musculocutaneous'&&key.startsWith('upper_arm_muscles'))return 'inner'
    if(['nerve_brachial','nerve_axillary'].includes(focus)&&key.startsWith('deltoid'))return 'inner'
    return null
  }
  if(model.scale==='body' && localView(focus) && (surface==='glass'||focus==='pelvic')){
    if(reproductive.has(key))return focus==='pelvic'||focus===key?'inner':'shell'
    if(key==='urethra' && focus==='prostate')return 'shell'
    return null
  }
  if(model.scale==='body'&&surface==='glass'&&focus==='pituitary'){
    if(key==='brain')return 'shell'
    return key===focus?'inner':null
  }
  if(focus==='urinary')return urinaryPart(key)?'inner':null
  if (focus) {
    if (key !== focus) return null
    return surface === 'glass' ? 'shell' : 'inner'
  }
  if (model.scale === 'cortical') return 'inner'
  if (model.scale === 'brain') {
    if (key === 'cortex') return surface === 'glass' ? 'shell' : 'inner'
    if (surface === 'glass' && (key === 'deep' || key === 'white')) return null
    return 'inner'
  }
  if (key === 'skin') {
    if (surface === 'glass') return 'shell'
    return surface === 'surface' && system === 'all' ? 'inner' : null
  }
  if (!belongs(key, system)) return null
  if (system === 'all') {
    if (surface === 'surface') return null
    if (surface === 'glass' && enclosing.has(key)) return null
  }
  return 'inner'
}

export function showMuscles(model: Anatomy, state: View) {
  if (state.scale !== 'body' || (!state.focus && state.system !== 'muscles')) return false
  for (const key of muscleLayers) if (layer(key, model, state)) return true
  return false
}

export function sectionOrder(key: string) {
  if (key === 'white' || key === 'cortex') return 0
  if (['deep', 'brain', 'lung_l', 'lung_r', 'heart'].includes(key)) return 1
  if (catalog.get(key)?.system === 'vessels') return 3
  return 2
}
