import {
  type BufferGeometry, CatmullRomCurve3, Group, Matrix4, Mesh, Raycaster,
  Vector3, type OrthographicCamera, type WebGLRenderer, type WebGLRenderTarget,
} from 'three'
import type { Vitals } from '../../simulation/vitals.ts'
import { field,type scan } from './scan.ts'
import { distribution,markers,capillaryMarkers,type Concentrations } from './markers.ts'
import { pial,territory } from './pial.ts'
import { parcelField } from './volume.ts'
import type { Anatomy } from '../atlas/assets.ts'
import { ease } from '../atlas/journey.ts'
import { bedFrame, plexus, type Sample } from './plexus.ts'
import { attenuation } from './particles.ts'
import { perfuse } from './streams.ts'
import { perforator,vesselMaterial } from './perforator.ts'

export function headFit(body:Anatomy,brain:Anatomy) {
  const h=body.bounds.get('brain')!,c=brain.bounds.get('cortex')!
  const head=h.getCenter(new Vector3()),cortex=c.getCenter(new Vector3())
  const ratio=(c.max.z-c.min.z)/(h.max.z-h.min.z)
  const toBrain=(p:Vector3)=>p.clone().sub(head).multiplyScalar(ratio).add(cortex)
  const toBody=(p:Vector3)=>p.clone().sub(cortex).divideScalar(ratio).add(head)
  return {head,cortex,ratio,toBrain,toBody}
}

export function cortexLayer(body:Anatomy,brain:Anatomy){
  const {ratio,toBody}=headFit(body,brain)
  const part=brain.parts.get('cortex')!.clone()
  part.material=body.parts.get('brain')!.material
  part.matrix.premultiply(new Matrix4().makeScale(1/ratio,1/ratio,1/ratio).setPosition(toBody(new Vector3())))
  part.matrixAutoUpdate=false
  part.matrixWorldNeedsUpdate=true
  return {body,brain,parts:new Map([['brain',part]])}
}

export function cerebralRoute(body:Anatomy,brain:Anatomy,sampled?:Sample) {
  const transform=headFit(body,brain)
  const network=body.vessels!
  const bed=network.branches.find(b=>b.from==='lBrain')!
  function sample(t:number) {
    const p=new Vector3()
    bed.sample(t,p)
    return transform.toBrain(p)
  }
  const start=sample(.1),end=sample(.62)
  const surface=sample(.23)
  const ray=new Raycaster(new Vector3(brain.box.max.x+.001,surface.y,surface.z),new Vector3(-1,0,0))
  const hit=ray.intersectObject(brain.parts.get('cortex')!)[0]
  if(!hit) throw Error('No cerebral surface at the registered bed')
  const site=hit.point.clone()
  site.x-=.00105
  const tangent=new Vector3(.074,.17,-1).normalize()
  const world=bedFrame(site,tangent)
  const local=world.clone().invert()
  const core:BufferGeometry=brain.parts.get('cortex')!.geometry.userData.trees.get(0)
  const {paths,projection,capillary}=plexus(core.userData.pial.tree,sampled)
  const trunk=paths[0]
  const first=trunk[0],last=trunk.at(-1)!
  function attach(p:Vector3,v:Vector3,r:number,initial:boolean) {
    const q=p.clone().applyMatrix4(local)
    const mid=v.clone().add(new Vector3(initial?-1250:1250,initial?-375:410,-190))
    const curve=new CatmullRomCurve3([q,q.clone().lerp(mid,.51),mid,v])
    return Array.from({length:48},(_,i)=>({
      v:curve.getPoint(i/48),r:r+(initial?450:365)*Math.pow(1-i/48,1.62),
    }))
  }
  const upstream=attach(start,first.v,first.r,true)
  const zoomRange=[upstream.length,upstream.length+trunk.length-1]
  trunk.unshift(...upstream)
  trunk.push(...attach(end,last.v,last.r,false).reverse())
  const tissueSite=capillary[Math.floor(capillary.length/2)].v.clone().applyMatrix4(world)
  const ring=sampled&&projection?{
    x:sampled.x.clone().transformDirection(projection),y:sampled.y.clone().transformDirection(projection),
  }:undefined
  return {bed,core,transform,site,tissueSite,world,tangent,start,end,paths,projection,capillary,zoomRange,ring}
}

