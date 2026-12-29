import { Vector4,WebGLRenderTarget,type Camera,type Object3D,type WebGLRenderer } from 'three'

type Pass='display'|'linear'|'both'

function passes(renderer:WebGLRenderer,scene:Object3D,camera:Camera,pass:Pass,linear?:WebGLRenderTarget,compile=false){
  const original=renderer.getRenderTarget()
  const previous=renderer.getScissorTest()
  const region=renderer.getScissor(new Vector4())
  const target=pass==='display'?undefined:linear
  const visit=()=>{if(compile)renderer.compile(scene,camera);else renderer.render(scene,camera)}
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
      visit()
    }
    if(pass!=='linear'){
      renderer.setRenderTarget(null)
      renderer.setScissorTest(true)
      renderer.setScissor(0,0,0,0)
      visit()
    }
  } finally {
    renderer.setScissor(region)
    renderer.setScissorTest(previous)
    renderer.setRenderTarget(original)
    for(const object of culled)object.frustumCulled=true
    for(const object of hidden)object.visible=false
  }
}

export function prime(renderer:WebGLRenderer,scene:Object3D,camera:Camera,pass:Pass='display'){
  const target=pass==='display'?undefined:new WebGLRenderTarget(2,2)
  try {passes(renderer,scene,camera,pass,target)}
  finally {target?.dispose()}
}

type Stage={scene:Object3D,camera?:Camera}
export type Prepare=[Pass,()=>Stage|undefined]

export function yieldTask(){
  const {scheduler}=globalThis as {scheduler?:{yield?:()=>Promise<void>}}
  return scheduler?.yield?.()??new Promise<void>(resolve=>setTimeout(resolve,0))
}

export async function afterFrame() {
  if (!document.hidden) await new Promise<number>(resolve => requestAnimationFrame(resolve))
  await yieldTask()
}

export async function warmup(renderer:WebGLRenderer,camera:Camera,required:()=>boolean,stages:Prepare[],background?:()=>boolean){
  const queue:{pass:Pass,scene:Object3D,camera:Camera}[]=[]
  const target=new WebGLRenderTarget(2,2)
  let deadline=0
  async function pause(){
    if (background?.()) await afterFrame()
    else await yieldTask()
    deadline=performance.now()+7
  }
  try {
    // Submit shader compilation ahead of uploads so later scenes can build while the driver links.
    for(const [pass,build] of stages){
      if(performance.now()>=deadline)await pause()
      if(!required())return false
      const item=build()
      if(!item)continue
      if(background?.() && performance.now()>=deadline){
        await pause()
        if(!required())return false
      }
      const eye=item.camera??camera
      passes(renderer,item.scene,eye,pass,target,true)
      queue.push({pass,scene:item.scene,camera:eye})
    }
    for(const item of queue){
      if(background?.() || performance.now()>=deadline)await pause()
      if(!required())return false
      if (item.pass === 'both' && background?.()) {
        passes(renderer,item.scene,item.camera,'linear',target)
        await pause()
        if (!required()) return false
        passes(renderer,item.scene,item.camera,'display',target)
      } else passes(renderer,item.scene,item.camera,item.pass,target)
    }
    return required()
  } finally {
    target.dispose()
  }
}
