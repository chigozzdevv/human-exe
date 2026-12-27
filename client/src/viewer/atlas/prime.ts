import { Vector4,WebGLRenderTarget,type Camera,type Object3D,type WebGLRenderer } from 'three'

type Pass='display'|'linear'|'both'

export function prime(renderer:WebGLRenderer,scene:Object3D,camera:Camera,pass:Pass='display') {
  const original=renderer.getRenderTarget()
  const previous=renderer.getScissorTest()
  const region=renderer.getScissor(new Vector4())
  const target=pass==='display'?undefined:new WebGLRenderTarget(2,2)
  const culled:Object3D[]=[],hidden:Object3D[]=[]
  scene.traverse(object=>{
    if(object.frustumCulled){
      object.frustumCulled=false
      culled.push(object)
    }
    if(!object.visible){
      object.visible=true
      hidden.push(object)
    }
  })
  try {
    // The microscope shades linear color before the final display transform.
    if(target){
      target.scissorTest=true
      target.scissor.set(0,0,0,0)
      renderer.setRenderTarget(target)
      renderer.render(scene,camera)
    }
    if(pass!=='linear'){
      renderer.setRenderTarget(null)
      renderer.setScissorTest(true)
      renderer.setScissor(0,0,0,0)
      renderer.render(scene,camera)
    }
  } finally {
    renderer.setScissor(region)
    renderer.setScissorTest(previous)
    renderer.setRenderTarget(original)
    target?.dispose()
    for(const object of culled)object.frustumCulled=true
    for(const object of hidden)object.visible=false
  }
}

type Stage={scene:Object3D,camera?:Camera}
export type Prepare=[Pass,()=>Stage|undefined]

export async function warmup(renderer:WebGLRenderer,camera:Camera,required:()=>boolean,stages:Prepare[]){
  for(const [pass,build]of stages){
    await new Promise<void>(resolve=>setTimeout(resolve,0))
    if(!required())return false
    const item=build()
    if(item)prime(renderer,item.scene,item.camera??camera,pass)
  }
  return true
}
