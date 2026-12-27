import { Matrix4, OrthographicCamera, Quaternion, Vector3 } from 'three'

export function microscope() {
  const local=new OrthographicCamera()
  const size=new Vector3(),orientation=new Quaternion(),offset=new Vector3()
  const inverse=new Matrix4()
  function mount(world:OrthographicCamera,frame:Matrix4,range=4000) {
    frame.decompose(offset,orientation,size)
    inverse.copy(frame).invert()
    local.position.copy(world.position).applyMatrix4(inverse)
    local.quaternion.copy(orientation).invert().multiply(world.quaternion)
    const front=offset.set(0,0,1).applyQuaternion(local.quaternion)
    local.position.addScaledVector(front,range*.5-local.position.dot(front))
    local.left=world.left/size.x
    local.right=world.right/size.x
    local.top=world.top/size.y
    local.bottom=world.bottom/size.y
    local.near=0
    local.far=range
    local.updateProjectionMatrix()
    local.updateMatrixWorld()
    return local
  }
  return {mount}
}
