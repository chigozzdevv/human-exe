import {
  CylinderGeometry, Mesh, OrthographicCamera, Scene, ShaderMaterial, Vector3,
  WebGLRenderer, WebGLRenderTarget,
} from 'three'
import { parcelField, sampleLumen } from '../src/viewer/flow/volume.ts'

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
