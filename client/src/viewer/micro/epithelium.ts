import { type WebGLRenderer,type WebGLRenderTarget } from 'three'
import { epithelialSheet,type Segment } from './sheet.ts'
import type { Frame } from '#player'
import type { Medicine } from '../../simulation/medicine/index.ts'
import { brushHeight,membrane } from './apical.ts'
import { ease } from '../atlas/journey.ts'
import { particles, scatter, seed, fraction, suspension } from '../flow/particles.ts'
import { localCamera,type Mount } from './registration.ts'
import { wallOptics,type TissueFrame } from './window.ts'
import { slide,point } from './slide.ts'

type Secretion={conjugate:number,elimination:number}
type Recovery={production:number,reabsorption:number}
const spots=28

export function transporters(m:Medicine) {
  const {at:v,strength:s}=m
  if(m.effect==='gastric')return {flow:s.secretion,availability:v.active/(v.active+v.inactive),delivery:s.arterial}
  if(m.effect==='diuresis')return {flow:s.production,delivery:s.kidneyL,availability:null}
  if(m.effect==='glucose')return {flow:s.glucoseRate,delivery:s.kidney,availability:null}
  return {flow:s['met.kidney'],delivery:s.kidney,availability:null}
}

export function epithelium(kind:Segment,field?:TissueFrame) {
  const gland=kind==='gastric',glucose=kind==='glucose',salt=kind==='diuresis'
  const s=slide(gland?0x200b19:0x191324,true,.235)
  const device=localCamera(1e-6,true,.000064)
  const {cavity,bend,blood,vein}=epithelialSheet(s,kind,field)
  const marker=particles(1,false)
  const cargo=particles(670,true,gland?[[.98,.43,.13],[.2,.76,1]]:[[.82,.58,1],[.08,.84,1]],undefined,true)
  const drug=suspension(104)
  s.scene.add(cargo.points,drug.points,marker.points)
  const p=point()
  const target=membrane(field,kind)
  const sites=Array.from({length:spots},(_,i)=>{
    const x=(i+1-spots*.5)*1.65
    const point=i===spots/2-1?target():target(x,.37+.37*scatter(i))
    if(glucose)point.center.addScaledVector(point.normal,brushHeight)
    return point
  })
  const arrivals=sites.map(({center:{x}})=>vein.path.getPoint(.5+x/vein.path.getLength()))
  function draw(renderer:WebGLRenderer,out:WebGLRenderTarget|null,frame:Frame,m:Medicine|Recovery|Secretion|{acid:number}|undefined,phase:number,clock:number,mount?:Mount){
    const recovery=!!m&&'reabsorption' in m
    const acidity=!!m&&'acid' in m
    const secretion=!!m&&'conjugate' in m
    const {delivery,flow,availability}=secretion?{flow:m.elimination,delivery:m.conjugate,availability:null}:recovery?{flow:m.production,availability:null,delivery:0}:!m||acidity?{flow:0,availability:null,delivery:0}:transporters(m)
    const h=renderer.domElement.height,d=renderer.getPixelRatio()
    marker.begin(h,d,7.5,38)
    blood(clock)
    cargo.begin(h,d,3.4,19)
    drug.begin(h,d,0,19)
    const travel=clock*.52
    if(m)for(const [i,{center:site,normal}] of sites.entries()){
      const active=availability==null||seed(i+1)<availability
      const t=fraction(travel+seed(i+39))
      const x=site.x,y=site.y,z=site.z
      if(gland) {
        if(acidity)continue
        if(active){
          const u=ease(t,.16,.81)
          p.set(x+.19*Math.sin(i+t*7),y-1.42+u*4.21,z+.28)
          cargo.add(p,.76,2.25*Math.sin(t*Math.PI)*Math.sqrt(flow))
          p.set(x-.22,y+2.78-u*4.29,z+.24)
          cargo.add(p,.72,1.39*Math.sin(t*Math.PI),1)
        } else drug.add(site,.27,.87)
        const crossing=ease(t,.051,.919)
        p.lerpVectors(arrivals[i],site,crossing)
        p.x+=.83*Math.sin(i+t*6.28)*Math.sin(t*Math.PI)
        p.y+=.68*Math.sin(ease(t,.696,1)*Math.PI)
        drug.add(p,.44,1.62*Math.sqrt(delivery)*Math.sin(t*Math.PI))
      } else {
        const alpha=Math.sin(t*Math.PI)*.86
        if(secretion){
          const carry=ease(t,.034,.69)
          p.lerpVectors(arrivals[i],site,carry)
          p.x+=.33*Math.sin(i+carry*6.28)*Math.sin(carry*Math.PI)
          p.addScaledVector(normal,3.78*ease(t,.69,.99))
          drug.add(p,.72,1.34*alpha*Math.sqrt(delivery),1)
        }else if(recovery){
          const inside=ease(t,.04,.92)
          p.set(x+.38*Math.cos(i+t*4),y+3.4-inside*23.9,z+.6-inside*2.3)
          cargo.add(p,.79,alpha*Math.sqrt(m.reabsorption),1)
        } else if(glucose||salt) {
          const inside=ease(t,.1,.84)
          const inhibited=delivery>0&&i===spots/2-1
          const u=inhibited?2.67*Math.sin(inside*Math.PI):inside*5.23
          p.copy(site).addScaledVector(normal,3.62-u)
          if(inhibited)p.x+=2.56*ease(t,.43,.88)*(field?.direction??1)
          cargo.add(p,.62,alpha*.83,1)
          p.x+=.38;p.z+=.24
          cargo.add(p,.57,alpha*.69)
          if(salt){
            p.y-=.44
            cargo.add(p,.56,alpha*.74)
            p.x-=.72
            cargo.add(p,.56,alpha*.74)
          }
          if(inhibited&&!mount?.carrier)drug.add(site,.52,.78)
        }
      }
    }
    const forward=field?.direction??1
    const flux=!m?0:acidity?m.acid:recovery||secretion?flow:gland?m.strength.acid:salt?m.strength.tubuleL:flow
    const progress=m&&!recovery&&!acidity&&!secretion&&salt?m.at.urineTotal*.064:travel*.24
    if(m)for(let i=0;i<486;i++){
      const t=fraction(seed(i)+progress)
      const a=-Math.PI*scatter(i+32)
      const r=(cavity-1.62)*Math.sqrt(scatter(i+180))
      bend(p.set((t-.5)*147*forward,-r*Math.cos(a),r*Math.sin(a)))
      const value=!recovery&&!acidity&&!secretion&&salt&&i%3===0?m.strength.sodium:flux
      cargo.add(p,.33+.21*scatter(i),(.18+.61*scatter(i+327))*(value??0)**.5,Number(!secretion&&!gland&&i%3!==0))
    }
    for(let i=0;i<41;i++) {
      vein.path.getPointAt(fraction(seed(i)+clock*.21),p)
      drug.add(p,.57,delivery*.66,Number(secretion))
    }
    cargo.end()
    drug.end()
    if(mount?.carrier){
      const q=mount.carrier
      p.copy(q.marker).applyMatrix4(q.world).applyMatrix4(mount.wall!.site.local)
      marker.add(p,.048*(mount.camera.top-mount.camera.bottom)*1e6,q.strength)
    }
    marker.end()
    if(mount?.wall){
      const {camera,distance,span}=device.align(mount.camera,mount.wall.site,mount.motion)
      return s.mounted(renderer,out,camera,distance-.38*span,span)
    }
    const lens=wallOptics(phase,gland)
    s.render(renderer,out,frame,lens.center,lens.span,lens.yaw,lens.pitch)
  }
  return {scene:s.scene,camera:s.camera,kind,field,draw,dispose(){s.dispose();cargo.dispose();drug.dispose();marker.dispose()}}
}
