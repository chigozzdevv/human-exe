import { Vector3 } from 'three'
import type { Body } from '#player'
import type { Axis } from '../../simulation/rhythm.ts'
import type { Site, Visit } from '../../simulation/itinerary.ts'
import type { Anatomy } from '../atlas/assets.ts'
import { approach, ease, type Framing } from '../atlas/journey.ts'
import { plasmaPort } from '../medicine/circuit.ts'
import { resolveBed } from './exchange.ts'

const anchors=new Map<Body,ReturnType<typeof reference>>()

function reference(body:Body) {
  const bed=resolveBed(body,'lGonad')
  const link=bed.links.reduce((best,arm)=>arm.radius<best.radius?arm:best)
  return {bed,link,point:link.path.getPointAt(.5)}
}

export function anchor(body:Body) {
  if(!anchors.has(body))anchors.set(body,reference(body))
  return anchors.get(body)!
}

export function windowAt(axis:Axis,visit:Visit) {
  function focus(site:Site) {
    if(site==='pituitary')return site
    if(!axis.matched)return null
    if(['ovary','testis','steroid','uterus','prostate','binding'].includes(site))return 'pelvic'
    return null
  }
  const {from,site,phase,locked}=visit
  const a=focus(from),b=focus(site)
  if(locked||a===b)return {key:b,weight:1}
  if(a && phase<.23)return {key:a,weight:1-ease(phase,0,.23)}
  if(!b)return {key:null,weight:0}
  return {key:b,weight:ease(phase,.29,.55)}
}

export function frameAxis(a:Anatomy,base:Framing,m:Visit,axis:Axis,aspect:number) {
  const body=a.vessels!.body
  const factor=1/Math.min(1,aspect**.8)
  const organ=(key:string)=>a.bounds.get(key)!.getCenter(new Vector3())
  function vein(from:string,t:number){
    const segment=a.vessels!.branches.find(b=>b.from===from)!
    const p=new Vector3()
    segment.sample(t,p)
    return p
  }
  function shot(site:Site,t=1):Framing {
    const at=(p:Vector3,span:number,yaw=.22,pitch=.11)=>approach(base,p,factor*span,1,yaw,pitch)
    switch(site){
      case 'pituitary':return at(organ('pituitary'),.057,-.84+.38*t,-.28)
      case 'ovary':return at(organ('ovary_l'),.052,.94-.76*t,.17)
      case 'testis':return at(organ('testis_l'),.081,.72-.67*t,-.16)
      case 'steroid':return at(anchor(body).point,.012,-.38)
      case 'vein':return axis.matched?at(vein('lGonadVein',ease(t,.28,.93)),.11,-.39):
        at(vein('ivc',.22+.48*ease(t,.32,.97)),.24,-.27)
      case 'heart':return at(organ('heart'),.16,-.32)
      case 'plasma':return at(plasmaPort(site,axis).location(a.vessels!),axis.matched?.056:.083,axis.matched?-.46:-.27)
      case 'uterus':return at(organ(site),.078,.63-.66*t,.14)
      case 'prostate':return at(organ(site),.071,-.52+.58*t,.09)
      case 'binding':return axis.matched?at(organ(axis.kind==='cycle'?'uterus':'prostate'),.029,-.16):at(vein('ivc',.67),.035,-.21)
      case 'body':return base
      default:throw RangeError('Invalid endocrine landmark '+site)
    }
  }
  const {site,phase}=m
  const b=shot(site,phase)
  if(m.locked)return b
  const start=shot(m.from)
  const far=site==='body'||m.from==='body'||site==='ovary'||site==='testis'||m.from==='pituitary'
  const t=ease(phase,0,far?.72:site==='steroid'?.31:site==='plasma'?.29:.5)
  const arc=16*t*t*(1-t)*(1-t)*Math.max(0,start.center.distanceTo(b.center)*factor-.3*(b.span+start.span))
  const pose=approach(start,b.center,b.span,t,b.yaw,b.pitch)
  const position=b.span<start.span*.17?1-(1-t)**3:start.span<b.span*.17?t**3:t
  pose.center.lerpVectors(start.center,b.center,position)
  pose.span+=arc
  pose.shift=start.shift+(b.shift-start.shift)*t
  return pose
}
