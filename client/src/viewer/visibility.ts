import { Box3,Frustum,Matrix4,type BufferGeometry,type Material,type Mesh,type OrthographicCamera } from 'three'
import { batches } from './batches.ts'

export function visibility() {
  const boxes=new WeakMap<Mesh,{geometry:BufferGeometry,matrix:Matrix4,bounds:Box3}>()
  const matrix=new Matrix4(),frustum=new Frustum()
  const region=new Box3(),expanded=new Frustum()
  const originals=new Map<Mesh,Material>()
  let allowance=-1
  function frame(camera:OrthographicCamera) {
    allowance=-1
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
  }
  function visible(box:Box3,margin:number) {
    return frustum.intersectsBox(region.copy(box).expandByScalar(margin))
  }
  function includes(mesh:Mesh,margin:number) {
    let entry=boxes.get(mesh)
    if(!entry||entry.geometry!==mesh.geometry||!entry.matrix.equals(mesh.matrixWorld)){
      const bounds=new Box3().setFromObject(mesh)
      entry={geometry:mesh.geometry,bounds,matrix:mesh.matrixWorld.clone()}
      boxes.set(mesh,entry)
    }
    return visible(entry.bounds,margin)
  }
  function clip(mesh:Mesh,margin:number) {
    if(Array.isArray(mesh.material))return
    const select=batches(mesh.geometry)
    if(!select)return
    if(allowance!==margin){
      expanded.copy(frustum)
      for(const plane of expanded.planes)plane.constant+=margin
      allowance=margin
    }
    if(select(expanded,mesh.matrixWorld)){
      originals.set(mesh,mesh.material)
      mesh.material=[mesh.material]
    }
  }
  function restore(){
    for(const [mesh,material]of originals){
      mesh.material=material
      mesh.geometry.clearGroups()
    }
    originals.clear()
  }
  return {frame,visible,includes,clip,restore}
}
