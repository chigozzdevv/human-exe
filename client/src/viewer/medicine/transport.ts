import { Vector3, type OrthographicCamera, type WebGLRenderer, type WebGLRenderTarget } from 'three'
import { ease } from '../atlas/journey.ts'
import { locate } from '../gut/tablet.ts'
import { gastric } from '../gut/pour.ts'
import { posePoint,type Posture } from '../muscle/joints.ts'
import { detailPackets, detailPasses, markers, passageLimit, passageMarkers, proximity, tributaries } from '../flow/markers.ts'
import type { Medicine } from '../../simulation/medicine/index.ts'
import type { Vitals } from '../../simulation/vitals.ts'
import type { Anatomy } from '../atlas/assets.ts'
import { distribution } from '../flow/streams.ts'
import { particles, seed, scatter, fraction } from '../flow/particles.ts'
import type { cardiacScene } from '../heart/index.ts'
import { airPoint, expansion } from '../chest/motion.ts'
import { cardiacOrigin, chestPoint } from '../heart/motion.ts'
import { registerVillus } from '../gut/site.ts'
import { effluxCount,returnFlow } from '../gut/return.ts'
import type { Contents } from '../../simulation/nutrition.ts'
import { lumen, type Digestive } from '../gut/trace.ts'

type Marker=(p:Vector3,d:number,k:number,violet?:number)=>void

type Enteric=Pick<Medicine,'strength'|'stamp'>
export function enteric(a:Digestive,tap:ReturnType<typeof registerVillus>,v:Enteric,clock:number,put:Marker,meal:Contents) {
  const s=v.strength,input=meal.oral
  if(!input||input.transit<0)return
  const p=new Vector3(),origin=new Vector3()
  const pool=gastric(a,{freshMl:input.fresh,gastricMl:meal.water??0},input)
  const lead=(a.villus.station-36)/240
  const reach=Math.min(a.capacity.distance(input.moved,pool.distention),lead)
  const angle=Math.log1p(v.stamp/100)
  const residue=input.solidity*(1-input.gate)
  const rate=4*(1-input.solidity)*residue*ease(input.transit,1,60)
  const fill=s.pellets==null&&rate>.0001?pool:null
  if(fill)locate(a,input,fill,origin,p,new Vector3())
  for(let i=0;i<96;i++) {
    const theta=2.4*i+clock*.71
    if(fill){
      const u=fraction(seed(i)+angle*.47)
      fill.route.getPoint(.53+.47*u,p)
      p.lerp(origin,1-ease(u,0,.46))
      const r=.002*Math.sin(Math.PI*u)*Math.sqrt(scatter(i+15))
      p.x+=r*Math.cos(theta)
      p.y+=r*Math.sin(theta)
      put(p,.0012+.0004*scatter(i),Math.sqrt(rate)*.83)
    }
    const u=fraction(seed(i)+angle*.51)
    lumen(a,pool.distention,reach*u,theta,.54*Math.sqrt(scatter(i+35)),p)
    put(p,.00087,s.lumen*.94)
  }
  returnFlow(tap,clock,s.absorption,put)
}

export function vascularFlow() {
  let tap:ReturnType<typeof registerVillus>|undefined,tract:Digestive|undefined
  const count=Math.max(...Object.values(distribution).map(list=>list.length))
  const dots=particles(detailPasses*count+3*96+effluxCount+detailPackets+passageLimit,false)
  function draw(renderer:WebGLRenderer,camera:OrthographicCamera,target:WebGLRenderTarget|null,
    a:Anatomy,source:Pick<Medicine,'levels'|'products'>,vital:Vitals,digestive:number,m?:Medicine,opacity=1,contents?:Contents,stance?:Posture,pump?:ReturnType<typeof cardiacScene>,illumination?:Float32Array) {
    if(!a.vessels) return
    const core=cardiacOrigin(a.vessels)
    const focus=proximity(camera)
    dots.begin(renderer.domElement.height,renderer.getPixelRatio(),3.6+2*focus.close,10+8*focus.close,opacity)
    const clock=vital.seconds
    const project:Parameters<typeof markers>[3]=(p,r,alpha,product,index,t,id)=>{
      const chamber=pump?.project(index,t,id,vital.seconds,p)
      const unit=a.vessels!.acini.get(index)
      if(unit)airPoint(p,unit.tap.site,core,vital.lung.breath,expansion(vital),p)
      else if(chamber==null)chestPoint(p,core,vital.lung.breath,p)
      else r=Math.max(.0017,chamber*.72)
      if(stance)posePoint(p,stance,'supply',p)
      const light=focus.strength(p)*(illumination?.[index]??1)
      if(a.vessels!.beds.has(index))r=Math.max(.00096,r*1.5)
      dots.add(p,Math.min(.003,r)*(.85-.24*focus.close),.82*alpha*light,product)
    }
    markers(a.vessels,source,vital,project,focus.detail)
    if(illumination){
      tributaries(a.vessels,source,vital,illumination,project)
      passageMarkers(a.vessels,source,vital,illumination,project)
    }
    const input=contents?.oral
    const sourceGut=m?.route==='oral'?m:input&&contents.absorption!=null?{
      stamp:input.seconds,strength:{
        lumen:input.lumen,absorption:contents.absorption,
      }
    }:undefined
    if(sourceGut&&contents&&a.digestive&&digestive>.003){
      if(!tap||tract!==a.digestive) {
        tract=a.digestive
        tap=registerVillus(tract,a.vessels)
      }
      const posed=new Vector3()
      enteric(a.digestive,tap,sourceGut,clock,(p,d,w)=>dots.add(chestPoint(p,core,vital.lung.breath,posed),d,w*digestive),contents)
    }
    dots.end()
    if(!dots.points.visible)return
    const clear=renderer.autoClear
    renderer.autoClear=false
    renderer.setRenderTarget(target)
    try{renderer.render(dots.points,camera)}finally{renderer.setRenderTarget(null);renderer.autoClear=clear}
  }
  return {draw,dispose:dots.dispose}
}
