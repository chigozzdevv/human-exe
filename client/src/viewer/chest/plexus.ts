import { Vector3 } from 'three'
import { branch,sleeve,socket,type Join } from '../flow/fork.ts'
import type { Surface } from '../flow/collar.ts'
import { capillaries } from './capillaries.ts'

export const reach=451
const port=13.6

type Bed=ReturnType<typeof capillaries>
type Capillary={start:Join,end:Join}

function surface(bed:Bed,sides:number){
  const wall:Surface={points:[],index:[]}
  const phases:number[]=[],sockets=bed.joints.map(()=>[] as Join[])
  const connectors:Capillary[]=bed.edges.map(({a,b})=>{
    const start=socket(bed.joints[a],bed.joints[b],4.59)
    const end=socket(bed.joints[b],bed.joints[a],4.59)
    sockets[a].push(start)
    sockets[b].push(end)
    return {start,end}
  })
  const positions=[new Vector3(-reach,0,0),new Vector3(reach,0,0)]
  const ends=positions.map((p,i)=>{
    const k=i?bed.outlet:bed.inlet
    const end=socket(bed.joints[k],p,4.64)
    sockets[k].push(end)
    return end
  })
  for(let i=0;i<bed.joints.length;i++)
    branch(wall,phases,bed.joints[i],sockets[i],1-bed.pressure[i],sides,5.87,18)
  for(const {start,end}of connectors)sleeve(wall,start.ring,end.ring)
  const cuffs=ends.map(({ring},i)=>{
    const rim=ring.map(k=>{
      const p=wall.points[k].clone().setX(0).setLength(port).add(positions[i])
      phases.push(i)
      return wall.points.push(p)-1
    })
    sleeve(wall,ring,rim.slice().reverse())
    return rim
  })
  return {...wall,phases,cuffs}
}

let cached:ReturnType<typeof assemble>|undefined

function assemble(sides=12){
  const bed=capillaries()
  const wall=surface(bed,sides)
  return {bed,...wall}
}

export function plexus(){
  return cached??=assemble()
}
