import { FramebufferTexture, Mesh, OrthographicCamera, PlaneGeometry, ShaderMaterial, WebGLRenderTarget, type WebGLRenderer } from 'three'

export function blend(renderer:WebGLRenderer) {
  const layers = [new WebGLRenderTarget(2,2)]
  let active=0
  const camera = new OrthographicCamera()
  const uniforms = { aspect:{value:1}, focus:{value:false}, linear:{value:false}, image: {value: layers[0].texture}, opacity: {value:1} }
  const quad = new Mesh(new PlaneGeometry(2,2),new ShaderMaterial({
    uniforms,transparent:true,depthTest:false,depthWrite:false,
    vertexShader:'varying vec2 st; void main(){ st=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader:`varying vec2 st; uniform sampler2D image; uniform float opacity,aspect; uniform bool linear,focus;
      void main(){
        vec4 pixel=texture2D(image,st);
        float alpha=opacity;
        if(focus){
          vec2 position=(st-.5)*vec2(aspect,1.)/sqrt(aspect);
          float radial=1.-smoothstep(.065,.59,length(position));
          alpha=opacity+(radial-.5)*.36*sin(3.14159265*opacity);
        }
        gl_FragColor=vec4(linear?linearToOutputTexel(pixel).rgb:pixel.rgb,alpha);
      }`,
  }))
  quad.frustumCulled = false
  function overlay(mesh: typeof quad, target: WebGLRenderTarget | null) {
    const was = renderer.autoClear
    renderer.setRenderTarget(target)
    renderer.autoClear=false
    try { renderer.render(mesh,camera) }
    finally { renderer.setRenderTarget(null); renderer.autoClear=was }
  }
  function mix(primary: () => void,secondary: (target: WebGLRenderTarget | null) => void|'linear',weight: number,linear=false,focus=false) {
    if (weight<=0) return primary()
    if (weight>=1) { secondary(null); return }
    // The primary view may itself blend two scales before this layer is composited.
    const layer=layers[active]??=new WebGLRenderTarget(2,2)
    const previous=renderer.getRenderTarget()
    active++
    try{
      layer.setSize(renderer.domElement.width,renderer.domElement.height)
      const space=secondary(layer)
      primary()
      uniforms.image.value=layer.texture
      uniforms.linear.value=linear||space==='linear'
      uniforms.opacity.value=weight
      uniforms.aspect.value=layer.width/layer.height
      uniforms.focus.value=focus
      overlay(quad,null)
    }finally{
      active--
      if(renderer.getRenderTarget()!==previous)renderer.setRenderTarget(previous)
    }
  }
  let frame:FramebufferTexture|undefined
  // The atlas can composite several nested tissue views into one camera frame.
  function move(primary:()=>void,secondary:()=>void,weight:number){
    if(weight<=0)return primary()
    if(weight>=1)return secondary()
    primary()
    const {width,height}=renderer.domElement
    if(!frame||frame.image.width!==width||frame.image.height!==height){
      frame?.dispose()
      frame=new FramebufferTexture(width,height)
    }
    renderer.setRenderTarget(null)
    renderer.copyFramebufferToTexture(frame)
    secondary()
    uniforms.image.value=frame
    uniforms.linear.value=false
    uniforms.focus.value=false
    uniforms.opacity.value=1-weight
    overlay(quad,null)
  }
  function dispose() {
    frame?.dispose()
    for(const layer of layers)layer.dispose()
    quad.geometry.dispose()
    quad.material.dispose()
  }
  function prepare() {
    renderer.initRenderTarget(layers[0])
    return {scene:quad,camera}
  }
  return {mix, move, prepare, dispose}
}
