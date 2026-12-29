import {
  DoubleSide, Mesh, Scene, ShaderMaterial, Vector3,
  type BufferGeometry, type OrthographicCamera, type WebGLRenderer, type WebGLRenderTarget,
} from 'three'
import { type Observation } from '../../simulation/activity.ts'
import { contract, contraction } from './contraction.ts'
import { splitLimb } from '../../simulation/limb.ts'
import { ease } from '../atlas/journey.ts'
import { parcelField,sampleLumen } from '../flow/volume.ts'
import { noise } from '../texture.ts'
import { applyPose,attach,posePoint,poseUniforms,stepShader,type Posture } from './joints.ts'
import { articulation } from './detail.ts'
import { bundles } from './bundle.ts'
import { fibre } from './fibre.ts'
import type { Muscle, Unit } from './fit.ts'
import { axis, type MuscleWindow } from './lens.ts'

export { decodeMuscle } from './fit.ts'

function finish(unit:Unit,kind:number,field:ReturnType<typeof parcelField>,channel:number) {
  const mat=new ShaderMaterial({
    transparent:true,depthWrite:kind>0,side:DoubleSide,
    defines:unit.region==='thigh'?{LOWER_BODY:1}:{},
    uniforms:{...poseUniforms(),...field.uniforms,axis:{value:axis(unit)},site:{value:unit.site},kind:{value:kind},
      vessel:{value:channel},range:{value:1},
      zoom:{value:0},alpha:{value:1},squeeze:{value:1},energy:{value:0}},
    vertexShader:`
      ${stepShader}
      ${contraction}
      uniform float squeeze;
      uniform vec3 axis,site;
      varying vec3 n,p;
      void main(){
        p=position-site;
        n=normalMatrix*normal;
        vec3 q=shorten(position,site,axis,squeeze);
        stepLeg(q,n);
        gl_Position=projectionMatrix*viewMatrix*vec4(q,1.);
      }`,
    fragmentShader:noise+sampleLumen+`
      uniform float energy,kind,zoom,alpha,vessel,range;
      uniform vec3 axis;
      varying vec3 p,n;
      void main(){
        vec3 pos=p*1000.;
        vec3 longAxis=axis*dot(axis,pos);
        vec3 across=pos-longAxis;
        float fascia=fleck(across*.5+longAxis*.026);
        float bundle=fleck(across*3.46+longAxis*.18+fascia*.54);
        float filament=pow(1.-abs(bundle*2.-1.),6.);
        float grain=fleck(pos*1.36);
        float striae=.41*fascia+.29*bundle+.22*filament+.14*grain;
        vec3 q=gradient(normalize(n),striae);
        if(q.z<0.)q=-q;
        float rim=pow(1.-abs(q.z),1.8);
        float key=dot(q,normalize(vec3(-.51,.68,.61)));
        float shine=highlight(q);
        float coverage=alpha;
        vec3 color=mix(vec3(.37,.098,.095),vec3(.94,.34,.23),.58*striae+.19*energy);
        if(kind==0.){
          color+=vec3(.29,.22,.19)*filament;
          coverage*=mix(.51+.38*rim,.095+.15*rim,zoom);
        }else if(kind==1.)color=vec3(.99,.83,.67)*(.65+.62*striae);
        else{
          float core=suspended(range,vessel).x*(1.-rim);
          color=mix(vec3(.83,.126,.086),vec3(.143,.267,.51),step(2.5,kind));
          color=mix(color,vec3(.99,.48,.34),core);
          coverage*=.66+.21*rim+.13*core;
        }
        color=color*(.68+.32*key)+.64*shine+.14*rim;
        gl_FragColor=vec4(color,coverage);
      }`,
  })
  mat.forceSinglePass=true
  return mat
}

export { contract } from './contraction.ts'

export function locomotion(muscle:Muscle) {
  const scene=new Scene()
  const joint=articulation(scene,muscle)
  const bundle=bundles()
  scene.add(bundle.mesh)
  const field=parcelField(muscle.all.reduce((s,u)=>s+u.transit.cells.length,0))
  const channel=(unit:Unit)=>muscle.all.indexOf(unit)*2
  const layers:{mesh:Mesh<BufferGeometry,ShaderMaterial>,unit:Unit}[]=[]
  for(const unit of muscle.all){
    const {walls,vessels:branches}=unit
    for(const [i,g] of [...walls,...branches].entries()) {
      const kind=i>=walls.length?2+i-walls.length:Number(i>0)
      if(unit.region==='thigh')attach(muscle.id.endsWith('female')?'female':'male',g,
        ['muscle','tendon','ligament'][i]??'supply')
      const mesh=new Mesh(g,finish(unit,kind,field,channel(unit)+kind-2))
      mesh.frustumCulled=false
      mesh.renderOrder=kind>1?2:3
      scene.add(mesh)
      layers.push({mesh,unit})
    }
  }
  let cells:ReturnType<typeof fibre>|undefined
  const p=new Vector3()
  const detail=()=>cells??=fibre()
  const select=(arm:boolean)=>arm?muscle.arms[0]:muscle.legs[0]
  function draw(renderer:WebGLRenderer,camera:OrthographicCamera,out:WebGLRenderTarget|null,m:Observation,action:MuscleWindow,stance?:Posture) {
    const {arm,weight}=action
    const span=camera.top-camera.bottom
    const zoom=1-ease(span,.043,.119)
    joint.animate(stance,arm?0:weight,span,action.knee)
    const chosen=select(arm)
    const exchange=splitLimb(chosen,m.vital,m.effort?.load)
    const mount=!arm&&stance?stance.thigh(chosen.side).multiply(chosen.frame):chosen.frame
    bundle.adjust(mount,span,exchange.length)
    field.begin()
    for(const {mesh,unit} of layers) {
      const same=(unit.region==='forearm')===arm
      mesh.visible=same
      if(!same)continue
      applyPose(mesh.material,stance)
      const u=mesh.material.uniforms
      const state=splitLimb(unit,m.vital,m.effort?.load)
      u.alpha.value=weight
      u.range.value=camera.far-camera.near
      u.zoom.value=zoom
      u.squeeze.value=state.length
      u.energy.value=Math.min(1,state.uptake/2.5)
    }
    if(span>.00066)for(const unit of arm?muscle.arms:muscle.legs){
      const state=splitLimb(unit,m.vital,m.effort?.load)
      const direction=axis(unit)
      const inlet=channel(unit)
      const travel=unit.transit,clock=travel.clock(state)
      for(let i=0;i<travel.cells.length;i++){
        const t=travel.position(i,clock)
        if(t>-.51&&t<travel.cells[i].time+.51&&i%9)continue
        const radius=travel.coarse(i,t,p)
        if(!radius)continue
        contract(p,unit,state,direction)
        if(!arm)posePoint(p,stance,'supply',p)
        field.add(p,Math.abs(radius),Math.abs(radius),.78*ease(span,.00066,.009),0,inlet+Number(radius<0))
      }
    }
    field.resolve(renderer,camera,out)
    const was=renderer.autoClear
    renderer.autoClear=false
    renderer.setRenderTarget(out)
    try{renderer.clearDepth();renderer.render(scene,camera)}
    finally{renderer.setRenderTarget(null);renderer.autoClear=was}
    if(span<.008)detail().draw(renderer,out,camera,mount,exchange,chosen.transit)
  }
  return {scene,select,muscle,draw,detail,dispose(){
    for(const {mesh} of layers)mesh.material.dispose()
    field.dispose()
    joint.dispose()
    bundle.dispose()
    cells?.dispose()
    muscle.dispose()
    scene.clear()
  }}
}
