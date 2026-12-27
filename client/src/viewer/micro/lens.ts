import {
  DepthTexture, Mesh, NearestFilter, OrthographicCamera, PlaneGeometry, ShaderMaterial, Vector2, WebGLRenderTarget,
  type PerspectiveCamera,type Scene,type WebGLRenderer,
} from 'three'

const fragment=`
  varying vec2 st;
  uniform sampler2D field,depth;
  uniform vec2 pixel,planes;
  uniform float span,focus,perspective,aperture;
  float distanceAt(vec2 p) {
    float d=texture2D(depth,p).x;
    float z=perspective>.5?planes.x*planes.y/(planes.y-d*(planes.y-planes.x)):mix(planes.x,planes.y,d);
    return (z-focus)/span;
  }
  vec2 whirl(vec2 v) {return mat2(-.737369,.67549,-.67549,-.737369)*v;}
  float noise(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711,.00584))));}
  void main(){
    float z=distanceAt(st);
    float angle=6.2831853*noise(gl_FragCoord.xy);
    vec2 unit=vec2(sin(angle),cos(angle));
    float occ=0.;
    vec2 aspect=vec2(pixel.x/pixel.y,1.);
    vec2 slope=clamp(vec2(dFdx(z),dFdy(z))/pixel.y,vec2(-1.),vec2(1.));
    vec3 center=texture2D(field,st).rgb;
    for(int i=0;i<14;i++){
      float k=(float(i)+.75)/14.;
      float radius=.027*k*k+pixel.y*1.41;
      vec2 delta=radius*unit;
      float h=z-distanceAt(st+delta*aspect);
      float neighbour=h/(radius+.001);
      float weight=1.-smoothstep(.014,.067,h);
      occ+=weight*smoothstep(.11,1.91,neighbour+dot(unit,slope)*.76);
      unit=whirl(unit);
    }
    float coc=aperture*smoothstep(.064,.53,abs(z-.016));
    vec3 total=center;
    float w=1.;
    if(coc>.025){
      float size=clamp(.0067/pixel.y,2.4,9.7)*coc;
      for(int i=0;i<14;i++){
        float r=sqrt((float(i)+.5)/14.);
        vec2 q=st+size*r*unit*pixel;
        float d=distanceAt(q);
        float ak=1.-.87*smoothstep(.092,.245,abs(d-z));
        total+=texture2D(field,q).rgb*ak;
        w+=ak;
        unit=whirl(unit);
      }
    }
    vec3 color=total/w;
    color*=1.-.65*smoothstep(.15,6.7,occ)*(1.-.32*coc);
    float r=dot(st-.5,st-.5);
    color*=1.-.52*r;
    color=pow(max(vec3(0.),color),vec3(1.043));
    color=1.23*color/(1.+.316*color);
    gl_FragColor=vec4(color,1.);
    #include <colorspace_fragment>
  }
`

function optics() {
  const texture=new DepthTexture(2,2)
  texture.magFilter=texture.minFilter=NearestFilter
  const target=new WebGLRenderTarget(2,2,{depthBuffer:true,depthTexture:texture})
  const screen=new OrthographicCamera()
  const uniforms={field:{value:target.texture},depth:{value:texture},pixel:{value:new Vector2()},planes:{value:new Vector2()},
    span:{value:1},focus:{value:1},perspective:{value:0},aperture:{value:1}}
  const material=new ShaderMaterial({
    vertexShader:'varying vec2 st; void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:fragment,uniforms,depthWrite:false,depthTest:false,
  })
  const plane=new Mesh(new PlaneGeometry(2,2),material)
  plane.frustumCulled=false
  function draw(renderer:WebGLRenderer,out:WebGLRenderTarget|null,scene:Scene,
    camera:OrthographicCamera|PerspectiveCamera,span:number,focus:number,aperture=1){
    const w=out?.width??renderer.domElement.width,h=out?.height??renderer.domElement.height
    target.setSize(w,h)
    uniforms.pixel.value.set(1/w,1/h)
    uniforms.planes.value.set(camera.near,camera.far)
    uniforms.span.value=span
    uniforms.focus.value=focus
    uniforms.aperture.value=aperture
    uniforms.perspective.value=Number(!(camera instanceof OrthographicCamera))
    try{
      renderer.setRenderTarget(target)
      renderer.render(scene,camera)
      renderer.setRenderTarget(out)
      renderer.render(plane,screen)
    }finally{renderer.setRenderTarget(null)}
  }
  function prepare(renderer:WebGLRenderer){
    renderer.initRenderTarget(target)
    return {scene:plane,camera:screen}
  }
  return {draw,prepare,dispose(){texture.dispose();target.dispose();material.dispose();plane.geometry.dispose()}}
}

type Lens=ReturnType<typeof optics>&{users:number}

const shared=new WeakMap<WebGLRenderer,Lens>()

export function objective() {
  let active:WebGLRenderer|undefined,lens:Lens|undefined
  function dispose(){
    if(active&&lens&&--lens.users===0){
      shared.delete(active)
      lens.dispose()
    }
    active=undefined
    lens=undefined
  }
  function acquire(renderer:WebGLRenderer){
    if(renderer!==active||!lens){
      dispose()
      lens=shared.get(renderer)
      if(!lens){
        lens={...optics(),users:0}
        shared.set(renderer,lens)
      }
      active=renderer
      lens.users++
    }
    return lens
  }
  function draw(...args:Parameters<Lens['draw']>){
    acquire(args[0]).draw(...args)
  }
  return {draw,dispose,prepare:(renderer:WebGLRenderer)=>acquire(renderer).prepare(renderer)}
}
