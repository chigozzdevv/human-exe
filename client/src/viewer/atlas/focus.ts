import { Mesh,PlaneGeometry,ShaderMaterial,Vector2,WebGLRenderTarget,type OrthographicCamera,type WebGLRenderer } from 'three'

// The tissue pass stores the distance blur in alpha and preserves vessel depth.
export function foregroundLens(){
  const field=new WebGLRenderTarget(1,1,{depthBuffer:false})
  const row=field.clone()
  const weights=new Float32Array(5)
  const uniforms={image:{value:field.texture},delta:{value:new Vector2()},finalPass:{value:false},weights:{value:weights}}
  const screen=new Mesh(new PlaneGeometry(2,2),new ShaderMaterial({
    depthWrite:false,depthTest:false,uniforms,
    vertexShader:'varying vec2 p;void main(){p=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:`
      varying vec2 p;
      uniform sampler2D image;
      uniform vec2 delta;
      uniform bool finalPass;
      uniform float weights[5];
      void main(){
        vec4 c=texture2D(image,p);
        vec3 rgb=c.rgb;
        float coverage=weights[0]*c.a;
        for(int i=1;i<=4;i++){
          float w=weights[i];
          vec4 a=texture2D(image,p-delta*float(i));
          vec4 b=texture2D(image,p+delta*float(i));
          rgb+=w*((a.rgb-c.rgb)*max(c.a,a.a)+(b.rgb-c.rgb)*max(c.a,b.a));
          coverage+=w*(a.a+b.a);
        }
        gl_FragColor=vec4(rgb,finalPass?1.:coverage);
      }`,
  }))
  screen.frustumCulled=false
  function resolve(renderer:WebGLRenderer,camera:OrthographicCamera,out:WebGLRenderTarget|null){
    const {width,height}=field
    const sigma=1.96
    const spacing=Math.max(1,Math.min(3.15,height/570))
    let sum=0
    for(let i=0;i<weights.length;i++){
      weights[i]=Math.exp(-.5*(i/sigma)**2)
      sum+=weights[i]*(i?2:1)
    }
    for(let i=0;i<weights.length;i++)weights[i]/=sum
    row.setSize(width,height)
    uniforms.image.value=field.texture
    uniforms.delta.value.set(spacing/width,0)
    uniforms.finalPass.value=false
    renderer.setRenderTarget(row)
    renderer.render(screen,camera)
    uniforms.image.value=row.texture
    uniforms.delta.value.set(0,spacing/height)
    uniforms.finalPass.value=true
    renderer.setRenderTarget(out)
    renderer.render(screen,camera)
  }
  function dispose(){
    field.dispose()
    row.dispose()
    screen.geometry.dispose()
    screen.material.dispose()
  }
  return {field,resolve,dispose}
}
