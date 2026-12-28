import {
  BufferAttribute, BufferGeometry, Color, DepthTexture, NearestFilter, NoBlending,
  Points, ShaderMaterial, WebGLRenderTarget, type OrthographicCamera, type Vector3, type WebGLRenderer,
} from 'three'
// A parcel contributes only at the matching vessel surface and within the depth of its lumen.
export const sampleLumen=`
  uniform bool hasParcels;
  uniform sampler2D parcelField,parcelDepth;
  uniform float radiusLimit;
  vec2 suspended(float range,float channel){
    if(!hasParcels||channel<0.)return vec2(0.);
    ivec2 at=ivec2(gl_FragCoord.xy);
    vec4 s=texelFetch(parcelField,at,0);
    if(abs(s.a*255.-channel-1.)>.25||s.r==0.)return vec2(0.);
    float r=max(.0000001,s.b*s.b*radiusLimit);
    float depth=(texelFetch(parcelDepth,at,0).r-gl_FragCoord.z)*range/r;
    if(depth<0.||depth>2.5)return vec2(0.);
    return vec2(s.r*exp(-.28*depth)*(1.-smoothstep(1.72,2.5,depth)),s.g);
  }`

export function parcelField(capacity:number,radius=.032){
  const target=new WebGLRenderTarget(1,1,{minFilter:NearestFilter,magFilter:NearestFilter})
  target.depthTexture=new DepthTexture(1,1)
  target.depthTexture.minFilter=target.depthTexture.magFilter=NearestFilter
  const uniforms={radiusLimit:{value:radius},parcelField:{value:target.texture},parcelDepth:{value:target.depthTexture},hasParcels:{value:false}}
  const positions=new BufferAttribute(new Float32Array(3*capacity),3)
  const style=new BufferAttribute(new Float32Array(4*capacity),4)
  const geometry=new BufferGeometry()
  const widths=new BufferAttribute(new Float32Array(capacity),1)
  geometry.setAttribute('diameter',widths)
  geometry.setAttribute('position',positions)
  geometry.setAttribute('parcel',style)
  const pixels={value:0}
  const material=new ShaderMaterial({
    depthTest:true,depthWrite:true,blending:NoBlending,uniforms:{pixels},
    vertexShader:`
      uniform float pixels;
      attribute vec4 parcel;
      attribute float diameter;
      varying vec4 signal;
      void main(){
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        float d=diameter*pixels;
        gl_PointSize=clamp(d,1.,64.);
        signal=vec4(parcel.y*min(1.,d*d),parcel.z,parcel.x,(parcel.w+1.)/255.);
      }`,
    fragmentShader:`
      varying vec4 signal;
      void main(){
        vec2 p=2.*gl_PointCoord-1.;
        float coverage=1.-dot(p,p);
        if(coverage<=0.)discard;
        float density=signal.x*coverage*coverage;
        if(density<.002)discard;
        gl_FragColor=vec4(density,signal.yzw);
      }`,
  })
  const cloud=new Points(geometry,material)
  cloud.frustumCulled=false
  const clearColor=new Color()
  let n=0
  function begin(){
    uniforms.hasParcels.value=false
    n=0
  }
  function add(p:Vector3,diameter:number,reach:number,strength:number,product:number,index:number){
    if(strength<.002||diameter<=0||reach<=0)return
    if(n>=capacity||index<0||index>=255)throw RangeError('Parcel field capacity exceeded')
    positions.setXYZ(n,p.x,p.y,p.z)
    widths.setX(n,diameter)
    style.setXYZW(n++,Math.sqrt(Math.min(1,reach/radius)),strength,product,index)
  }
  function resolve(renderer:WebGLRenderer,camera:OrthographicCamera,out:WebGLRenderTarget|null){
    if(!n)return
    const h=out?.height??renderer.domElement.height
    pixels.value=h/(camera.top-camera.bottom)
    geometry.setDrawRange(0,n)
    for(const attribute of [positions,widths,style]){
      attribute.clearUpdateRanges()
      attribute.addUpdateRange(0,n*attribute.itemSize)
      attribute.needsUpdate=true
    }
    target.setSize(out?.width??renderer.domElement.width,h)
    const previous=renderer.getRenderTarget()
    renderer.getClearColor(clearColor)
    const alpha=renderer.getClearAlpha(),clear=renderer.autoClear
    try{
      renderer.autoClear=false
      renderer.setRenderTarget(target)
      renderer.setClearColor(0,0)
      renderer.clear()
      renderer.render(cloud,camera)
      uniforms.hasParcels.value=true
    }finally{
      renderer.setClearColor(clearColor,alpha)
      renderer.setRenderTarget(previous)
      renderer.autoClear=clear
    }
  }
  return {uniforms,begin,add,resolve,dispose(){geometry.dispose();material.dispose();target.dispose()}}
}
