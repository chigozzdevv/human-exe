import type { OrthographicCamera, WebGLRenderer, WebGLRenderTarget } from 'three'
import type { Transport } from '../../simulation/transport.ts'
import type { Anatomy } from '../atlas/assets.ts'
import { corticalFlow, signals } from './exchange.ts'
import { suspension } from './particles.ts'

export function landmarks(a:Anatomy) {
  if(!a.digestive) throw Error('Digestive interior unavailable')
  return a.digestive
}

export function tracerField(renderer:WebGLRenderer) {
  const dust=suspension(520)
  function draw(a:Anatomy,camera:OrthographicCamera,out:WebGLRenderTarget|null,s:Transport,opacity=1) {
    if (!a.capillary||opacity===0) return
    dust.begin(renderer.domElement.height,renderer.getPixelRatio(),0,30,opacity)
    corticalFlow(a.capillary,s.motion,signals(s),dust.add)
    dust.end()
    if (!dust.points.visible) return
    const prior=renderer.autoClear
    renderer.autoClear=false
    renderer.setRenderTarget(out)
    try { renderer.render(dust.points,camera) } finally { renderer.setRenderTarget(null); renderer.autoClear=prior }
  }
  return {draw,dispose:dust.dispose}
}
