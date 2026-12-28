import {
  DirectionalLight, HemisphereLight, Mesh, Scene,
  type OrthographicCamera, type WebGLRenderer, type WebGLRenderTarget,
} from 'three'
import type { VascularModel } from '../flow/routes.ts'
import type { Concentrations } from '../../simulation/regional.ts'
import type { Vitals } from '../../simulation/vitals.ts'
import { tissue } from '../atlas/tissue.ts'
import { fitHeart, valves } from './fit.ts'
import { conduit } from './conduit.ts'
import { chordae } from './chordae.ts'
import { finish } from './finish.ts'
import { trace } from './trace.ts'
import type { Heart } from './surface.ts'

export function cardiacScene(heart:Heart, network:VascularModel) {
  const scene=new Scene()
  const fit=fitHeart(heart,network)
  const wall=heart.exterior && new Mesh(heart.exterior,tissue(21,fit.origin,true))
  if(wall) {
    wall.name='heart'
    wall.matrixAutoUpdate=false
    wall.matrix.copy(fit.base)
    wall.updateMatrixWorld()
  }
  const materials=Array.from({length:6},(_,i)=>finish(Math.floor(i/2),i%2))
  const muscle=finish(3,0),cord=finish(4,0)
  const light=new DirectionalLight(0xffe0cb,2.6)
  light.position.set(-1,1,.8)
  scene.add(light,new HemisphereLight(0xecefff,0x76312d,1.36))
  for(const patch of heart.patches) {
    const mesh=new Mesh(patch.geometry,materials[Number(patch.index>=4)])
    mesh.matrix=fit.transforms.get(patch.index)!
    mesh.matrixAutoUpdate=false
    mesh.frustumCulled=false
    scene.add(mesh)
  }
  const channels=[...fit.joins,...fit.returns].map((join,i)=>{
    const sleeve=conduit(join,valves[i]?.leaflets??0)
    const side=Number(join.index>=4)
    const wall=new Mesh(sleeve.jacket,materials[2+side])
    wall.frustumCulled=false
    wall.renderOrder=1
    scene.add(wall)
    if(sleeve.cusps) {
      const leaflet=new Mesh(sleeve.cusps,materials[4+side])
      leaflet.frustumCulled=false
      leaflet.renderOrder=2
      scene.add(leaflet)
    }
    return sleeve
  })
  const cords=chordae(heart,fit,channels,muscle,cord)
  scene.add(cords.muscles,cords.strands)
  materials.push(muscle,cord)
  const blood=trace(fit,channels,network)
  blood.cells.renderOrder=3
  scene.add(blood.cells,blood.solute)
  function align(state:Vitals){
    fit.pose(state)
    for(const channel of channels)channel.align()
  }
  function draw(renderer:WebGLRenderer,camera:OrthographicCamera,out:WebGLRenderTarget|null,
    state:Vitals,alpha:number,plane:number,dye?:Concentrations) {
    fit.pose(state)
    for (const material of materials) {
      const u=material.uniforms
      u.plane.value=plane
      u.alpha.value=alpha
      u.range.value=camera.far-camera.near
      u.core.value.copy(fit.origin)
      camera.getWorldDirection(u.eye.value).negate()
    }
    for (const [i,c] of channels.entries()) c.update(state.heart.opening[i]??0)
    cords.update()
    const height=out?.height??renderer.domElement.height
    blood.update(state,alpha,height/(camera.top-camera.bottom),plane>1?dye:undefined,height)
    const auto=renderer.autoClear
    renderer.autoClear=false
    renderer.setRenderTarget(out)
    try {
      renderer.clearDepth()
      renderer.render(scene,camera)
    } finally { renderer.setRenderTarget(null); renderer.autoClear=auto }
  }
  return {scene,network,draw,align,project:blood.project,center:blood.center,fit,wall,body:network.body,dispose(){
    wall?.material.dispose()
    cords.dispose()
    channels.forEach(c=>c.dispose())
    materials.forEach(m=>m.dispose())
    blood.dispose()
    scene.clear()
  }}
}
