import { Vector3 } from 'three'
import { weld } from '../walls/refine.ts'

export function bodyPart(data:Buffer) {
  const points:Vector3[]=[],faces:number[]=[]
  for(const line of data.toString().split('\n')){
    if(line.startsWith('v ')){
      const [,x,y,z]=line.split(/\s+/).map(Number)
      points.push(new Vector3(x+.648,z+78.111,-y-100.768))
    }
    if(line.startsWith('f ')){
      const row=line.trim().split(/\s+/).slice(1).map(t=>parseInt(t,10)-1)
      for(let i=2;i<row.length;i++)faces.push(row[0],row[i-1],row[i])
    }
  }
  return weld(points,faces)
}
