import {
  Mesh, Scene, ShaderMaterial, Vector3,
  type BufferGeometry, type OrthographicCamera, type WebGLRenderer, type WebGLRenderTarget,
} from 'three'
import { batches } from '../batches.ts'
import { visibility } from '../visibility.ts'
import type { Frame } from '#player'
import type { Vitals } from '../../simulation/vitals.ts'
import type { Observation } from '../../simulation/activity.ts'
import type { Anatomy } from '../atlas/assets.ts'
import { excitation } from '../../simulation/nerves.ts'
import { approach, ease, type Framing } from '../atlas/journey.ts'
import { cardiacOrigin, chestMargin, chestPoint } from '../heart/motion.ts'
import { parcelField } from '../flow/volume.ts'
import { expansion,airPoint } from './motion.ts'
import { finish } from './tissue.ts'
import type { parenchyma } from './parenchyma.ts'
import { smallerAirways } from './branches.ts'
import { airStream,airwayIndex,droplets,type Aerosol } from './aerosol.ts'
import { pulmonaryFrame, type Chest } from './fit.ts'

export function airWindow(m?:Observation) {
  if(!m) return
  if(m.inspection) return m.inspection==='alveolus'?{weight:1,phase:.47}:undefined
  const stop=m.medicine??m.visit
  if(stop?.site==='alveolus') {
    const phase=(stop.phase-.28)/.54
    return {weight:ease(phase,-.097,.042)*(1-ease(phase,.964,1.086)),phase}
  }
  if(m.physiology?.at.ambient!=null) {
    const phase=(m.progress-.24)/.272
    return {weight:ease(phase,-.088,.042)*(1-ease(phase,.976,1.079)),phase}
  }
  if(m.mode!=='breathing' && m.mode!=='effort') return
  const [start,end]=m.mode==='effort' ? [.207,.398] : [.513,.841]
  const phase=(m.progress-start)/(end-start)
  return {weight:ease(phase,-.088,.042)*(1-ease(phase,.976,1.079)),phase}
}

function dome(a:Anatomy){
  const wall=a.bounds.get('diaphragm')!
  const p=wall.getCenter(new Vector3())
  p.y+=.639*(wall.max.y-p.y)
  p.z+=.18*(wall.max.z-p.z)
  return p
}

export function cellAngle(pose:Framing,axis:Vector3,weight:number){
  const {yaw,pitch}=pose
  const front=new Vector3(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch))
  const along=front.dot(axis)
  // Stay upstream as breathing moves the view through a side-on angle.
  if(weight<=0||along<=-.65)return pose
  const direction=front.addScaledVector(axis,-along)
  if(direction.lengthSq()<1e-9)return pose
  direction.setLength(Math.sqrt(1-.65**2)).addScaledVector(axis,-.65)
  const tilted=approach(pose,pose.center,pose.span,weight,Math.atan2(direction.x,direction.z),Math.asin(direction.y))
  return {...pose,yaw:tilted.yaw,pitch:tilted.pitch}
}

