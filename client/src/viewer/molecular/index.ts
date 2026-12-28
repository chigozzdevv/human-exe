import type { WebGLRenderer,WebGLRenderTarget } from 'three'
import type { Frame } from '#player'
import { protein } from '../../simulation/molecular/library.ts'
import type { Prepare } from '../atlas/prime.ts'
import type { Molecular,Specimen } from '../../simulation/molecular/program.ts'
import { ease } from '../atlas/journey.ts'
import { point,slide } from '../micro/slide.ts'
import { specimens } from './comparison.ts'
import { leafletField } from './boundary.ts'
import { fluid } from './field.ts'
import { fold,proteinSpace } from './fold.ts'

function specimen(step:Specimen) {
  const {id,script}=step
  const structure=protein(script.structure)
  const space=proteinSpace(structure)
  const s=slide(0x091825,true,.87)
  const {radius,pivot,reach,backbone}=space
  const front=backbone.reduce((z,p)=>Math.max(z,p.z),0)+16
  const surroundings=fluid(s,script.environment,radius+pivot.length())
  const boundary=structure.membrane&&leafletField(s,backbone,structure.membrane.offset)
  const display=fold(s,structure,space,script.omitLigand)
  const compare=specimens(s,script,front)
  const center=point(),direction=point()
  function draw(renderer:WebGLRenderer,out:WebGLRenderTarget|null,frame:Frame,step:Molecular){
    const {phase:t,levels}=step
    const detail=ease(t,.174,.354)*(1-ease(t,script.compounds?.length ? .857 : .709,.97))
    const approach=ease(t,.01,.206)*(1-ease(t,.889,1))
    const broad=radius*2.39*(4.7**(1-approach))
    const close=Math.max(12,Math.min(26,reach*1.67))
    center.copy(pivot).multiplyScalar(1-detail)
    const focus=ease(t,.293,.364)*(1-ease(t,.397,.476))*(structure.count&&!script.omitLigand ? .52 : .15)
    const aspect=renderer.domElement.clientWidth/renderer.domElement.clientHeight
    const span=compare(t,center,broad*(close/broad)**detail*(1-focus))/Math.min(1,aspect**.36)
    const yaw=.39*Math.sin(6.28*t-.82),pitch=.145*Math.cos(t*8)
    direction.setFromSphericalCoords(1,Math.PI/2-pitch-frame.pose.pitch,yaw+frame.pose.yaw)
    boundary?.(span)
    display(direction,detail)
    surroundings(frame.film,center,span,front,levels[0]??0)
    s.render(renderer,out,frame,center,span,yaw,pitch)
  }
  return {id,scene:s.scene,camera:s.camera,draw,dispose:s.dispose}
}

export function molecularView(){
  const pool=new Map<string,ReturnType<typeof specimen>>()
  function prepare(step:Specimen){
    if(!pool.has(step.id))pool.set(step.id,specimen(step))
    return pool.get(step.id)!
  }
  function stages(step?:Molecular):Prepare[]{
    for(const [id,view] of pool)if(!step?.sequence.some(s=>s.id===id)){
      view.dispose()
      pool.delete(id)
    }
    return step?.sequence.map(item=>['linear',()=>prepare(item)])??[]
  }
  function release(){stages()}
  return {prepare,stages,release}
}
