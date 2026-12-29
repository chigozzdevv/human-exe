import { Color, Euler, Matrix4 } from 'three'
import type { CellFrame } from './compartment.ts'
import type { WebGLRenderer,WebGLRenderTarget } from 'three'
import type { Frame } from '#player'
import { bindingSite,directedSites,type BindingSite } from '../../simulation/sites.ts'
import { protein,type Scene,type Protein } from '../../simulation/molecular/library.ts'
import type { Prepare } from '../atlas/prime.ts'
import type { Molecular,Specimen } from '../../simulation/molecular/program.ts'
import { ease } from '../atlas/journey.ts'
import { point,slide } from '../micro/slide.ts'
import { specimens } from './comparison.ts'
import { curvature,leafletField } from './boundary.ts'
import { sampleLens } from './solution.ts'
import { waterColumn } from './water.ts'
import { magnification,orbitBetween } from './scale.ts'
import { fluid } from './field.ts'
import { fold,proteinSpace } from './fold.ts'

interface Lens {phase:number,local?:boolean,cell?:CellFrame,host?:string,approach?:number}
interface Refocus {frame:Frame,phase:number,local:boolean,progress:number,original:boolean}

function microscope(structure:Protein,script:Pick<Scene,'compounds'|'environment'|'vicinity'|'orient'|'omitLigand'|'mode'|'comparison'|'permeation'>) {
  const space=proteinSpace(structure,script.comparison?protein(script.comparison):undefined,script.omitLigand)
  const s=slide(0x091825,true,.87)
  const {radius,pivot,backbone,site,ligand,aim}=space
  const close=space.landmarks?Math.max(9.1,ligand*2.35):ligand*2.52
  const broad=radius*2.56
  const front=backbone.reduce((z,p)=>Math.max(z,p.z),0)+16
  const surroundings=fluid(s,script,space,structure.membrane?.offset)
  const boundary=structure.membrane&&leafletField(s,backbone,structure.membrane.offset,curvature(script.vicinity))
  const display=fold(s,structure,space,script.omitLigand)
  const column=script.permeation&&waterColumn(s,structure,space,script.permeation)
  const compare=column?undefined:specimens(s,script,front)
  const center=point(),direction=point()
  const siteColor=new Color(script.environment==='plasma'?0x321320:script.environment==='erythrocyte'?0x390e18:
    script.vicinity==='brush'||script.vicinity==='lumen'||script.vicinity==='emulsion'?0x2e171c:
    script.environment==='nucleus'||script.vicinity==='secretory'?0x20182b:0x09222a)
  const medium=new Color(0x091825)
  function framing(frame:Frame,step:Lens,aspect:number){
    const focusAtoms=frame.pose.atomic
    const free=!!script.compounds?.length
    const t=focusAtoms?(free?.39:.55):step.phase
    const {span:wide,away:entering,contact}=magnification(script.environment,t,broad,aspect,step.local)
    const detail=free?ease(t,.204,.364)*(1-ease(t,.83,.938)):contact
    const focus=ease(t,.292,.375)*(1-ease(t,.49,.655))
    const near=frame.inspecting&&!focusAtoms?0:free?ease(t,.281,.362)*(1-ease(t,.412,.50)):
      ease(t,.34,.49)*(1-ease(t,.624,.749))
    const distance=close+(1-focus)*Math.min(12,close*.56)
    center.copy(pivot).lerp(site,detail).lerp(aim.center,near)
    const opening=step.local?0:ease(entering,.46,1)
    if(script.vicinity==='vesicle')center.y+=1840*opening
    if(script.vicinity==='brush')center.y-=1190*opening
    if(script.vicinity==='emulsion')center.y-=547*opening
    if(script.vicinity==='secretory'&&structure.membrane)center.y-=978*opening
    const presenting=script.compounds?.length?ease(t,.383,.554)*(1-ease(t,.81,.93)):0
    const stream=column?.move(t)??0
    const steady=(1-(script.mode==='conversion'||script.mode==='cleavage'?1:.86)*presenting)*(1-near)
    const yaw=(column?.angle??0)*stream+(.52-.38*entering)*Math.sin(6.28*t-2.17)*steady+near*aim.yaw
    const pitch=(structure.axis&&!structure.membrane ? .36+.17*Math.cos(t*8):.193*Math.cos(t*8))*steady+near*aim.pitch
    const extent=wide*(distance/wide)**detail*(aim.span/distance)**near
    if(column)center.lerp(column.center,stream)
    const window=17.6-6*ease(t,.5,.64)*(1-ease(t,.68,.821))
    const width=compare?compare(t,center,extent,frame.film,aspect):extent*(window/extent)**stream
    let span=width/Math.min(1,aspect**.36)
    if(step.approach!=null){
      const progress=ease(step.approach,.108,.978)
      const outer=magnification(script.environment,0,broad,aspect,false).span
      const travel=magnification(script.environment,progress*.218,broad,aspect,false)
      const extent=Math.max(span,Math.min(outer,travel.span)/Math.min(1,aspect**.36))
      span=extent*(span/extent)**ease(progress,.69,1)
      center.lerp(pivot,1-ease(progress,.33,1))
    }
    return {span,wide,yaw,pitch,detail,near,stream}
  }
  const saved=point()
  function draw(renderer:WebGLRenderer,out:WebGLRenderTarget|null,frame:Frame,step:Lens,contact?:Refocus){
    const aspect=renderer.domElement.clientWidth/renderer.domElement.clientHeight
    let pose
    if(contact){
      const first={phase:contact.phase,local:contact.local}
      const a=framing(contact.original?frame:contact.frame,contact.original?step:first,aspect)
      saved.copy(center)
      const b=framing(contact.original?contact.frame:frame,contact.original?first:step,aspect)
      const t=ease(contact.progress)
      const k=contact.original?1-t:t
      const mix=(x:number,y:number)=>x+(y-x)*k
      const extra=Math.max(0,center.distanceTo(saved)*.77-.5*Math.max(a.span,b.span))
      center.lerp(saved,1-k)
      pose={
        span:a.span*(b.span/a.span)**k+4*extra*k*(1-k),
        wide:a.wide*(b.wide/a.wide)**k,yaw:mix(a.yaw,b.yaw),pitch:mix(a.pitch,b.pitch),
        detail:mix(a.detail,b.detail),near:mix(a.near,b.near),stream:mix(a.stream,b.stream),
      }
      frame={...frame,pose:orbitBetween(contact.frame.pose,frame.pose,t)}
    }else pose=framing(frame,step,aspect)
    const {span,wide,yaw,pitch,detail,near,stream}=pose
    const background=s.scene.background as Color
    background.copy(medium).lerp(siteColor,ease(wide,109,1240))
    direction.setFromSphericalCoords(1,Math.PI/2-pitch-frame.pose.pitch,yaw+frame.pose.yaw)
    boundary?.(span,frame.film)
    display(direction,detail,near,stream,center)
    const cell=step.cell&&{...step.cell,transform:new Matrix4().makeRotationFromEuler(new Euler(-pitch,yaw,0,'YXZ')).multiply(step.cell.transform)}
    surroundings(frame.film,center,direction,span,aspect,cell,step.host)
    s.render(renderer,out,frame,center,span,yaw,pitch)
  }
  return {scene:s.scene,camera:s.camera,draw,dispose:s.dispose}
}

export function pocket(site:BindingSite) {
  const environment=site.environment??(site.membrane?'membrane':'cytosol')
  const structure:Protein={...site,contacts:site.polar,coordination:site.metal,membrane:site.plane,axis:site.plane?.normal}
  const vicinity=site.cortical==='excitatory'||site.cortical==='inhibitory'?'synapse':undefined
  const view=microscope(structure,{environment,vicinity,mode:'binding'})
  function draw(renderer:WebGLRenderer,out:WebGLRenderTarget|null,frame:Frame,phase:number,approach?:number){
    view.draw(renderer,out,frame,{phase:frame.inspecting?.394:phase,local:true,approach})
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
