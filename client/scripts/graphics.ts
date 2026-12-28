import {
  Color, CylinderGeometry, Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, Vector3,
  WebGLRenderer, WebGLRenderTarget,
} from 'three'
import { parcelField, sampleLumen } from '../src/viewer/flow/volume.ts'
import { foregroundLens } from '../src/viewer/atlas/focus.ts'
import { blend } from '../src/viewer/atlas/blend.ts'
import { cellPaint, erythrocyte } from '../src/viewer/flow/erythrocyte.ts'

function checkNearField(renderer:WebGLRenderer,output:WebGLRenderTarget){
  const cell=new Mesh(erythrocyte(),cellPaint(new Color(0x49131b),{value:20},{value:20}))
  const camera=new OrthographicCamera(-4,4,4,-4,.1,32)
  camera.up.set(0,0,1)
  const data=new Uint8Array(output.width*output.height*4)
  function coverage(distance:number){
    camera.position.y=distance
    camera.lookAt(0,0,0)
    renderer.setRenderTarget(output)
    renderer.clear()
    renderer.render(cell,camera)
    renderer.readRenderTargetPixels(output,0,0,output.width,output.height,data)
    let pixels=0
    for(let i=0;i<data.length;i+=4)if(data[i])pixels++
    return pixels
  }
  try{
    renderer.setClearColor(0,0)
    const near=coverage(2),middle=coverage(8),far=coverage(20)
    if(near||middle<.2*far||middle>.8*far||far<.6*output.width*output.height||coverage(8)!==middle)
      throw Error('Red cell coverage is discontinuous at the lens')
  }finally{
    renderer.setRenderTarget(null)
    cell.geometry.dispose()
    cell.material.dispose()
  }
}

function checkBlend(renderer:WebGLRenderer,camera:OrthographicCamera){
  const compositor=blend(renderer),gl=renderer.getContext()
  const sheet=new Mesh(new PlaneGeometry(2,2),new ShaderMaterial({
    vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:`
      void main(){
        gl_FragColor=vec4(.075,.18,.47,1.);
        #include <colorspace_fragment>
      }`,
  }))
  sheet.frustumCulled=false
  function render(out:WebGLRenderTarget|null){
    renderer.setRenderTarget(out)
    renderer.render(sheet,camera)
    renderer.setRenderTarget(null)
    return 'linear' as const
  }
  function read(){
    const pixel=new Uint8Array(4)
    gl.readPixels(1,1,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
    return pixel
  }
  try{
    render(null)
    const direct=read()
    if(direct[0]<70||direct[2]<165)throw Error('Missing display color conversion')
    for(const weight of [.01,.5,.99]){
      compositor.mix(()=>render(null),render,weight)
      if(read().some((v,i)=>Math.abs(v-direct[i])>2))throw Error('Color changed during the scale transition')
    }
  }finally{
    sheet.geometry.dispose()
    sheet.material.dispose()
    compositor.dispose()
  }
}

function checkFocus(renderer:WebGLRenderer,camera:OrthographicCamera,output:WebGLRenderTarget){
  const lens=foregroundLens()
  const sheet=new Mesh(new PlaneGeometry(2,2),new ShaderMaterial({
    vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:`
      void main(){
        float x=floor(gl_FragCoord.x);
        float line=x==32.||x==96.?1.:0.;
        gl_FragColor=vec4(vec3(line),x==96.?1.:0.);
      }`,
  }))
  sheet.frustumCulled=false
  try{
    lens.field.setSize(128,128)
    renderer.setRenderTarget(lens.field)
    renderer.render(sheet,camera)
    lens.resolve(renderer,camera,output)
    const row=new Uint8Array(4*128)
    renderer.readRenderTargetPixels(output,0,64,128,1,row)
    if(row[32*4]!==255||row[31*4]||row[33*4])throw Error('Focal plane lost detail')
    let total=0
    for(let i=84;i<=108;i++)total+=row[i*4]
    if(row[96*4]>=236||row[95*4]===0||Math.abs(255-total)>12)throw Error('Incorrect foreground coverage')
  }finally{
    sheet.geometry.dispose()
    sheet.material.dispose()
    lens.dispose()
  }
}

export function checkLumen(){
  const renderer=new WebGLRenderer({antialias:false})
  const scene=new Scene()
  const camera=new OrthographicCamera(-1,1,1,-1,.1,4.1)
  camera.position.z=2
  const output=new WebGLRenderTarget(96,96)
  const field=parcelField(2,.25)
  const wall=new Mesh(new CylinderGeometry(.18,.18,1,48,1,true),new ShaderMaterial({
    uniforms:field.uniforms,
    vertexShader:'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:sampleLumen+'\nvoid main(){gl_FragColor=vec4(suspended(4.,12.),0.,1.);}',
  }))
  scene.add(wall)
  const data=new Uint8Array(4)
  function sample(z:number,channel=12,amount=1,diameter=.24,product=0){
    field.begin()
    field.add(new Vector3(0,0,z),diameter,.18,amount,product,channel)
    field.resolve(renderer,camera,output)
    renderer.render(scene,camera)
    renderer.readRenderTargetPixels(output,48,48,1,1,data)
    return data[0]
  }
  try{
    renderer.setRenderTarget(output)
    const front=sample(.09)
    const center=sample(0)
    const back=sample(-.09)
    if(!(front>center&&center>back&&back>0))throw Error('Invalid tracer depth attenuation')
    if(sample(0,11)||sample(0,13)||sample(.3)||sample(-.4))throw Error('Tracer leaked through another wall')
    if(sample(0,12,.3)>=center||sample(0,12,1,.004)>=center)throw Error('Unscaled tracer')
    if(sample(0,12,1,.24,1)!==center||data[1]!==255)throw Error('Missing product channel')
    if(sample(0,12,0))throw Error('Tracer survived an empty frame')
    output.setSize(128,128)
    wall.position.x=.44
    field.begin()
    field.add(new Vector3(.44,0,0),.6,.18,1,0,12)
    field.resolve(renderer,camera,output)
    renderer.render(scene,camera)
    const row=new Uint8Array(128*4)
    renderer.readRenderTargetPixels(output,0,64,128,1,row)
    for(let i=0;i<128;i++){
      const radius=Math.abs((i+.5)/64-1-.44)
      if(radius>.18&&row[i*4]||radius<.07&&!row[i*4])throw Error('Tracer escaped the vessel silhouette')
    }
    checkFocus(renderer,camera,output)
    checkBlend(renderer,camera)
    checkNearField(renderer,output)
  }finally{
    renderer.setRenderTarget(null)
    wall.geometry.dispose()
    wall.material.dispose()
    field.dispose()
    output.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
  }
}
