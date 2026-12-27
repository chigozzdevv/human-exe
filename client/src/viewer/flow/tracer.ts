import { Vector3, type OrthographicCamera, type WebGLRenderer, type WebGLRenderTarget } from 'three'
import { type Transport } from '../../simulation/transport.ts'
import type { Anatomy } from '../atlas/assets.ts'
import { corticalFlow, signals } from './exchange.ts'
import { ease } from '../atlas/journey.ts'
import { registerVillus } from '../gut/site.ts'
import { effluxCount,returnFlow,uptake } from '../gut/return.ts'
import { digestiveTrace,intestinalTrace } from '../gut/trace.ts'
import type { RespiratoryPose } from '../heart/motion.ts'
import { particles } from './particles.ts'

export function landmarks(a:Anatomy) {
  if(!a.digestive) throw Error('Digestive interior unavailable')
  return a.digestive
}

export function tracerField(renderer:WebGLRenderer,motion?:RespiratoryPose) {
  const dust=particles(520+effluxCount,false)
  function draw(a:Anatomy,camera:OrthographicCamera,out:WebGLRenderTarget|null,s:Transport,opacity=1,perfusion=0) {
    if (opacity===0) return
    dust.begin(renderer.domElement.height,renderer.getPixelRatio(),a.scale==='body'?2:10,a.scale==='body'?9:30,opacity)
    if (a.digestive) {
      const span=camera.top-camera.bottom
      const position=new Vector3(),screen=new Vector3()
      const emit:typeof dust.add=(p,d,w)=>{
        const q=motion?motion.point(p,position):p
        if(span<.32){
          const depth=Math.abs(screen.copy(q).project(camera).z)*(camera.far-camera.near)/2
          const focal=ease(span,.009,.037)
          w*=1-ease(depth,.24*span+.003*focal,.86*span+.036*focal)*(1-ease(span,.165,.32))
        }
        dust.add(q,d,w)
      }
      const bulk=ease(span,.0064,.021)
      if(bulk){
        digestiveTrace(a.digestive,s,(p,d,w)=>emit(p,d,w*bulk))
        const bowel=bulk*(1-ease(span,.14,.32))
        if(bowel)intestinalTrace(a.digestive,s,(p,d,w)=>emit(p,d,w*bowel))
      }
      if(perfusion && a.vessels && s.balance){
        const tap=registerVillus(a.digestive,a.vessels)
        returnFlow(tap,s.motion,perfusion*uptake(a.digestive,s),emit)
      }
    }else if (a.capillary) corticalFlow(a.capillary,s.motion,signals(s),dust.add)
    dust.end()
    if (!dust.points.visible) return
    const prior=renderer.autoClear
    renderer.autoClear=false
    renderer.setRenderTarget(out)
    try { renderer.render(dust.points,camera) } finally { renderer.setRenderTarget(null); renderer.autoClear=prior }
  }
  return {draw,dispose:dust.dispose}
}