export function chestPose(a:Anatomy,base:Framing,aspect:number,m:Observation,chest?:Chest,focal?:Vector3,entry?:Framing) {
  const {inspection,mode,progress:t}=m
  const heart=cardiacOrigin(a.vessels!)
  const mx=1/Math.min(1,aspect**.8)
  const center=heart.clone().setX(0)
  center.y+=.014
  const overview=approach(base,center,.437*mx,1,.09,.057)
  const chambers=approach(overview,heart,.211*mx,1,-.273,.08)
  if(inspection==='diaphragm'||inspection==='phrenic'||inspection==='vagus'||inspection==='motor') {
    const box=a.bounds.get(inspection==='diaphragm'?inspection:'nerve_'+inspection)!
    const point=inspection==='diaphragm'?dome(a):box.getCenter(new Vector3())
    if(inspection==='diaphragm'){
      chestPoint(point,heart,m.vital.lung.breath,point)
      return approach(base,point,.309*mx,1,.299,-.938)
    }
    const extent=box.getSize(new Vector3())
    const motor=inspection==='motor'
    return approach(base,point,Math.max(extent.y*1.49,(extent.x+.09)*mx,motor?.344:.439),1,inspection==='vagus'?-.49:.154,.071)
  }
  if(inspection==='heart') return chambers
  if(inspection==='lungs') return overview
  if(inspection==='airway') return approach(overview,a.bounds.get('bronchi')!.getCenter(new Vector3()),.196*mx,1,-.04,.02)
  if(inspection==='muscle'||inspection==='forearm') return base
  const effort=mode==='effort'
  const window=airWindow(m)
  const focused=mode==='pulse'||effort
  const stage=approach(base,center,overview.span,ease(t,0,effort?.09:.082),overview.yaw,overview.pitch)
  const pump=m.physiology?.at.ambient!=null?ease(t,.624,.738)*(1-ease(t,.823,.932)):focused?ease(t,.065,.16)*(1-ease(t,effort?.186:.7,effort?.268:.88)):0
  const chestView=entry??approach(stage,heart,chambers.span,pump,chambers.yaw,chambers.pitch)
  let pose=chestView
  if(mode==='breathing'&&!entry&&!inspection&&t<.4) {
    const pathway=a.bounds.get('nerve_phrenic')!
    const nerve=pathway.getCenter(new Vector3())
    const lower=dome(a)
    chestPoint(lower,heart,m.vital.lung.breath,lower)
    const descend=ease(t,.135,.274)
    const focus=nerve.lerp(lower,descend)
    const turn=ease(t,.15,.291)
    pose=approach(chestView,focus,(.468-.158*descend)*mx,ease(t,.014,.092)*(1-ease(t,.312,.4)),.14+.228*turn,-.938*turn)
  }
  if(chest && window && window.phase>-.387 && window.phase<1.31) {
    const s=chest.sides[1]
    const target=new Vector3()
    const u=window.phase
    const mount=pulmonaryFrame(s,heart,m.vital)
    if(u<.5){
      const inhale=entry||mode==='breathing'||m.physiology?.at.ambient!=null
      if(u<-.182){
        const t=ease(u,-.387,-.182)
        if(inhale)s.airway.path.getPointAt((entry?.89:.17)+(entry?.11:.83)*t,target)
        else s.bed.sample(s.region.tap.ports[0].time*t,target)
      }else if(inhale){
        const t=ease(u,-.182,-.034)
        const inDuct=ease(u,-.069,.019)
        s.distal.getPointAt(s.duct.reach*t+(1-s.duct.reach)*inDuct,target)
      }else s.feeder.getPointAt(ease(u,-.182,.007),target)
    }else{
      const t=ease(u,1.032,1.216)
      if(u<1.216)s.returnPath.getPointAt(t,target)
      else s.bed.sample(s.region.tap.ports[1].time+(1-s.region.tap.ports[1].time)*ease(u,1.216,1.31),target)
    }
    airPoint(target,s.site,heart,m.vital.lung.breath,expansion(m.vital),target)
    const front=new Vector3(0,0,1).transformDirection(mount)
    const close=ease(u,-.387,.105)*(1-ease(u,.913,1.31))
    const center=new Vector3().setFromMatrixPosition(mount)
    target.lerp(center,ease(u,-.041,.073)*(1-ease(u,.971,1.061)))
    pose=approach(chestView,target,.000377*mx*mount.getMaxScaleOnAxis()*1e6,close,
      Math.atan2(front.x,front.z)+.31*(u-.5)-.64*(1-ease(u,-.17,.169)),Math.asin(front.y)+.1)
    if(focal) {
      const zoom=ease(u,.184,.5)*(1-ease(u,.68,.898))
      const focus=focal.clone().applyMatrix4(mount)
      pose=approach(pose,focus,.000055*mx,zoom,pose.yaw-.59,pose.pitch+.24)
      const lens=m.molecular
      if(lens?.host==='alveolus'){
        const approachCell=ease(lens.hostZoom,1,3.35)
        const span=13.2*mount.getMaxScaleOnAxis()*lens.hostZoom/Math.min(1,aspect)
        pose=approach(pose,focus,span,approachCell)
      }
    }
  }
  if(entry)return pose
  return approach(base,pose.center,pose.span,1-ease(t,.925,1),pose.yaw,pose.pitch)
}

