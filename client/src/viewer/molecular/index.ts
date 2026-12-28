import type { WebGLRenderer,WebGLRenderTarget } from 'three'
import type { Frame } from '#player'
import { bindingSite,directedSites,type BindingSite } from '../../simulation/sites.ts'
import { protein,type Scene,type Protein } from '../../simulation/molecular/library.ts'
import type { Prepare } from '../atlas/prime.ts'
import type { Molecular,Specimen } from '../../simulation/molecular/program.ts'
import { ease } from '../atlas/journey.ts'
import { point,slide } from '../micro/slide.ts'
import { specimens } from './comparison.ts'
import { leafletField } from './boundary.ts'
import { sampleLens } from './solution.ts'
import { waterColumn } from './water.ts'
import { fluid } from './field.ts'
import { fold,proteinSpace } from './fold.ts'

function microscope(structure:Protein,script:Pick<Scene,'compounds'|'environment'|'orient'|'omitLigand'|'mode'|'comparison'|'permeation'>) {
  const space=proteinSpace(structure,script.comparison?protein(script.comparison):undefined,script.omitLigand)
  const s=slide(0x091825,true,.87)
  const {radius,pivot,backbone,site,ligand,aim}=space
  const close=space.landmarks?Math.max(9.1,ligand*2.35):ligand*2.52
  const broad=radius*2.56
  const landscape=script.environment==='mitochondrion'?4420:
    script.environment==='reticulum'||script.environment==='microsome'?1190:undefined
  const front=backbone.reduce((z,p)=>Math.max(z,p.z),0)+16
  const surroundings=fluid(s,script.environment,space,structure.membrane?.offset)
  const boundary=structure.membrane&&leafletField(s,backbone,structure.membrane.offset)
  const display=fold(s,structure,space,script.omitLigand)
  const column=script.permeation&&waterColumn(s,structure,space,script.permeation)
  const compare=column?undefined:specimens(s,script,front)
  const center=point(),direction=point()
  function draw(renderer:WebGLRenderer,out:WebGLRenderTarget|null,frame:Frame,step:Pick<Molecular,'phase'>){
    const focusAtoms=frame.pose.atomic
    const free=!!script.compounds?.length
    const t=focusAtoms?(free?.39:.55):step.phase
    const detail=ease(t,landscape?.216:.163,.354)*(1-ease(t,script.compounds?.length ? .851:.749,.943))
    const approach=ease(t,.03,.169)*(1-ease(t,.899,1))
    const focus=ease(t,.292,.375)*(1-ease(t,.49,.655))
    const near=frame.inspecting&&!focusAtoms?0:free?ease(t,.281,.362)*(1-ease(t,.412,.50)):
      ease(t,.34,.49)*(1-ease(t,.624,.749))
    const distance=close+(1-focus)*Math.min(12,close*.56)
    center.copy(pivot).lerp(site,detail).lerp(aim.center,near)
    const aspect=renderer.domElement.clientWidth/renderer.domElement.clientHeight
    const cover=script.environment==='mitochondrion'?Math.max(1,1.57/Math.max(aspect,1/aspect)):1
    const entering=landscape?1-ease(t,.089,.237):0
    const wide=landscape?broad*(landscape*cover/broad)**entering:broad*(1.46**(1-approach))
    const presenting=script.compounds?.length?ease(t,.383,.554)*(1-ease(t,.81,.93)):0
    const stream=column?.move(t)??0
    const steady=(1-(script.mode==='conversion'||script.mode==='cleavage'?1:.86)*presenting)*(1-near)
    const yaw=(column?.angle??0)*stream+(.52-.38*entering)*Math.sin(6.28*t-2.17)*steady+near*aim.yaw
    const pitch=(structure.axis&&!structure.membrane ? .36+.17*Math.cos(t*8):.193*Math.cos(t*8))*steady+near*aim.pitch
    const extent=wide*(distance/wide)**detail*(aim.span/distance)**near
    if(column)center.lerp(column.center,stream)
    const window=17.6-6*ease(t,.5,.64)*(1-ease(t,.68,.821))
    const width=compare?compare(t,center,extent,frame.film,aspect):extent*(window/extent)**stream
    const span=width/Math.min(1,aspect**.36)
    direction.setFromSphericalCoords(1,Math.PI/2-pitch-frame.pose.pitch,yaw+frame.pose.yaw)
    boundary?.(span)
    display(direction,detail,near,stream,center)
    surroundings(frame.film,center,direction,span,aspect)
    s.render(renderer,out,frame,center,span,yaw,pitch)
  }
  return {scene:s.scene,camera:s.camera,draw,dispose:s.dispose}
}

export function pocket(site:BindingSite) {
  const environment=site.environment??(site.membrane?'membrane':'cytosol')
  const structure:Protein={...site,contacts:site.polar,coordination:site.metal,membrane:site.plane,axis:site.plane?.normal}
  const view=microscope(structure,{environment,mode:'binding'})
  function draw(renderer:WebGLRenderer,out:WebGLRenderTarget|null,frame:Frame,phase:number){
    view.draw(renderer,out,frame,{phase:frame.inspecting?.394:phase})
  }
  return {...view,site,draw}
}

function specimen({id,script}:Specimen){
  return {id,...microscope(protein(script.structure),script)}
}

export function molecularView(){
  const solution=sampleLens()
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
  let embedded:ReturnType<typeof pocket>|undefined
  function detail(frame:Frame,site?:BindingSite){
    if(!frame.pose.atomic||!frame.inspecting)return
    const model=frame.view==='binding'?site:Object.hasOwn(directedSites,frame.view)?
      bindingSite(directedSites[frame.view as keyof typeof directedSites]):undefined
    if(!model||model.environment)return
    if(embedded?.site!==model){embedded?.dispose();embedded=pocket(model)}
    return embedded
  }
  function release(){stages();embedded?.dispose();embedded=undefined;solution.release()}
  return {prepare,stages,detail,release,solution}
}
