import {
  BufferAttribute, BufferGeometry, DataTexture, FloatType, Mesh, RGBAFormat, Scene, Vector3,
  type OrthographicCamera, type ShaderMaterial, type WebGLRenderer, type WebGLRenderTarget,
} from 'three'
import { visibility } from '../visibility.ts'
import type { Frame } from '#player'
import { intestinalPhase } from '../../player/transit.ts'
import type { Contents } from '../../simulation/nutrition.ts'
import { particles,scatter,seed } from '../flow/particles.ts'
import type { Transport } from '../../simulation/transport.ts'
import type { RespiratoryPose } from '../heart/motion.ts'
import { ease } from '../atlas/journey.ts'
import type { View } from '../atlas/state.ts'
import { wallRegions } from './format.ts'
import { expansion } from './storage.ts'
import { type Digestive, liquidColumn } from './trace.ts'
import type { VascularModel } from '../flow/routes.ts'
import { villi } from './fold.ts'
import { granules } from './granules.ts'
import { tablet } from './tablet.ts'
import { gastric, stream } from './pour.ts'
import { peristalsis } from './swallow.ts'
import type { Part } from '../atlas/assets.ts'
import { tissue } from '../atlas/tissue.ts'
import { pigment } from '../atlas/catalog.ts'
import { finish, uniforms, wallVertex } from './material.ts'
import { dispersion } from './dispersion.ts'

export function reveal(a:Digestive,camera:OrthographicCamera,view:View,pose:RespiratoryPose,s?:Transport,frame?:Frame) {
  if(view.surface!=='glass') return 0
  if(view.focus==='nerve_vagus'||view.focus==='nerve_gastric')return .58
  if(view.focus) return wallRegions.some(k=>view.focus===k)?1:0
  if(!['all','organs'].includes(view.system)) return 0
  const span=camera.top-camera.bottom
  if(frame && !frame.inspecting && !['body','stomach','gut','blood'].includes(frame.view)) return 0
  const wet=s?.balance
  const point=new Vector3(),sample=new Vector3()
  const width=camera.right-camera.left
  let coverage=0
  function visit(anchor:Vector3,radius=0){
    pose.point(anchor,point).project(camera)
    const gap=Math.max(Math.abs(point.x)-2*radius/width,Math.abs(point.y)-2*radius/span)
    coverage=Math.max(coverage,1-ease(gap,.72,1.6))
  }
  visit(a.stomach,.047)
  visit(a.villus.inner)
  visit(a.villus.outer)
  visit(a.villus.returnSite.p)
  for(let i=0;i<a.swallow.points.length&&coverage<1;i+=2)visit(a.swallow.points[i],.012)
  if(a.sweep&&coverage<1&&span<.43){
    const fill=expansion(wet?.gastricMl??0)
    for(let station=36;station<=409&&coverage<1;station++){
      const center=a.sweep.center(station)
      if(center)visit(a.sweep.transform(center,station,fill,sample),station<277?.011:.023)
    }
  }
  const inTransit=s?.field?.boluses.reduce((sum,sip)=>sum+sip.volume,0)??0
  const content=wet?wet.liquid+wet.lumenMl+inTransit:0
  const interest=frame?.view==='blood'?(s?.balance?.15:1)*(1-ease(frame.progress,0,.12)):frame?.view==='gut'&&!frame.inspecting?1-.85*ease(intestinalPhase(frame.progress),.72,.86):1
  if(frame?.inspecting && !['swallow','stomach','gut','body'].includes(frame.view)) return 0
  return Math.max(.58*ease(content,0,6),1-ease(span,.33,.84))*coverage*interest
}

