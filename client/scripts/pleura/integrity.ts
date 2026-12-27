import { Triangle,Vector3 } from 'three'
import { rings,type Surface } from '../../src/viewer/flow/collar.ts'
import { inletSides } from '../../src/viewer/chest/bifurcation.ts'
import { topology } from '../walls/decimate.ts'
import { surface } from '../alignment/surface.ts'

function round(p:Vector3){
  return p.set(Math.fround(p.x),Math.fround(p.y),Math.fround(p.z))
}

// A Boolean cut can leave a sliver that folds after rounding the exported coordinates to Float32.
export function seal({points,index}:Surface,count:number){
  const {chi,boundary,lock,pinch,reverse}=topology({points,faces:index})
  if(pinch||reverse||chi!==1-count||boundary!==count*inletSides+24||rings({points,index}).length!==count+1)
    throw Error('Airway outlets do not form one continuous wall')
  points.forEach(round)
  for(let pass=0;pass<4;pass++){
    const mm=points.map(p=>p.clone().multiplyScalar(1000))
    const faces:Triangle[]=[]
    for(let j=0;j<index.length;j+=3)faces.push(new Triangle(mm[index[j]],mm[index[j+1]],mm[index[j+2]]))
    const hull=surface(faces.slice())
    const incident=new Map<number,Set<number>>()
    for(const [k,f]of faces.entries())if(hull.intersects(f)||f.getArea()<1e-9){
      for(let j=0;j<3;j++){
        const v=index[k*3+j]
        if(!lock[v])incident.set(v,new Set())
      }
      if(!incident.size)throw Error('Intersecting inlet rims')
    }
    if(!incident.size)return
    for(let i=0;i<index.length;i++)incident.get(index[i])?.add(index[i%3===2?i-2:i+1])
    for(const [i,neighbors]of incident){
      const average=new Vector3()
      for(const j of neighbors)average.add(points[j])
      round(points[i].lerp(average.divideScalar(neighbors.size),.175))
    }
  }
  throw Error('Overlapping reconstructed airways')
}