export function breathing(chest:Chest,a:Anatomy) {
  const scene=new Scene()
  const core=cardiacOrigin(a.vessels!)
  const layers:{mesh:Mesh<BufferGeometry,ShaderMaterial>,name:string,type:number}[]=[]
  const region=visibility()
  const bronchioles=new Map<Mesh,{near:BufferGeometry,far:BufferGeometry}>()
  const diaphragm=a.bounds.get('diaphragm')!
  const suspended=parcelField(2240,.022)
  const medicated={value:false}
  const add=(g:BufferGeometry,name:string,type:number)=>{
    if(type!==7)batches(g)
    const zone=type===7?'duct':type===6?'bronchiole':name==='oral'?'mouth':name==='trachea'?'trachea':'bronchus'
    const channel=type===3||type>=6?airwayIndex(zone,name):-1
    const mesh=new Mesh(g,finish(type,core,diaphragm,suspended.uniforms,channel,medicated))
    if(name==='bronchi')mesh.material.uniforms.openings.value=chest.sides.map(s=>s.airway.markers.at(-1)!)
    mesh.frustumCulled=false
    mesh.renderOrder=[6,0,2,1,3,3,4,5][type]
    scene.add(mesh)
    layers.push({mesh,name,type})
    return mesh
  }
  for(const {key,geometry} of chest.surfaces)
    add(geometry,key,key==='cartilage'?2:key==='diaphragm'?1:key.startsWith('lung')?0:3)
  for(const s of chest.sides) {
    const near=smallerAirways(s.branches),far=smallerAirways(s.branches,true)
    batches(near)
    bronchioles.set(add(far,s.side,6),{near,far})
    const unit=add(s.duct.physical,s.side,7)
    unit.material.uniforms.site.value.copy(s.site)
  }
  const p=new Vector3()
  function draw(renderer:WebGLRenderer,camera:OrthographicCamera,out:WebGLRenderTarget|null,frame:Vitals,
    alpha:number,focus:string|null,showAir:boolean,auto?:Frame,site?:string,inhaled?:Aerosol,field?:ReturnType<typeof parenchyma>,recording?:Observation['physiology']) {
    const {lung}=frame
    const span=camera.top-camera.bottom
    const zoom=1-ease(span,.06,.29)
    region.frame(camera)
    for(const [mesh,g]of bronchioles)mesh.geometry=renderer.domElement.height*.00062>span*5?g.near:g.far
    if(field&&span<.0052){
      const transform=pulmonaryFrame(chest.sides[1],core,frame)
      field.update(alpha,span)
      field.tissue.matrix.copy(transform)
      field.tissue.matrixWorldNeedsUpdate=true
      scene.add(field.tissue)
    }
    const organ=focus?.startsWith('lung_')
    const across=site?site!=='lungs'&&!inhaled:auto?.view==='blood'||auto?.view==='heart'
    const drive=excitation(frame,recording)
    const underside=ease(camera.matrixWorld.elements[9]*-1,.16,.716)
    for(const {mesh,name,type} of layers) {
      const u=mesh.material.uniforms
      u.breath.value=lung.breath
      if(type===7)u.scale.value=expansion(frame)
      if(type===1)u.activation.value=drive.surface??drive.inspiratory
      u.span.value=span
      u.range.value=camera.far-camera.near
      mesh.visible=!focus || focus===name || (type===2 && (focus==='bronchi'||focus==='trachea')) ||
        !!(organ && (type===2||type===3||type>=4&&focus.endsWith(name[0])))
      if(name==='oral')mesh.visible=(!focus&&(!!inhaled||site==='mouth'||showAir))||focus==='trachea'
      if(type>=4) mesh.visible=mesh.visible&&(type===7?span<.136:type===6?span<.62:zoom>.002)
      if(type===2 && span>1) mesh.visible=false
      if(mesh.visible&&!region.includes(mesh,.035))mesh.visible=false
      const opacity=type===0?(across?.22:organ?.91:.68)*(1-.84*zoom)
        :type===1?focus===name?.87:.47+.37*underside:type===2?.61:type===3?.61:type===6?.68*(1-ease(span,.29,.62)):.84*zoom
      u.opacity.value=alpha*opacity*(type===2?ease(span,.002,.014):type===6?ease(span,.0019,.0098):type===7?1-ease(span,.061,.13):1)*(across && type!==0?.31:1)*(inhaled && type===0?.44:1)
    }
    suspended.begin()
    medicated.value=!!inhaled
    if(inhaled)droplets(chest,core,frame,inhaled,(p,d,r,strength,channel)=>suspended.add(p,d,r,strength,0,channel))
    else if(showAir) {
      for(const unit of chest.sides) {
        const {side,site}=unit
        if(organ && !side.startsWith(focus!.slice(-1))) continue
        if(focus==='trachea'||focus==='bronchi') continue
        if(zoom>.01)airStream(unit,frame.lung,undefined,(point,width,strength,index)=>{
          const scale=expansion(frame)
          airPoint(point,site,core,lung.breath,scale,p)
          suspended.add(p,width*scale,width*scale/.57,strength*zoom,index,airwayIndex('duct',side))
        })
      }
      const speed=Math.min(1,Math.abs(lung.airflow)/260)
      const color=Number(lung.airflow<0)
      for(let i=0;i<326&&span>.021;i++){
        const {zone,side,u,radius}=chest.flow.point(i,lung.volume,p,true)
        if(organ&&side!==(focus!.endsWith('_r')?'right':'left'))continue
        const upper=zone==='mouth'||zone==='trachea'
        if(focus==='trachea'&&!upper||focus==='bronchi'&&upper)continue
        if(zone==='mouth'&&organ)continue
        chestPoint(p,core,lung.breath,p)
        const alpha=ease(span,.021,.064)*speed*Math.min(1,Math.min(u,1-u)*32)
        suspended.add(p,Math.min(.0038,radius*.78),radius,alpha,color,airwayIndex(zone,side))
      }
    }
    suspended.resolve(renderer,camera,out)
    const was=renderer.autoClear
    renderer.autoClear=false
    renderer.setRenderTarget(out)
    try {
      if(span<.54)for(const {mesh,type} of layers)if(mesh.visible&&type!==7)region.clip(mesh,chestMargin(lung.breath))
      renderer.clearDepth()
      renderer.render(scene,camera)
    } finally {
      region.restore()
      if(field)scene.remove(field.tissue)
      renderer.setRenderTarget(null)
      renderer.autoClear=was
    }
  }
  function detail(){
    const fine=new Scene()
    for(const [mesh,g]of bronchioles)fine.add(new Mesh(g.near,mesh.material))
    return fine
  }
  return {chest,scene,draw,detail,dispose(){
    for(const {mesh} of layers){
      const g=bronchioles.get(mesh)
      if(g){g.near.dispose();g.far.dispose()}
      else mesh.geometry.dispose()
      mesh.material.dispose()
    }
    suspended.dispose()
    scene.clear()
  }}
}
