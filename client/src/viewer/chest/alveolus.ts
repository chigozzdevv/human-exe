import {
  BufferGeometry, Color, DirectionalLight, DoubleSide, FogExp2, HemisphereLight, InstancedMesh,
  FrontSide, Mesh, MeshStandardMaterial, Object3D, Scene, ShaderMaterial, SphereGeometry, Vector3,
  type Matrix4, type OrthographicCamera, type WebGLRenderer, type WebGLRenderTarget,
} from 'three'
import type { Vitals } from '../../simulation/vitals.ts'
import { airStream,type Aerosol } from './aerosol.ts'
import { microscope } from '../microscope.ts'
import { ease } from '../atlas/journey.ts'
import { fraction, particles, scatter, seed } from '../flow/particles.ts'
import { erythrocyte } from '../flow/erythrocyte.ts'
import { plexus } from './plexus.ts'
import { microscopicWall,redCells } from './passage.ts'
import type { Chest } from './fit.ts'
import { noise,lobules } from '../texture.ts'
import { parenchyma } from './parenchyma.ts'

export const gasColors=[[.37,.88,.99],[1,.48,.19]]
const dark=new Color(0x831129),bright=new Color(0xec3525)

function tissue(wall=false) {
  const mat=new ShaderMaterial({
    transparent:true,depthWrite:true,side:wall?FrontSide:DoubleSide,
    uniforms:{fill:{value:.4},oxygen:{value:1},zoom:{value:0},vascular:{value:wall?1:0}},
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
          color=mix(perfusion,vec3(.79,.39,.33),.15+rim*.47+.28*layer);
          color*=.48+light*.36+layer*.63;
          color+=vec3(.32,.14,.107)*rim+highlight(norm)*.68;
          alpha=mix(.71+.24*rim,.092+.68*rim+.037*grain,zoom);
        } else {
          float front=1.-smoothstep(-17.,279.,-pos.z);
          float fold=fleck(pos*.019);
          float textureSize=.067+.018*zoom;
          vec3 plate=septa(pos*textureSize+.053*f+.18*fold);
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
          alpha=.82+.11*rim+.05*grain;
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
  const surface=new Mesh(new BufferGeometry(),tissue())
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
  const wall=new Mesh(new BufferGeometry(),tissue(true))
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
  const red=erythrocyte(18)
  const cellMaterial=new MeshStandardMaterial({roughness:.33,side:DoubleSide,emissive:0x26040a})
  let blood:InstancedMesh
  let traffic:ReturnType<typeof redCells>,attached:Chest['sides'][number]
  function attach(unit:Chest['sides'][number],fluid:BufferGeometry) {
    if(surface.geometry===unit.duct.local)return
    if(!traffic)surface.geometry.dispose()
    surface.geometry=unit.duct.local
    wall.geometry.dispose()
    wall.geometry=microscopicWall(unit.region,fluid)
    traffic=redCells(unit)
    attached=unit
    if(blood){scene.remove(blood);blood.dispose()}
    blood=new InstancedMesh(red,cellMaterial,traffic.count)
    blood.frustumCulled=false
    scene.add(blood)
  }
  const gases=particles(1040,false,gasColors)
  const aerosol=particles(1040,false)
  surface.renderOrder=1
  wall.renderOrder=2
  scene.add(surface,wall,nuclei,gases.points,aerosol.points)
  const field=parenchyma()
  scene.add(light,rim,new HemisphereLight(0xffebe4,0xaf8396,1.61))
  const focal=net.joints[net.front]
  const nearest=links.slice().sort((a,b)=>a.a.distanceToSquared(focal)-b.a.distanceToSquared(focal))
  const sites=Array.from({length:900},(_,i)=>{
    const local=i%4<=1
    const {a,b}=local?nearest[Math.floor(19*scatter(i))]:links[Math.floor(scatter(i)*links.length)]
    return a.clone().lerp(b,seed(i))
  })
  function draw(renderer:WebGLRenderer,out:WebGLRenderTarget|null,state:Vitals,body:OrthographicCamera,frame:Matrix4,inhaled?:Aerosol) {
    const {lung,seconds}=state
    const camera=lens.mount(body,frame,9200)
    const span=camera.top-camera.bottom
    const zoom=1-ease(span,63,292)
    const stretch=frame.getMaxScaleOnAxis()*1e6
    surface.material.uniforms.zoom.value=zoom
    surface.material.uniforms.fill.value=Math.max(0,Math.min(1,(stretch-.86)*1.96))
    const oxygen=lung.oxygen,carbon=lung.carbon
    const available=Math.max(0,Math.min(1,state.measured?(state.measured.saturation-.74)/.24:(oxygen.capillary-.125)/.072))
    field.update(1,span*1e-6)
    field.tissue.matrix.identity()
    field.tissue.matrixWorldNeedsUpdate=true
    scene.add(field.tissue)
    wall.material.uniforms.oxygen.value=available
    wall.material.uniforms.zoom.value=zoom
    fog.density=.000046
    const clock=traffic.phase(state)*.181
    let visible=0
    for(let i=0;i<traffic.count;i++){
      const saturation=traffic.advance(i,clock,matrix.position,v)
      w.copy(matrix.position).project(camera)
      if(Math.abs(w.x)>1+10/(camera.right-camera.left)||Math.abs(w.y)>1+10/span)continue
      matrix.quaternion.setFromUnitVectors(axis,v)
      matrix.rotateY(.36*Math.sin(seconds+i*3))
      matrix.rotateX(.23*Math.sin(clock*4.3+i*6.72))
      const width=traffic.width(matrix.position)/Math.max(stretch,1)
      matrix.scale.set(width,1.18/Math.max(stretch,1),width)
      matrix.updateMatrix()
      blood.setMatrixAt(visible,matrix.matrix)
      blood.setColorAt(visible++,color.lerpColors(dark,bright,available*ease(saturation,.041,.81)))
    }
    blood.count=visible
    blood.instanceMatrix.needsUpdate=true
    if(blood.instanceColor)blood.instanceColor.needsUpdate=true
    gases.begin(renderer.domElement.height,renderer.getPixelRatio(),2.2,18)
    aerosol.begin(renderer.domElement.height,renderer.getPixelRatio(),2.7,17)
    if(span>344){
      const inverse=attached.frame.clone().invert()
      const visible=ease(span,344,1160)
      airStream(attached,lung,inhaled,(point,size,alpha,kind)=>{
        point.applyMatrix4(inverse)
        if(point.z<Math.min(-1360,-span*1.7))return
        const layer=inhaled?aerosol:gases
        layer.add(point,size*1e6,alpha*visible,kind)
      })
    }
    const face=camera.getWorldDirection(new Vector3()).negate()
    for(const [i,q] of sites.entries()) {
      if(q.dot(face)<0) continue
      if(inhaled) {
        const cloud=inhaled.strength[attached.side==='left'?'air.alveoliL':'air.alveoliR']
        if(!(cloud>0))continue
        const u=fraction(seed(i)+lung.volume*.00066)
        v.copy(q).setLength(q.length()-5-21*(1-u)**2)
        w.set(Math.cos(i*1.34+u*8),Math.sin(u*4+i),Math.sin(i+u*8))
        v.addScaledVector(w,1.6)
        aerosol.add(v,1.25+scatter(i),cloud**.61*(.46+scatter(i+48))*(i%4<=1?zoom*.81:1))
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
      gases.add(v,1.24+seed(i),strength*(i%4<=1?zoom*.34:1),i%2)
    }
    gases.end()
    aerosol.end()
    renderer.setRenderTarget(out)
    try {renderer.render(scene,camera)} finally {renderer.setRenderTarget(null)}
  }
  return {scene,draw,attach,focal,field,dispose(){
    field.dispose()
    blood?.dispose()
    nuclei.dispose()
    red.dispose()
    cellMaterial.dispose()
    if(!traffic)surface.geometry.dispose()
    surface.material.dispose()
    for(const m of [wall,nuclei]) {m.geometry.dispose();m.material.dispose()}
    gases.dispose()
    aerosol.dispose()
  }}
}
