import {
  DirectionalLight, FogExp2, HemisphereLight, InstancedMesh,
  Mesh, PerspectiveCamera, Scene, ShaderMaterial, Vector3,
  type WebGLRenderer,type WebGLRenderTarget,
} from 'three'
import {localCamera,type Mount} from '../micro/registration.ts'
import type { Frame } from '#player'
import type { Transport } from '../../simulation/transport.ts'
import { ease } from '../atlas/journey.ts'
import { density, fraction, particles, scatter, seed, suspension } from '../flow/particles.ts'
import type { VascularModel } from '../flow/routes.ts'
import type { Digestive } from './trace.ts'
import { circulation } from './plexus.ts'
import { foldView,registerVillus } from './site.ts'
import { connections, efflux, effluxCount, uptake, vesselWall } from './return.ts'
import { noise } from '../texture.ts'
import { mucosa } from './mucosa.ts'
import { lining } from './lining.ts'
import { expansion } from './storage.ts'

const point=(x:number,y:number,z:number)=>new Vector3(x,y,z)
export { registerVillus } from './site.ts'

export function villusScene(tract:Digestive,vessels:VascularModel) {
  const tap=registerVillus(tract,vessels)
  const scene=new Scene(),camera=new PerspectiveCamera(34,1,1,14000)
  const fog=scene.fog=new FogExp2(0x290e19,.0011)
  scene.background=fog.color
  const key=new DirectionalLight(0xffebc1,2.27),rim=new DirectionalLight(0xff98a9,3.1)
  key.position.set(-8,11,5)
  rim.position.set(5,9,-4)
  scene.add(key,rim,new HemisphereLight(0xfff1e9,0x87516b,1.13))
  const distance={value:1}
  const device=localCamera(1e-6,false,.002)
  const {attachment}=device
  const {brush,move}=mucosa(scene,distance,lining(tract),attachment)
  const ports=connections(tap)
  const wall=vesselWall(scene,ports.wall,attachment)
  const bed=circulation(scene,tap,ports,attachment)
  const core=tap.lacteal
  const field={value:0}
  const lymph=new Mesh(ports.duct,new ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{distanceToLens:distance,field,...attachment.uniforms},
    vertexShader:`
      ${attachment.common}
      varying vec3 N,P;
      varying float depth;
      void main(){
        P=position;
        N=normalMatrix*normal;
        vec4 p=vec4(P,1.);
        ${attachment.vertex}
        vec4 projected=modelViewMatrix*p;
        depth=-projected.z;
        gl_Position=projectionMatrix*projected;
      }`,
    fragmentShader:noise+`
      varying vec3 N,P;
      varying float depth;
      uniform float distanceToLens,field;
      void main(){
        float alpha=1.-smoothstep(.31,.86,abs(depth-distanceToLens)/field);
        float f=fleck(P*.04),grain=fleck(P*.19);
        float seam=1.-smoothstep(.01,.09,abs(f-.51));
        vec3 n=gradient(normalize(N),grain*.16+seam*.09);
        float key=.54+.39*dot(n,normalize(vec3(-.26,.71,.57)));
        float rim=pow(1.-abs(n.z),1.6);
        vec3 c=mix(vec3(.17,.39,.33),vec3(.62,.83,.65),key+.05*seam);
        c=c*(.8+.28*grain+.06*f)+.28*highlight(n)+.18*rim;
        gl_FragColor=linearToOutputTexel(sRGBTransferEOTF(vec4(c,alpha*(.41+.37*rim))));
      }`,
  }))
  lymph.renderOrder=2
  scene.add(lymph)
  const dots=suspension(165+effluxCount)
  const chyle=particles(298,true,[[1,.95,.63],[.52,.99,.86]],undefined,true)
  dots.points.renderOrder=2
  chyle.points.renderOrder=1
  scene.add(chyle.points)
  scene.add(dots.points)
  const p=new Vector3()
  const length=tap.capillary.getLength()
  function draw(renderer:WebGLRenderer,out:WebGLRenderTarget|null,frame:Frame,s:Transport|{strength:Record<string,number>},phase:number,clock:number,mount?:Mount,gastricMl=0) {
    const w=renderer.domElement.clientWidth,h=renderer.domElement.clientHeight
    const {pose}=frame
    const fat='strength' in s?s.strength.lipid:undefined
    const view=foldView(tap,phase,w/h)
    const {apex,span,brush:close,along:follow,drainage:drain}=view
    const aligned=mount&&device.align(mount.camera,tap,mount.motion)
    if(aligned){
      distance.value=aligned.distance
      field.value=aligned.span
    }else{
      attachment.uniforms.correction.value=0
      const lens=view.lens
      if(fat!=null){
        lens.lerpVectors(point(0,257,0),point(-4,402,12),close)
        lens.lerp(core.getPointAt((1-follow*.29)*(1-drain),p),ease(phase,.516,.558))
      }
      distance.value=.5*span/Math.tan(camera.fov*Math.PI/360)
      field.value=span/pose.zoom
      camera.far=distance.value+8200
      const yaw=pose.yaw-.469+.848*phase-.174*drain,pitch=pose.pitch+.146-.175*close
      camera.position.setFromSphericalCoords(distance.value,Math.PI/2-pitch,yaw).add(lens)
      camera.lookAt(lens)
      camera.zoom=pose.zoom
      camera.setViewOffset(w,h,(pose.panX??0)*h*pose.zoom,(pose.panY??0)*h*pose.zoom,w,h)
      camera.updateProjectionMatrix()
    }
    fog.density=.235/distance.value
    move(expansion('balance' in s?s.balance?.gastricMl??0:gastricMl))
    brush.visible=field.value<654
    bed.update(clock,aligned?.bend)
    dots.begin(out?.height??renderer.domElement.height,renderer.getPixelRatio(),0,18)
    const flux='strength' in s?s.strength.absorption:uptake(tract,s)
    wall(phase,flux)
    chyle.begin(out?.height??renderer.domElement.height,renderer.getPixelRatio(),0,19)
    if(fat!=null&&fat>.00001){
      for(let i=0;i<260;i++){
        const t=fraction(seed(i)+clock*(.23+scatter(i*2+5)*.06))
        const x=scatter(i+16)>.5?1:-1
        const h=312+96*scatter(i*7)
        const u=1-(408-h)/core.getLength()
        if(t<.83)core.getPointAt(u*Math.min(1,(.83-t)/.38),p)
        else tap.collector.getPointAt(t-.83,p).applyMatrix4(tap.local)
        if(t<.45) {
          const f=1-ease(t,0,.45)
          p.lerp(point(88*x,h+12*Math.sin(i),6),f)
        }
        p.x+=Math.cos(i+4*t)*7
        p.z+=5*Math.sin(i)
        chyle.add(aligned?aligned.bend(p):p,3+2.2*scatter(i),density(fat,i)*ease(t,0,.22)*(1-ease(t,.76,1)),Number(t>.45))
      }
    }
    chyle.end()
    if(flux>.001) {
      for(let i=0;i<165;i++) {
        const t=fraction(scatter(3*i)+clock*.68)
        const x=(scatter(i*3+1)-.5)*72
        const at=apex+x/length
        const progress=ease(t,.17,.73)
        tap.capillary.getPointAt(at+Math.max(0,t-.73)*.755,p)
        const z=11+10*(scatter(i+2)-.5)
        p.lerp(point(x+2.3*Math.sin(i+t*13),564-100*t,z),1-progress)
        dots.add(aligned?aligned.bend(p):p,1.1+.96*scatter(i+24),density(flux,i)*ease(t,0,.24)*(1-ease(t,.84,1)))
      }
      efflux(tap,clock,flux,(v,d,w)=>dots.add(aligned?aligned.bend(v):v,d,w))
    }
    dots.end()
    renderer.setRenderTarget(out)
    try {renderer.render(scene,aligned?.camera??camera)} finally {renderer.setRenderTarget(null)}
  }
  return {tract,scene,camera,draw,tap,dispose(){
    scene.traverse(m=>{
      if(m instanceof Mesh) {m.geometry.dispose();m.material.dispose()}
      if(m instanceof InstancedMesh) m.dispose()
    })
    chyle.dispose()
    dots.dispose()
  }}
}
