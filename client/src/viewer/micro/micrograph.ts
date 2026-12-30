import {
  DataTexture,DoubleSide,LinearFilter,LinearMipmapLinearFilter,Mesh,PlaneGeometry,RGBAFormat,ShaderMaterial,Vector3,
} from 'three'
import type { GLTFParser } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { CorticalTarget } from '../../simulation/molecular/library.ts'
import { ease } from '../atlas/journey.ts'
import type { Slide } from './slide.ts'

type Section={start:number[],pitch:number[],side:number,bufferView:number,sha256:string}
type Layers=Record<Exclude<CorticalTarget,'terminal'>,Section>
// In the rear view the section's X axis is reversed, with the labelled cell below the membrane.
function membraneRoll(pixels:Uint8Array,side:number){
  const center=side/2,radius=Math.floor(side/10)
  let dx=0,dy=0
  for(let y=Math.floor(center-radius);y<center+radius;y++)for(let x=Math.floor(center-radius);x<center+radius;x++){
    const u=(x+.5-center)/radius,v=(y+.5-center)/radius
    const weight=1-u*u-v*v
    if(weight<=0)continue
    const i=(y*side+x)*4
    const mass=(pixels[i+2]-pixels[i+1])*weight*weight
    dx+=u*mass
    dy+=v*mass
  }
  return Math.hypot(dx,dy)>1?Math.atan2(-dx,-dy):0
}

export async function micrographs(parser:GLTFParser,anchor:number[],layers:Layers){
  async function read(layer:Section){
    const {start,pitch,side,bufferView,sha256}=layer
    const raw=new Uint8Array(await parser.getDependency('bufferView',bufferView))
    if(raw.length!==side*side*2||pitch.join()!=='4,4,33'||!sha256)throw Error('Invalid H01 micrograph')
    const pixels=new Uint8Array(side*side*4)
    for(let i=0;i<side*side;i++){
      pixels[i*4]=raw[i*2]
      pixels[i*4+1]=raw[i*2+1]===128?255:0
      pixels[i*4+2]=raw[i*2+1]===255?255:0
      pixels[i*4+3]=255
    }
    const texture=new DataTexture(pixels,side,side,RGBAFormat)
    texture.magFilter=LinearFilter
    texture.minFilter=LinearMipmapLinearFilter
    texture.generateMipmaps=true
    texture.needsUpdate=true
    const center=new Vector3().fromArray(start.map((n,i)=>((n+(i===2?.5:side*.5))*pitch[i]-anchor[i])*.001))
    return {texture,center,width:side*pitch[0]*.001,sha256,roll:membraneRoll(pixels,side)}
  }
  const [inhibitory,excitatory,neuron]=await Promise.all([read(layers.inhibitory),read(layers.excitatory),read(layers.neuron)])
  return {inhibitory,excitatory,neuron}
}

export function sections(s:Slide,images:Awaited<ReturnType<typeof micrographs>>){
  const gain={value:0}
  const original={value:false}
  const source={value:images.neuron.texture}
  const surface=new ShaderMaterial({
    transparent:true,depthTest:false,depthWrite:true,side:DoubleSide,
    uniforms:{gain,source,original},
    vertexShader:`
      varying vec2 st;
      void main(){
        st=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader:`
      uniform sampler2D source;
      uniform float gain;
      uniform bool original;
      varying vec2 st;
      void main(){
        float radius=length(st-.5);
        float cover=(1.-smoothstep(.365,.49,radius))*gain;
        if(cover<.001)discard;
        vec3 section=texture2D(source,st).rgb;
        float pitch=length(fwidth(st)*vec2(textureSize(source,0)));
        float enlarged=original?0.:1.-smoothstep(.24,1.25,pitch);
        float local=textureLod(source,st,1.75).r;
        float gray=smoothstep(.025,.967,mix(section.r,local,.78*enlarged));
        vec3 surrounding=vec3(.228,.304,.393);
        vec3 dye=mix(surrounding,vec3(.202,.733,.719),section.g);
        dye=mix(dye,vec3(.932,.48,.26),section.b);
        vec3 signal=(.009+.89*gray*gray)*dye+vec3(.021,.038,.061)*gray;
        signal+=vec3(.2,.147,.116)*pow(gray,6.);
        gl_FragColor=vec4(signal,cover);
        #include <colorspace_fragment>
      }
    `,
  })
  surface.forceSinglePass=true
  const mesh=new Mesh(new PlaneGeometry(),surface)
  mesh.visible=false
  mesh.renderOrder=10
  s.scene.add(mesh)
  function update(target?:CorticalTarget,phase=0,inspecting=false){
    original.value=inspecting
    gain.value=target?ease(phase,.684,.916):0
    mesh.visible=gain.value>0
    if(!target||!mesh.visible)return
    const plane=images[target==='terminal'?'inhibitory':target]
    mesh.position.copy(plane.center)
    mesh.scale.setScalar(plane.width)
    source.value=plane.texture
  }
  return {update,dispose(){mesh.geometry.dispose();surface.dispose()}}
}
