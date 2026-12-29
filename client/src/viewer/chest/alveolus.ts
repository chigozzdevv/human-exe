import {
  BufferGeometry, Color, DirectionalLight, DoubleSide, FogExp2, HemisphereLight, InstancedMesh,
  FrontSide, Mesh, MeshStandardMaterial, Object3D, Scene, ShaderMaterial, SphereGeometry, Vector3,
  Matrix4, type OrthographicCamera, type WebGLRenderer, type WebGLRenderTarget,
} from 'three'
import type { CellFrame } from '../molecular/compartment.ts'
import type { Vitals } from '../../simulation/vitals.ts'
import { airSites,airStream,streamCount,suspendedDroplet,type Aerosol } from './aerosol.ts'
import { liningRadius } from './acini.ts'
import { microscope } from '../microscope.ts'
import { ease } from '../atlas/journey.ts'
import { fraction, particles, scatter, seed } from '../flow/particles.ts'
import { parcelField,sampleLumen } from '../flow/volume.ts'
import { axialScale,discSurface,erythrocyte } from '../flow/erythrocyte.ts'
import { membrane } from '../micro/membrane.ts'
import { plexus } from './plexus.ts'
import { microscopicWall,redCells } from './passage.ts'
import type { Chest } from './fit.ts'
import { noise,lobules } from '../texture.ts'
import { parenchyma } from './parenchyma.ts'

export const gasColors=[[.37,.88,.99],[1,.48,.19]]
const dark=new Color(0x8f102a),bright=new Color(0xe72829)

function oxygenation(state:Vitals){
  return Math.max(0,Math.min(1,state.measured?(state.measured.saturation-.74)/.24:(state.lung.oxygen.capillary-.125)/.072))
}

function cellColor(state:Vitals,saturation:number){
  return dark.clone().lerp(bright,oxygenation(state)*ease(saturation,.041,.81))
}