export function digestiveScene(a:Digestive,pose:RespiratoryPose,vessels:VascularModel) {
  const stage=visibility()
  const scene=new Scene(),surface=new Scene()
  const brush=villi(a,pose,vessels)
  surface.add(...brush.objects)
  const solute=dispersion(a,pose,vessels)
  surface.add(solute.bed)
  const shared={...uniforms(pose),...solute.field.uniforms}
  if(!a.sweep)throw Error('Missing intestinal registration')
  const {data,count,steps}=a.sweep
  const motion=new DataTexture(data,count*3/2,steps*2,RGBAFormat,FloatType)
  motion.needsUpdate=true
  shared.sections.value=motion
  const pill=tablet(a,pose)
  const coated=granules(a,pose)
  scene.add(pill.group,coated.mesh)
  const throat=peristalsis(a)
  const plane=new BufferGeometry()
  const inlet=stream(a)
  const film=new BufferAttribute(new Float32Array(3*a.groups[1].length),3)
  plane.setAttribute('position',film)
  const meshes:{object:Mesh<BufferGeometry,ShaderMaterial>,region:number,liquid:boolean}[]=[]
  function attach(geometry:BufferGeometry,region:number,kind:'lining'|'liquid'|'shell',free=false) {
    const material=finish(shared,free?(geometry===plane?-1:geometry===inlet.geometry?-2:-3):region,kind)
    const object=new Mesh(geometry,material)
    object.frustumCulled=false
    object.renderOrder=kind==='lining'?1:kind==='shell'?3:2
    meshes.push({object,region,liquid:kind==='liquid'})
    scene.add(object)
    return object
  }
  const moving=new Map<string,Part>()
  for(const [i,{geometry,outer,inner,name}] of a.surfaces.entries()) {
    if(i<=1)geometry.setAttribute('peristalsis',throat.contour)
    if(i===1)geometry.setAttribute('expand',a.storage.offset)
    const atlas=tissue(pigment(name,'body'),new Vector3())
    atlas.vertexShader=wallVertex
    atlas.defines={ORGAN:i}
    Object.assign(atlas.uniforms,shared)
    const mask=new Mesh(geometry,atlas)
    mask.name=name
    mask.frustumCulled=false
    moving.set(name,mask)
    function layer(indices:Uint32Array) {
      const patch=new BufferGeometry()
      patch.setIndex(new BufferAttribute(indices,1))
      patch.setAttribute('position',a.positions)
      patch.setAttribute('axis',a.axis)
      patch.setAttribute('normal',geometry.getAttribute('normal'))
      if(i<=1) patch.setAttribute('peristalsis',throat.contour)
      if(i===1) patch.setAttribute('expand',a.storage.offset)
      return patch
    }
    attach(layer(inner),i,'lining')
    attach(layer(outer),i,'shell')
    if(i===1||i===2){
      const fluid=layer(inner)
      if(i===2){
        const {rim,normal}=a.sweep.surface(a.positions.count)
        fluid.setAttribute('rim',rim)
        fluid.setAttribute('normal',normal)
      }
      attach(fluid,i,'liquid')
    }
  }
  const solids=particles(188,true,[[.96,.73,.41],[.78,.48,.32]],pose,true)
  solids.points.renderOrder=1.5
  const p=new Vector3()
  scene.add(solids.points)
  attach(inlet.geometry,1,'liquid',true)
  attach(throat.slug,0,'liquid',true)
  attach(plane,1,'liquid',true)
  shared.focusPoint.value.copy(a.villus.outer)
  function update(renderer:WebGLRenderer,camera:OrthographicCamera,view:View,strength:number,
    time:number,s?:Transport,food?:Contents,expose=0) {
    const b=s?.balance
    const u=shared
    u.strength.value=strength
    u.phase.value=time
    u.opacity.value=view.opacity/100
    const span=camera.top-camera.bottom
    u.lens.value.set(renderer.domElement.width,renderer.domElement.height,span,camera.far-camera.near)
    u.reveal.value=expose
    u.openFold.value=1-ease(span,.022,.13)
    const incoming=food?.serving??food?.oral
    u.solid.value=0
    u.clarity.value=0
    u.release.value=0
    u.lumen.value=0
    coated.mesh.visible=false
    if(!food)pill.set(undefined,strength)
    if(!food && !b)a.storage.fill(0)
    throat.update(s?.field?.boluses??incoming?.boluses??[])
    u.distention.value=0
    u.impact.value=0
    solids.begin(renderer.domElement.height,renderer.getPixelRatio(),2.5,12,strength)
    function update({level,distention,plane:triangles}:ReturnType<typeof a.storage.fill>){
      u.level.value=level
      u.distention.value=distention
      for(const [i,p] of triangles.entries()) film.setXYZ(i,p.x,p.y,p.z)
      if(triangles.length){
        film.clearUpdateRanges()
        film.addUpdateRange(0,3*triangles.length)
        film.needsUpdate=true
      }
      plane.setDrawRange(0,triangles.length)
    }
    if(b && s) {
      const fill=gastric(a,b,s.field)
      inlet.update(fill,time)
      u.splash.value.copy(fill.inlet.v3)
      u.impact.value=fill.impact
      update(fill)
      u.dark.value.set(s.liquid?.dark??'#849098').convertLinearToSRGB()
      u.light.value.set(s.liquid?.light??'#c0dae1').convertLinearToSRGB()
      u.aperture.value=1-Math.exp(-b.outflow)
      const liquid=liquidColumn(a,fill.distention,b.emptiedMl,b.lumenMl,time)
      u.reach.value=liquid.reach
      u.contents.value=liquid.level
      u.mixing.value=b.freshMl/Math.max(.1,b.liquid)
      u.amount.value=Math.min(1,2*b.liquid/Math.max(1,b.gastricMl))
      u.lumen.value=1-Math.exp(-4*b.lumen/s.dose)
    } else if(food){
      const total=food.water??0
      const fill=gastric(a,{gastricMl:total,freshMl:food.oral?.fresh??total},incoming)
      pill.set(food.oral,strength,fill)
      if(food.oral?.coating)coated.release(food.oral,fill,strength,time)
      if(pill.group.visible){
        u.bolus.value.copy(pill.group.position)
        u.solid.value=ease(food.oral!.solidity,.01,.11)
        const oral=food.oral!
        if(!oral.coating)u.release.value=4*oral.solidity*(1-oral.solidity)*(1-oral.gate)*ease(oral.transit,1,60)
      }
      u.lumen.value=food.oral?.lumen??0
      inlet.update(fill,time)
      u.splash.value.copy(fill.inlet.v3)
      u.impact.value=fill.impact
      update(fill)
      u.dark.value.set(food.meal?0x977049:0x635b54).convertLinearToSRGB()
      u.light.value.set(food.serving?.food.portion.light??(food.meal?0xf1d69c:0xd6dfd8)).convertLinearToSRGB()
      u.clarity.value=food.meal?0:1
      if(food.serving)u.dark.value.copy(u.light.value).multiplyScalar(.53)
      u.aperture.value=incoming?1-Math.exp(-incoming.outflow):Number(food.meal&&food.water!=null)
      const liquid=liquidColumn(a,fill.distention,food.moved??0,food.chyme??0,time)
      u.reach.value=liquid.reach
      u.contents.value=liquid.level
      u.mixing.value=food.meal?.68:food.oral?food.oral.fresh/Math.max(.01,total):.12
      u.amount.value=1
      if(food.meal&&!food.serving?.food.portion.liquid) for(let i=0;i<184;i++){
        const type=i%8
        const quantity=type<5?food.carbohydrate:type<7?food.protein:food.fat
        if(quantity==null||seed(i)>quantity)continue
        const theta=i*2.4+time*.47,r=.401*Math.sqrt(scatter(i*31))
        const height=.07+.48*scatter(i*29)+.045*Math.sin(i+time*.751)
        if(!a.storage.sample(height,.5+r*Math.cos(theta),.5+r*Math.sin(theta),p))continue
        solids.add(p,.0017+.00191*scatter(i*17),.89,type<5?0:type<7?1:.44)
      }
    }
    stage.frame(camera)
    surface.visible=brush.update(camera,u.distention.value,expose*Number(!view.focus||view.focus==='small_intestine'))
    solute.update(camera,renderer.domElement.height,renderer.getPixelRatio(),u.distention.value,time,brush.perfusion.value,s,food)
    solids.end()
    for(const {object,region,liquid} of meshes) {
      const filled=food&&((object.geometry!==inlet.geometry&&object.geometry!==throat.slug)||!!incoming)&&
        (region===2?food.chyme!=null:food.water!=null)
      const pathway=(view.focus==='nerve_vagus'||view.focus==='nerve_gastric')&&region<2
      object.visible=(pathway||!view.focus||wallRegions[region]===view.focus) && (!liquid || !!b || !!filled)
        &&stage.visible(a.surfaces[region].geometry.boundingBox!,region===1?.068:.039)
    }
  }
  function draw(renderer:WebGLRenderer,camera:OrthographicCamera,target:WebGLRenderTarget|null) {
    solute.field.resolve(renderer,camera,target)
    const was=renderer.autoClear
    renderer.autoClear=false
    renderer.setRenderTarget(target)
    try {
      renderer.clearDepth()
      renderer.render(scene,camera)
      if(surface.visible){
        renderer.clearDepth()
        renderer.render(surface,camera)
      }
    } finally {
      renderer.autoClear=was
      renderer.setRenderTarget(null)
    }
  }
  return {scene,surface,draw,update,moving,tract:a,perfusion:brush.perfusion,get distention(){return shared.distention.value},dispose(){
    for(const {object} of meshes) {
      object.geometry.dispose()
      object.material.dispose()
    }
    for(const part of moving.values())part.material.dispose()
    motion.dispose()
    brush.dispose()
    surface.clear()
    pill.dispose()
    coated.dispose()
    solids.dispose()
    solute.dispose()
    scene.clear()
  }}
}
