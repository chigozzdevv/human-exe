import {
  CatmullRomCurve3, CylinderGeometry, DoubleSide, Group,
  InstancedMesh, Mesh, Object3D, Scene, ShaderMaterial, SphereGeometry, Vector3,
  type OrthographicCamera, type WebGLRenderer, type WebGLRenderTarget,
} from 'three'
import { sheath } from './sheath.ts'
import { circulation } from './bed.ts'
import { channelWall } from './lumen.ts'
import type { Traffic } from './transit.ts'
import type { Use } from '../../simulation/limb.ts'
import type { Matrix4 } from 'three'
import { redCells } from '../flow/cells.ts'
import { fraction, particles, scatter, seed } from '../flow/particles.ts'
import { noise,lobules } from '../texture.ts'
import { microscope } from '../microscope.ts'
import { gasColors } from '../chest/alveolus.ts'
import { ease } from '../atlas/journey.ts'

export { capillaryBed } from './bed.ts'

function fibres(detail:boolean) {
  const g=new CylinderGeometry(1,1,2,detail?38:13,detail?83:41,true)
  const coords=g.attributes.position
  for(let i=0;i<coords.count;i++){
    const h=coords.getY(i)
    coords.setY(i,h*(.167+.833*h**4))
  }
  const material=new ShaderMaterial({
    transparent:true,depthWrite:true,side:DoubleSide,
    uniforms:{energy:{value:0},alpha:{value:1}},
    vertexShader:`
      varying vec3 p,n;
      varying float seed;
      void main() {
        p=(instanceMatrix*vec4(position,1.)).xyz;
        seed=instanceMatrix[3].x*.086+instanceMatrix[3].z*.76;
        vec3 q=vec3(2.*position.x,2.*position.y,2.*position.z);
        float a=sin(p.y*.05+q.z+seed)+.51*cos(p.y*.091+p.z*.1);
        float wave=.45*sin(p.y*.024)+.37*cos(p.y*.09+5.*q.z+seed);
        float range=smoothstep(333.,883.,abs(p.y));
        float bend=range*(12.*sin(p.y*.002)+8.*sin(seed+p.y*.0013));
        p.x+=.56*a+.26*q.x*wave+bend;
        p.z+=wave+.36*q.z*a;
        n=normalMatrix*mat3(instanceMatrix)*vec3(normal.x,.00026*a,normal.z);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:noise+`
      varying vec3 p,n;
      varying float seed;
      uniform float energy,alpha;
      void main(){
        float edge=1.-smoothstep(615.,1834.,length(p.xy*vec2(1.,.45)));
        if(edge*alpha<.003)discard;
        float granule=fleck(p*1.39);
        float tissue=fleck(p*.11);
        float curl=sin(p.y*.036+seed+p.z*.47);
        vec3 fil=vec3(p.x+.37*curl,p.y*.19,p.z);
        float cord=fleck(fil*1.07+vec3(.36*tissue));
        float filament=fleck(vec3(fil.x*3.76,fil.y,fil.z*3.14));
        float u=p.y/2.38+.094*tissue+.087*cord+.034*p.x+.192*curl+.13*seed+.11*granule;
        float fade=1.-smoothstep(.31,.72,fwidth(u));
        float offset=abs(fract(u)-.5);
        float bridge=smoothstep(.054,.121,offset)*(1.-smoothstep(.303,.372,offset));
        float disc=smoothstep(.448,.493,offset);
        float band=(.59-bridge)*(1.-.48*filament);
        float tangent=.21*p.y+.31*tissue;
        float grain=fleck(vec3(p.x*1.43,tangent,p.z*1.47));
        float fibril=pow(1.-abs(.97-1.96*grain),6.);
        vec3 qn=normalize(n);
        float rim=pow(1.-abs(qn.z),1.84);
        vec3 pigment=mix(vec3(.21,.033,.038),vec3(.82,.36,.217),.38*cord+.13*filament+.23*tissue+.13*energy+.16*fibril);
        pigment+=(.084*band-.083*disc+.027*fibril)*fade+.031*sin(seed);
        float hill=(.16*band+.12*disc+.28*fibril)*fade+.47*cord+.36*filament+.53*granule+.39*tissue;
        vec3 normal=gradient(qn,hill);
        float illuminate=dot(normal,normalize(vec3(-.5,.81,.58)));
        float deep=smoothstep(-108.,14.,p.z);
        vec3 tint=pigment*(.64+.39*illuminate)+.12*rim*vec3(.96,.61,.42)+highlight(normal)*.94;
        float cut=smoothstep(14.,24.,abs(p.x));
        float density=mix(.29+.23*rim,.94,cut);
        density*=.69+.31*smoothstep(-60.,-8.,p.z);
        gl_FragColor=vec4(mix(vec3(.088,.025,.048),tint,deep),edge*alpha*density);
      }`,
  })
  const array=new InstancedMesh(g,material,detail?30:214)
  const o=new Object3D()
  let slot=0
  for(let row=0;row<4;row++)for(let i=0;i<61;i++) {
    if((row<3 && i>=25 && i<35)!==detail)continue
    const j=row*61+i
    const width=19.91+scatter(j)*1.31
    const x=(i-29.5)*59+(scatter(13*j)-.5)*1.54,z=-row*54-2.1*scatter(j+21)
    o.position.set(x,0,z)
    o.scale.set(width,4230+170*scatter(j),19.97+seed(j+13)*1.2)
    o.rotation.y=scatter(j)*4.5
    o.updateMatrix()
    array.setMatrixAt(slot++,o.matrix)
  }
  array.material.forceSinglePass=true
  array.frustumCulled=false
  return array
}

function mitochondrion() {
  const geometry=new SphereGeometry(1,25,21)
  const pos=geometry.attributes.position,v=new Vector3()
  for(let i=0;i<pos.count;i++){
    v.fromBufferAttribute(pos,i)
    const r=.91+.106*Math.sin(31*v.y+v.z*2.1+v.x)+.069*Math.cos(16*v.y-3*v.x)
    pos.setXYZ(i,v.x*r+.2*Math.sin(4*v.y),v.y,v.z*r-.12*v.y*v.y)
  }
  geometry.computeVertexNormals()
  return geometry
}

export function mitochondriaSites(count:number,channel:CatmullRomCurve3) {
  return Array.from({length:count},(_,i)=>{
    const g=Math.floor(i/5),j=i%5,side=g%2?1:-1
    const band=(Math.floor(g*.5)+.5)/Math.ceil(count/10)
    const center=Math.round((318*band-159)/2.38+3*scatter(2*g))*2.38
    const y=center+(j===3?1:j===4?-1:0)*2.38+.49*seed(i+11)
    const x=side*(13.7+1.6*scatter(g+24)+[0,2.35,4.94,1,3.34][j])
    const z=1.84+2.88*scatter(g-2)+1.24*seed(i)
    const site=new Vector3(x,y,z)
    let lo=0,hi=1
    for(let k=0;k<15;k++){
      const u=(lo+hi)/2
      if(channel.getPointAt(u).y>y)lo=u
      else hi=u
    }
    return {site,from:channel.getPointAt(lo)}
  })
}

export function fibre() {
  const scene=new Scene(),bundle=new Group(),lens=microscope()
  const bed=circulation()
  const lining=sheath(bed)
  const wall=new Mesh(channelWall(),new ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{extraction:{value:0},alpha:{value:0},zoom:{value:0}},
    vertexShader:`
      varying vec3 p,n;
      void main(){
        p=position;
        n=normalMatrix*normal;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:noise+lobules+`
      varying vec3 p,n;
      uniform float extraction,alpha,zoom;
      void main(){
        float gate=smoothstep(-270.,274.,p.y);
        float a=fleck(p*.48);
        float cell=fleck(p*.1+vec3(.1*a));
        float seam=0.;
        if(zoom>.001){
          vec3 membrane=septa(p*vec3(.105,.034,.119)+.072*cell+.018*a);
          seam=1.-smoothstep(.004,.035,membrane.x);
        }
        vec3 normal=gradient(normalize(n),.38*a+.62*cell+.39*seam);
        float rim=pow(1.-abs(normal.z),2.);
        float light=dot(normal,normalize(vec3(-.4,.61,.57)));
        vec3 tint=mix(vec3(.39,.094,.223),vec3(.91,.174,.107),gate);
        tint=mix(tint,vec3(.93,.47,.36),.13+zoom*.54+.21*cell);
        tint+=.12*(1.-extraction)*(1.-gate);
        vec3 color=tint*(.74+.14*light)+.21*rim+highlight(normal)*.64;
        float depth=mix(1.,.069+.931*smoothstep(-39.,-6.,p.z),zoom);
        float film=min(.96,.82-.63*zoom+.65*rim);
        color+=seam*zoom*vec3(.18,.11,.068);
        gl_FragColor=vec4(color,alpha*depth*min(.97,film+.16*seam*zoom));
      }`,
  }))
  const bands=fibres(true),adjacent=fibres(false)
  const mitochondria=new InstancedMesh(mitochondrion(),new ShaderMaterial({
    uniforms:{power:{value:0}},
    vertexShader:`
      varying vec3 p,n;
      varying float tone;
      void main(){
        p=position;
        tone=fract(abs(instanceMatrix[3].y)*.481);
        vec3 scale=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
        n=normalMatrix*mat3(instanceMatrix)*(normal/(scale*scale));
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.);
      }`,
    fragmentShader:noise+`
      varying vec3 p,n;
      varying float tone;
      uniform float power;
      void main(){
        float grain=fleck(p*5.1);
        float fold=p.y*5.6+.37*p.x+.14*grain+tone+.11*sin(p.x*4.);
        float bands=sin(6.283*fold)*(1.-smoothstep(.29,.7,fwidth(fold)));
        vec3 q=gradient(normalize(n),.16*bands+.35*grain);
        float light=dot(q,normalize(vec3(-.54,.68,.69)));
        float rim=pow(1.-abs(q.z),1.47);
        vec3 color=mix(vec3(.47,.13,.045),vec3(.98,.65,.25),.29*grain+.22*tone+.18*bands+.32*power);
        color*=.78+.27*light+.16*bands;
        color+=.14*rim*vec3(.62,.25,.068)+highlight(q)*.78;
        gl_FragColor=vec4(color,1.);
      }`,
  }),240)
  const blood=redCells(8192),cells=blood.mesh
  const pose=new Object3D(),axis=new Vector3(0,1,0)
  const v=new Vector3(),q=new Vector3()
  const sites=mitochondriaSites(mitochondria.count,bed.core.path)
  for(const [i,{site}] of sites.entries()){
    pose.position.copy(site)
    pose.scale.set(.48+scatter(i)*.23,1.07+.58*seed(i+5),.49)
    const cross=i%5!==0&&i%5!==4
    pose.rotation.set(.34*scatter(i),.31*scatter(i-1),(cross?1.49:.08)+.66*(scatter(i+1)-.5))
    pose.updateMatrix()
    mitochondria.setMatrixAt(i,pose.matrix)
  }
  const gas=particles(sites.length,true,gasColors,undefined,true)
  bundle.add(bands,adjacent,wall,cells,mitochondria,gas.points,lining.nuclei,lining.strands)
  scene.add(bundle)
  cells.renderOrder=1.5
  bands.renderOrder=1
  wall.renderOrder=2
  function draw(renderer:WebGLRenderer,out:WebGLRenderTarget|null,camera:OrthographicCamera,frame:Matrix4,exchange:Use,travel:Traffic) {
    const local=lens.mount(camera,frame,3800)
    if(travel.cells.length>cells.instanceMatrix.count)throw Error('Insufficient red cell capacity')
    const power=Math.min(1,exchange.uptake/2.5)
    const span=local.top-local.bottom
    lining.update(span)
    const zoom=1-ease(span,55,188)
    for(const m of [bands,adjacent]) {
      m.material.uniforms.energy.value=power
      m.material.uniforms.alpha.value=1-ease(span,1050,5050)
    }
    adjacent.visible=local.right-local.left>453
    const turns=travel.clock(exchange)
    cells.count=0
    mitochondria.material.uniforms.power.value=power
    mitochondria.visible=span<1000
    wall.material.uniforms.alpha.value=1-ease(span,5400,7990)
    wall.material.uniforms.zoom.value=zoom
    wall.material.uniforms.extraction.value=exchange.available
    bundle.scale.set(exchange.radius,exchange.length,exchange.radius)
    for(let i=0;i<travel.cells.length;i++){
      const t=travel.position(i,turns)
      const radius=travel.local(i,t,pose.position,v)
      if(!radius)continue
      q.copy(pose.position).multiply(bundle.scale).applyMatrix4(local.matrixWorldInverse)
      if(q.x<local.left-8||q.x>local.right+8||q.y<local.bottom-8||q.y>local.top+8)continue
      const visibility=1-.95*zoom*(1-ease(pose.position.z,-39,-6))
      const yaw=.17+.24*scatter(i)+.54*ease(radius,4,11)
      pose.quaternion.setFromUnitVectors(axis,v)
      pose.rotateY(6.28*seed(i)+.16*Math.sin(.08*pose.position.y+6*seed(i)))
      pose.rotateX(yaw)
      pose.scale.setScalar(1)
      pose.updateMatrix()
      const index=cells.count++
      cells.setMatrixAt(index,pose.matrix)
      const loss=(1-ease(pose.position.y,-233,229))*exchange.available
      blood.set(index,radius,loss,visibility)
    }
    blood.upload()
    gas.begin(renderer.domElement.height,renderer.getPixelRatio(),1.7,16,1-ease(span,357,1390))
    if(span<1390)for(const [i,{from,site}] of sites.entries()) {
      const phase=fraction(scatter(i*3)+exchange.through*(.044+.017*seed(i)))
      const carbon=Math.floor(i/2)%2===0
      const t=carbon?1-phase:phase
      v.lerpVectors(from,site,t)
      q.set(Math.cos(i+t*6),Math.sin(i+8*t),Math.cos(i*1.6+5*t))
      v.addScaledVector(q,.8*Math.sin(t*Math.PI))
      gas.add(v,1.23+seed(i)*.63,Math.sin(phase*Math.PI)**.56*Math.min(1,exchange.uptake*1.8)*(carbon?.8:1),Number(carbon))
    }
    gas.end()
    const was=renderer.autoClear
    renderer.autoClear=false
    renderer.setRenderTarget(out)
    try { renderer.clearDepth();renderer.render(scene,local) }
    finally {renderer.setRenderTarget(null);renderer.autoClear=was}
  }
  return {scene,draw,dispose(){
    lining.dispose()
    gas.dispose()
    for(const m of [bands,adjacent,mitochondria,cells])m.dispose()
    for(const m of [bands,adjacent,wall,mitochondria,cells]){m.geometry.dispose();m.material.dispose()}
  }}
}