function tissue(field?:ReturnType<typeof parcelField>['uniforms']) {
  const wall=!field
  const mat=new ShaderMaterial({
    transparent:true,depthWrite:true,side:wall?FrontSide:DoubleSide,
    defines:wall?{}:{AIRSPACE:1},
    uniforms:{...field,fill:{value:.4},oxygen:{value:1},zoom:{value:0},vascular:{value:wall?1:0},inhaled:{value:false},range:{value:1}},
    vertexShader:`
      attribute float station;
      varying float progress;
      varying vec3 pos,n;
      void main() {
        pos=position;
        progress=station;
        n=normalMatrix*normal;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:noise+lobules+`
      #ifdef AIRSPACE
      ${sampleLumen}
      uniform bool inhaled;
      uniform float range;
      #endif
      varying vec3 pos,n;
      varying float progress;
      uniform float fill,oxygen,zoom,vascular;
      void main() {
        vec3 cell=pos*.19;
        float f=fleck(cell);
        float grain=fleck(pos*1.24);
        float threads=sin(9.*f+2.*grain+pos.x*1.06)*sin(2.*f+pos.z*.95);
        float layer=.39*f+.17*grain+.12*threads;
        vec3 norm=gradient(normalize(n)*(gl_FrontFacing?1.:-1.),layer);
        float rim=pow(1.-abs(norm.z),2.);
        float light=dot(norm,normalize(vec3(-.55,.86,.8)));
        float alpha;
        vec3 color;
        if(vascular>.5){
          float left=smoothstep(.424,.565,progress);
          vec3 perfusion=mix(vec3(.148,.035,.102),vec3(.59,.056,.025),left*oxygen);
          color=mix(perfusion,vec3(.76,.343,.312),.15+rim*.47+.28*layer);
          color*=.48+light*.36+layer*.63;
          color+=vec3(.32,.14,.107)*rim+highlight(norm)*.68;
          float boundary=0.;
          if(zoom>.01){
            vec3 junction=septa(pos*.085+.046*grain+.031*threads);
            boundary=1.-smoothstep(.001,.032+fwidth(junction.x),junction.x);
            color=mix(color,vec3(.62,.27,.19),.38*boundary);
            color+=vec3(.052,.026,.021)*(threads+.64*f);
          }
          alpha=mix(.71+.24*rim,.118+.68*rim+.094*grain+.13*boundary,zoom);
        } else {
          float front=1.-smoothstep(-17.,279.,-pos.z);
          float fold=fleck(pos*.019);
          float textureSize=.067+.018*zoom;
          vec3 plate=septa(pos*textureSize+.053*f+.18*fold+zoom*(.17*layer+.047*grain));
          float ridge=1.-smoothstep(.002,.031+fwidth(plate.x),plate.x);
          float soma=1.-smoothstep(.034,.171,plate.y);
          float shape=.22*f+.06*threads+.21*grain+.16*ridge+.26*soma;
          norm=gradient(normalize(n)*(gl_FrontFacing?1.:-1.),shape);
          vec3 substrate=mix(vec3(.116,.029,.036),vec3(.47,.198,.142),.22+.29*fold+.17*f+.14*fill);
          vec3 film=mix(vec3(.017,.031,.054),vec3(.086,.158,.193),.22+.38*fold+.21*f+.22*fill);
          float close=front*(.58+.32*zoom);
          color=mix(substrate,film,close);
          color*=.58+.43*light+.44*shape-.21*ridge-.22*plate.y;
          color+=.074*ridge*vec3(.79,.62,.44)+highlight(norm)*(.28+.22*zoom);
          color+=vec3(.092,.057,.054)*rim;
          color*=1.+zoom*(.23*layer+.175*(fold-.72)+.082*(grain-.51));
          alpha=.82+.11*rim+.05*grain;
          #ifdef AIRSPACE
          vec2 solute=suspended(range,0.);
          vec3 tint=inhaled?vec3(.94,.47,.155):mix(vec3(.09,.72,.95),vec3(.93,.23,.056),solute.y);
          color=mix(color,tint,solute.x*(.83-.52*rim));
          #endif
        }
        gl_FragColor=vec4(color,alpha);
        #include <colorspace_fragment>
      }`,
  })
  Object.assign(mat.defaultAttributeValues,{station:[0]})
  return mat
}

export function alveolus() {
  const net=plexus().bed
  const scene=new Scene(),lens=microscope()
  const air=parcelField(airSites.length+streamCount,225)
  const surface=new Mesh(new BufferGeometry(),tissue(air.uniforms))
  const fog=new FogExp2(0x18212c,.0016)
  scene.fog=fog
  scene.background=fog.color
  const light=new DirectionalLight(0xffe4d4,2.84),rim=new DirectionalLight(0xd6e7ff,3.42)
  light.position.set(-184,271,188)
  rim.position.set(144,175,-168)
  const v=new Vector3(),w=new Vector3()
  const matrix=new Object3D(),axis=new Vector3(0,1,0)
  const color=new Color()
  const links=net.edges.map(({a,b},i)=>({a:net.joints[a],b:net.joints[b],r:4.47+scatter(i)*.42}))
  const wall=new Mesh(new BufferGeometry(),tissue())
  const nuclei=new InstancedMesh(new SphereGeometry(1,12,8),new MeshStandardMaterial({roughness:.53,color:0xa1637b}),Math.ceil(net.joints.length/4))
  for(let i=0;i<net.joints.length;i+=4) {
    const p=net.joints[i]
    matrix.position.copy(p).setLength(p.length()+5.09)
    matrix.lookAt(0,0,0)
    matrix.rotateZ(i*3.2)
    matrix.scale.set(2.4+scatter(i),1.58,.97)
    matrix.updateMatrix()
    nuclei.setMatrixAt(i/4,matrix.matrix)
  }
  const red=erythrocyte(18),close=erythrocyte(38)
  const front={value:4460},range={value:420}
  const cellMaterial=membrane(fog.color,front,range,0xffffff,.086,1,1.11,discSurface)
  let blood:InstancedMesh
  let traffic:ReturnType<typeof redCells>,attached:Chest['sides'][number]
  function attach(unit:Chest['sides'][number]) {
    if(surface.geometry===unit.duct.local)return
    if(!traffic)surface.geometry.dispose()
    surface.geometry=unit.duct.local
    wall.geometry.dispose()
    wall.geometry=microscopicWall(unit)
    traffic=redCells(unit)
    attached=unit
    if(blood){scene.remove(blood);blood.dispose()}
    blood=new InstancedMesh(red,cellMaterial,traffic.count)
    blood.frustumCulled=false
    scene.add(blood)
  }
  const gases=particles(900,true,gasColors,undefined,true)
  gases.points.renderOrder=1.5
  surface.renderOrder=1
  wall.renderOrder=2
  scene.add(surface,wall,nuclei,gases.points)
  const field=parenchyma()
  scene.add(light,rim,new HemisphereLight(0xffebe4,0xaf8396,1.61))
  const focal=net.joints[net.front]
  const nearest=links.slice().sort((a,b)=>a.a.distanceToSquared(focal)-b.a.distanceToSquared(focal))
  const sites=Array.from({length:airSites.length},(_,i)=>{
    const local=i%4<=1
    const {a,b}=local?nearest[Math.floor(19*scatter(i))]:links[Math.floor(scatter(i)*links.length)]
    return a.clone().lerp(b,seed(i))
  })
  const track=(t:number)=>traffic.track(t)
  function orient(i:number,direction:Vector3,clock:number,stretch:number,selected=false){
    matrix.quaternion.setFromUnitVectors(axis,direction)
    matrix.rotateY(.36*Math.sin(clock+i*3))
    if(!selected)matrix.rotateX(.23*Math.sin(clock*4.3+i*6.72))
    const width=traffic.width(matrix.position)
    matrix.scale.set(width,axialScale(width),width).divideScalar(stretch)
    matrix.updateMatrix()
  }
  function register(sample:ReturnType<typeof track>,state:Vitals,frame:Matrix4,eye:OrthographicCamera):CellFrame {
    const stretch=Math.max(1,frame.getMaxScaleOnAxis()*1e6)
    const local=new Matrix4().multiplyMatrices(eye.matrixWorldInverse,frame)
    const transform=new Matrix4().extractRotation(local)
    transform.setPosition(sample.position.clone().applyMatrix4(transform).negate())
    return {transform,axis:sample.axis,width:sample.width/stretch,length:sample.length/stretch,
      tint:cellColor(state,sample.saturation),wall:wall.geometry,
      neighbors(limit){
        return traffic.neighbors(sample.clock,sample.position,limit).map(({i,position,axis,saturation})=>{
          matrix.position.copy(position)
          orient(i,axis,sample.clock,stretch)
          return {transform:matrix.matrix.clone(),tint:cellColor(state,saturation)}
        })
      }}
  }
  function draw(renderer:WebGLRenderer,out:WebGLRenderTarget|null,state:Vitals,body:OrthographicCamera,frame:Matrix4,inhaled?:Aerosol,
    sample?:ReturnType<typeof track>) {
    const {lung,seconds}=state
    const camera=lens.mount(body,frame,9200)
    const span=camera.top-camera.bottom
    const zoom=1-ease(span,63,292)
    const stretch=frame.getMaxScaleOnAxis()*1e6
    surface.material.uniforms.zoom.value=zoom
    surface.material.uniforms.inhaled.value=!!inhaled
    surface.material.uniforms.range.value=camera.far-camera.near
    surface.material.uniforms.fill.value=Math.max(0,Math.min(1,(stretch-.86)*1.96))
    const oxygen=lung.oxygen,carbon=lung.carbon
    const available=oxygenation(state)
    const center=sample?.position??focal
    range.value=Math.max(32,span*.94)
    front.value=-w.copy(center).applyMatrix4(camera.matrixWorldInverse).z-range.value*.28
    blood.geometry=zoom>.55?close:red
    field.update(1,span*1e-6)
    field.tissue.matrix.identity()
    field.tissue.matrixWorldNeedsUpdate=true
    scene.add(field.tissue)
    wall.material.uniforms.oxygen.value=available
    wall.material.uniforms.zoom.value=zoom
    fog.density=.000046
    const clock=sample?.clock??traffic.phase(state)*.181
    let visible=0
    for(let i=0;i<traffic.count;i++){
      const selected=i===sample?.index
      const saturation=traffic.advance(i,clock,matrix.position,v)
      w.copy(matrix.position).project(camera)
      if(Math.abs(w.x)>1+10/(camera.right-camera.left)||Math.abs(w.y)>1+10/span)continue
      orient(i,v,clock,Math.max(stretch,1),selected)
      blood.setMatrixAt(visible,matrix.matrix)
      blood.setColorAt(visible++,color.lerpColors(dark,bright,available*ease(saturation,.041,.81)))
    }
    blood.count=visible
    blood.instanceMatrix.needsUpdate=true
    if(blood.instanceColor)blood.instanceColor.needsUpdate=true
    gases.begin(out?.height??renderer.domElement.height,renderer.getPixelRatio(),0,18)
    air.begin()
    if(span>344){
      const inverse=attached.frame.clone().invert()
      const visible=ease(span,344,1160)
      airStream(attached,lung,inhaled,(point,size,alpha,kind)=>{
        point.applyMatrix4(inverse)
        if(point.z<Math.min(-1360,-span*1.7))return
        air.add(point,size*1e6,size*1e6/.57,alpha*visible,kind,0)
      })
    }
    const face=camera.getWorldDirection(new Vector3()).negate()
    for(const [i,q] of (inhaled?airSites:sites).entries()) {
      if(q.dot(face)<0) continue
      if(inhaled) {
        const cloud=inhaled.strength[attached.side==='left'?'air.alveoliL':'air.alveoliR']
        if(!(cloud>0))continue
        const drop=suspendedDroplet(q,i,lung.volume,cloud,v)
        air.add(v,drop.diameter,drop.r,drop.opacity,0,0)
        continue
      }
      const gas=i%2?carbon:oxygen
      const phase=fraction(seconds*(.34+seed(i*17)*.31)+scatter(2*i))
      const flux=(i%2?state.measured?.carbon:state.measured?.oxygen)??gas.flux
      const u=flux>0 ? phase : 1-phase
      const strength=Math.min(1,Math.abs(flux)*.43)*Math.sin(phase*Math.PI)**.47
      v.copy(q).setLength(q.length()-14+15*u)
      w.set(Math.sin(6*phase+i),Math.cos(i*24.7+phase*8),Math.sin(i*3.2))
      v.addScaledVector(w,1+2*(1-u))
      const opacity=strength*(i%4<=1?zoom*.34:1)
      const r=liningRadius(v)
      if(v.length()<r)air.add(v,1.24+seed(i),r,opacity,i%2,0)
      else gases.add(v,1.24+seed(i),opacity,i%2)
    }
    gases.end()
    air.resolve(renderer,camera,out)
    renderer.setRenderTarget(out)
    try {renderer.render(scene,camera)} finally {renderer.setRenderTarget(null)}
  }
  return {scene,draw,attach,focal,track,register,field,dispose(){
    field.dispose()
    blood?.dispose()
    nuclei.dispose()
    red.dispose()
    close.dispose()
    cellMaterial.dispose()
    if(!traffic)surface.geometry.dispose()
    surface.material.dispose()
    for(const m of [wall,nuclei]) {m.geometry.dispose();m.material.dispose()}
    gases.dispose()
    air.dispose()
  }}
}
