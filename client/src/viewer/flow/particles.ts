import { BufferAttribute, BufferGeometry, Points, ShaderMaterial, Vector3 } from 'three'
import type { RespiratoryPose } from '../heart/motion.ts'

export const fraction = (x:number) => x-Math.floor(x)
export const seed = (i:number) => fraction((i+1)*.61803398875)
export function scatter(index:number) {
  const x=Math.sin(127.1*index+311.7)*43758.5453123
  return x-Math.floor(x)
}

export function attenuation(level:number){
  return -Math.expm1(-2.8*Math.max(0,level))
}

// Share the optical signal between occupancy and opacity without changing its expected weight.
export function density(strength:number,id:number){
  if(strength<=0||strength>=1)return strength>0?1:0
  const fill=Math.sqrt(strength),width=Math.min(.075,fill,1-fill)
  const t=Math.min(1,Math.max(0,.5+.5*(fill-seed(id+361))/width))
  return fill*t*t*(3-2*t)
}

export function sampleSolute(parent:number,product:number,id:number){
  const total=parent+product
  return {weight:density(attenuation(total),id),violet:Number(scatter(id+907)*total<product)}
}

export function particles(capacity:number, depthTest=true,
  colors=[[1,.64,.035],[.46,.53,1]],motion?:RespiratoryPose,physical=false) {
  const posed=new Vector3()
  const geometry = new BufferGeometry()
  const position = new BufferAttribute(new Float32Array(capacity*3),3)
  const style = new BufferAttribute(new Float32Array(capacity*3),3)
  geometry.setAttribute('position',position)
  geometry.setAttribute('appearance',style)
  const material = new ShaderMaterial({
    transparent:true, depthTest, depthWrite:false,defines:physical?{SUSPENSION:1}:{},
    uniforms:{ primary:{value:colors[0]},secondary:{value:colors[1]},pixels:{value:1}, floorSize:{value:1}, maxSize:{value:40} },
    vertexShader:`
      attribute vec3 appearance;
      varying vec2 light;
      uniform float pixels, floorSize, maxSize;
      void main() {
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        float size=appearance.x*pixels*projectionMatrix[1][1]/max(.01,gl_Position.w);
        light=appearance.yz;
        #ifdef SUSPENSION
          gl_PointSize=clamp(size,1.,maxSize);
          light.x*=min(1.,size*size);
        #else
          gl_PointSize=clamp(size,floorSize,maxSize);
        #endif
      }`,
    fragmentShader:`
      uniform vec3 primary,secondary;
      varying vec2 light;
      void main() {
        vec2 p=2.*gl_PointCoord-1.;
        float r=length(p);
        if(r>1.) discard;
        vec3 dye=mix(primary,secondary,light.y);
        #ifdef SUSPENSION
        float coverage=1.-r*r;
        vec3 ink=dye*(.77+.21*coverage+.09*dot(p,vec2(-.57,-.82)));
        gl_FragColor=linearToOutputTexel(sRGBTransferEOTF(vec4(ink,min(.88,light.x*coverage))));
        #else
        float core=1.-smoothstep(.29,.41,r);
        vec3 ink=mix(dye,vec3(1.,.99,.87),core*(1.-smoothstep(.05,.38,length(p+.067))));
        gl_FragColor=linearToOutputTexel(sRGBTransferEOTF(vec4(ink,min(1.,light.x*(core+.53*exp(-4.6*r*r)))*(1.-smoothstep(.76,1.,r)))));
        #endif
      }`,
  })
  const points = new Points(geometry,material)
  points.frustumCulled=false
  points.renderOrder=12
  let n=0, alpha=1
  function begin(height:number, ratio:number, min=9, max=40, opacity=1) {
    alpha=opacity
    n=0
    material.uniforms.pixels.value=height/2
    material.uniforms.floorSize.value=min*ratio
    material.uniforms.maxSize.value=max*ratio
  }
  function add(p:Vector3, diameter:number, strength:number, product=0) {
    if (alpha<=0||strength<=.002) return
    if(n===capacity)throw RangeError('Flow marker capacity exceeded')
    const q=motion?motion.point(p,posed):p
    position.setXYZ(n,q.x,q.y,q.z)
    style.setXYZ(n++,diameter,strength*alpha,product)
  }
  function end() {
    geometry.setDrawRange(0,n)
    points.visible=n>0
    if(!n)return
    for(const attribute of [position,style]){
      attribute.clearUpdateRanges()
      attribute.addUpdateRange(0,n*attribute.itemSize)
      attribute.needsUpdate=true
    }
  }
  return {points,begin,add,end,dispose(){ geometry.dispose(); material.dispose() }}
}

export function suspension(capacity:number,motion?:RespiratoryPose) {
  return particles(capacity,true,[[.988,.708,.363],[.696,.579,.962]],motion,true)
}