export function cerebral(...args: Parameters<typeof cerebralStages>) {
  const stages = cerebralStages(...args)
  let step = stages.next()
  while (!step.done) step = stages.next()
  return step.value
}

// Build one junction at a time and publish only the fully connected vascular bed.
export function* cerebralStages(body:Anatomy,brain:Anatomy,sampled?:Sample,volume?:ReturnType<typeof scan>) {
  const route = cerebralRoute(body,brain,sampled)
  yield
  const network=body.vessels!
  const areas=[true,false].map(left=>territory(network,brain.parts.get('cortex')!,route,left))
  const map=yield* perforator(network,route,areas)
  yield
  const stem=capillaryMarkers(route)
  const start=network.branches.length
  const capillaries=start+areas.length
  const fieldSize=6*distribution[network.body].length+180*areas.length+stem.transit.capacity('plasma',16)
  const dots=parcelField(fieldSize,.008)
  const macro=new Mesh(map.wall,vesselMaterial(dots))
  const micro=new Mesh(map.tube,vesselMaterial(dots,capillaries))
  macro.scale.setScalar(1e-6)
  micro.scale.setScalar(1e-6)
  const scene=new Group()
  micro.renderOrder=1
  const trees=areas.map((area,i)=>pial(area,route,map.ends[i],dots,start+i))
  scene.add(...trees.map(t=>t.scene))
  scene.add(macro,micro)
  const tissue=volume&&route.projection&&field(volume,route.world.clone().multiply(route.projection),true)
  if(tissue)scene.add(tissue.mesh)
  const projected=new Vector3()
  function draw(renderer:WebGLRenderer,camera:OrthographicCamera,out:WebGLRenderTarget|null,depth:number,clock:number,vital:Vitals,s?:Concentrations) {
    const span=camera.top-camera.bottom
    const focus=1-ease(span,.004,.12)
    tissue?.align(route.site,span*1e6,focus)
    const extent=camera.far-camera.near
    const next=ease(depth,.61,.86)*(s?.81:.58)
    macro.material.uniforms.alpha.value=next*ease(span,.00065,.0057)
    macro.material.uniforms.span.value=span
    macro.material.uniforms.extent.value=extent
    macro.visible=macro.material.uniforms.alpha.value>.001
    if(macro.visible) {
      perfuse(network,clock,null,s,vital)
      map.refresh()
    }
    const u=micro.material.uniforms
    u.clock.value=clock
    u.span.value=span
    u.extent.value=extent
    u.alpha.value=ease(depth,.65,.87)*(.54+.46*focus)
    u.parent.value=attenuation(s?.levels[route.bed.index]??0)
    u.product.value=attenuation(s?.products?.[route.bed.index]??0)
    dots.begin()
    for(const [i,tree]of trees.entries())tree.update(vital,span,ease(depth,.66,.86),macro.material.uniforms.alpha.value,extent,s,
      (p,r,k,product=0)=>dots.add(p,r,r,k,product,start+i))
    if(s) {
      const emit=(q:Vector3,r:number,k:number,product=0,channel=capillaries)=>{
        const distance=Math.abs(projected.copy(q).project(camera).z)*.5*extent
        const fade=1-ease(distance/Math.max(span,.00045),.53,2.93)
        if(fade>.004)dots.add(q,r,r,k*fade,product,channel)
      }
      if(macro.visible)markers(network,s,vital,(p,r,k,product,index)=>{
        emit(route.transform.toBrain(p),route.transform.ratio*r,k,product,index)
      },6,map.cerebral)
      stem.draw(clock,span,s,emit)
    }
    dots.resolve(renderer,camera,out)
    const was=renderer.autoClear
    renderer.autoClear=false
    renderer.setRenderTarget(out)
    try { renderer.render(scene,camera) } finally {renderer.setRenderTarget(null);renderer.autoClear=was}
  }
  function dispose() {
    dots.dispose()
    tissue?.dispose()
    for(const tree of trees)tree.dispose()
    for(const mesh of [macro,micro]) {mesh.geometry.dispose();mesh.material.dispose()}
  }
  return {scene,network,route,draw,dispose,sampled,macro,micro,trees,stem}
}
