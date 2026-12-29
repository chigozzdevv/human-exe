import { FrontSide,type WebGLRenderer,type WebGLRenderTarget } from 'three'
import type { Visit } from '../../simulation/itinerary.ts'
import type { Framing } from '../atlas/journey.ts'
import type { VascularModel } from '../flow/routes.ts'
import type { Digestive } from '../gut/trace.ts'
import type { RespiratoryPose } from '../heart/motion.ts'
import { localCamera,type Mount } from '../micro/registration.ts'
import { slide } from '../micro/slide.ts'
import { molecular } from './apical.ts'
import { current } from './current.ts'
import { passage } from './passage.ts'
import { fundus } from './fundus.ts'
import { supply } from './join.ts'
import { corpus,lining,micron } from './site.ts'
import { vessels } from './vessels.ts'
import { visit } from './visit.ts'

export function gastric(tract:Digestive,net:VascularModel){
  const unit=corpus(tract)
  const bed=vessels()
  const field=lining(unit,bed)
  const focus=molecular(field.site)
  const link=supply(unit,bed,net)
  const {tracks,follow,illuminate}=passage(net,link,unit.world)
  const s=slide(0x280e19,true,.61)
  const lens=localCamera(micron,true)
  const change={value:link.fixed}
  function tissue(tint:number,alpha:number,mobile=false){
    const m=s.membrane(tint,.36,alpha,mobile?.51:.026,{
      common:lens.attachment.common+'uniform mat4 fixedBody;',
      vertex:`
        float w=${mobile?'smoothstep(1100.,6350.,-p.y)':'1.'};
        p=mix(p,fixedBody*p,w);
        n=mix(n,mat3(fixedBody)*n,w);
        ${lens.attachment.vertex}
      `,
      opacity:`opacity*(.62+.85*rim)*(1.-smoothstep(.37,1.26,abs(dz-near-.38*range)/range))`,
    })
    m.side=FrontSide
    Object.assign(m.uniforms,lens.attachment.uniforms,{fixedBody:change})
    return m
  }
  s.put(link.vessel,tissue(0xc64350,.438,true)).frustumCulled=false
  const trunk=link.branches.map(({wall},i)=>{
    const mesh=s.put(wall,tissue(i?0x753d68:0xb7343f,.84))
    mesh.frustumCulled=false
    return mesh
  })
  const surround=fundus(s)
  const flow=current(s,bed,link)
  function guided(base:Framing,action:Visit,aspect:number,motion:RespiratoryPose,water:number,pump:boolean){
    const {phase:t,from,next}=action
    const near=pump?follow(base,t>.665,t>.665?0:1,aspect,motion):base
    return visit(unit,bed,field,link,near,t,aspect,motion,water,{
      surface:!pump&&from==='stomach',hold:next==='binding',microscope:pump?focus:undefined,
    })
  }
  function draw(renderer:WebGLRenderer,out:WebGLRenderTarget|null,clock:number,level:number,mount:Mount){
    const {span,bend,distance,camera}=lens.align(mount.camera,unit,mount.motion)
    for(const mesh of trunk)mesh.visible=span>1500
    surround(span,camera,distance)
    flow.draw(renderer,clock,span,level,bend)
    s.mounted(renderer,out,camera,distance-.38*span,span)
  }
  return {scene:s.scene,camera:s.camera,site:field.site,net,tract,guided,draw,tracks,follow,illuminate,dispose(){flow.dispose();s.dispose()}}
}
