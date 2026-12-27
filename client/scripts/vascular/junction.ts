import type { Vector3 } from 'three'
import { ConvexHull } from 'three/examples/jsm/math/ConvexHull.js'

export function junction<T>(points:Map<Vector3,number>,opening:Map<number,T>,faces:number[]){
  const hull=new ConvexHull().setFromPoints([...points.keys()])
  for(const face of hull.faces) {
    const [a,b,c]=[0,1,2].map(k=>points.get(face.getEdge(k).head().point)!)
    const owner=opening.get(a)
    if(owner!==undefined&&owner===opening.get(b)&&owner===opening.get(c))continue
    faces.push(a,b,c)
  }
}
