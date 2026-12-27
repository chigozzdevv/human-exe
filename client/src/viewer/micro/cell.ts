import { BoxGeometry,Vector3 } from 'three'

export function envelope(){
  const shape=new BoxGeometry(2,2,2,6,6,6)
  const remap=new Map<number,number>()
  const points:Vector3[]=[]
  const index=shape.index!.array.map(id=>{
    const p=new Vector3().fromBufferAttribute(shape.attributes.position,id)
    const key=Math.round(3*(p.x+p.y*8+p.z*64))
    const existing=remap.get(key)
    if(existing!=null)return existing
    const i=points.length
    remap.set(key,i)
    points.push(p.multiplyScalar((p.x**8+p.y**8+p.z**8)**(-1/8)))
    return i
  })
  shape.dispose()
  return {points,index}
}
