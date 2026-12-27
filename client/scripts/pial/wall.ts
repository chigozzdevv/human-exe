import { BufferGeometry, Float32BufferAttribute, Vector3, type CubicBezierCurve3 } from 'three'
import { junction } from '../vascular/junction.ts'
import type { Joint,treePair } from '../../src/viewer/flow/tree.ts'

type Tree=ReturnType<typeof treePair>
type Rim={ring:number[],distance:number}
const sides=8

export function wall(area:Tree){
  const xyz:Vector3[]=[],values:number[]=[],faces:number[]=[]
  const ports=new Map<Joint,Map<Joint,Rim>>()
  function vertex(p:Vector3,red:number,size:number){
    values.push(red,size)
    return xyz.push(p)-1
  }
  function ring(p:Vector3,axis:Vector3,r:number,red:number,weight:number,up?:Vector3){
    const u=up??(Math.abs(axis.z)<.86?new Vector3(0,0,1):new Vector3(0,1,0))
    const v=axis.clone().cross(u).normalize()
    u.crossVectors(v,axis)
    return Array.from({length:sides},(_,i)=>{
      const a=2*Math.PI*i/sides
      return vertex(p.clone().addScaledVector(u,r*Math.cos(a)).addScaledVector(v,r*Math.sin(a)),red,weight)
    })
  }
  function fork(node:Joint,ends:Joint[],red:number){
    const portsHere=new Map<Joint,Rim>()
    ports.set(node,portsHere)
    const points=new Map<Vector3,number>()
    const opening=new Map<number,Joint>()
    const size=node.radius*1.41
    const dirs=ends.map(n=>n.p.clone().sub(node.p).normalize())
    const limits=ends.map((end,k)=>{
      const dir=dirs[k]
      const radius=k===0?node.radius:end.radius
      const separation=Math.min(...dirs.map(v=>v===dir?Math.PI:v.angleTo(dir)))
      const angle=Math.min(separation*.473,Math.asin(radius/size))
      const distance=size*Math.cos(angle)
      const p=node.p.clone().addScaledVector(dir,distance)
      const cap=ring(p,dir,size*Math.sin(angle),red,radius/.0008)
      for(const i of cap){
        points.set(xyz[i],i)
        opening.set(i,end)
      }
      portsHere.set(end,{ring:k===0?cap.reverse():cap,distance})
      return Math.cos(angle)
    })
    // Extra points behind the openings preserve the outer curve of each bifurcation.
    for(const dir of dirs){
      const n=dir.clone().negate()
      if(dirs.some((v,i)=>v.dot(n)>limits[i]-.12))continue
      const point=node.p.clone().addScaledVector(n,size)
      points.set(point,vertex(point,red,node.radius/.0008))
    }
    junction(points,opening,faces)
  }
  const turns=new Map<Joint,Rim>()
  function border(node:Joint,neighbor:Joint){
    return turns.get(node)??ports.get(node)!.get(neighbor)!
  }
  function strip(path:CubicBezierCurve3,first:Rim,last:Rim,r0:number,r1:number,red:number,endRed=red){
    const span=path.v0.distanceTo(path.v3)
    const lo=first.distance/span,hi=1-last.distance/span
    if(hi<=lo)throw Error('Cortical collars overlap')
    // Bound the chord error of the curved centerline by a fraction of the local radius.
    const a=path.v0.clone().addScaledVector(path.v1,-2).add(path.v2)
    const b=path.v1.clone().addScaledVector(path.v2,-2).add(path.v3)
    const error=.75*Math.max(a.length(),b.length())*(hi-lo)**2
    const steps=Math.max(2,Math.ceil(Math.sqrt(error/(.39*Math.min(r0,r1)))))
    let prev=first.ring
    for(let i=1;i<=steps;i++){
      const axis=xyz[prev[0]].clone().sub(xyz[prev[sides/2]]).normalize()
      const u=i/steps,t=lo+(hi-lo)*u
      const radius=r0+(r1-r0)*t
      let next:number[]
      if(i===steps){
        next=last.ring
        let offset=0
        for(let j=1;j<sides;j++)if(axis.dot(xyz[next[j]])>axis.dot(xyz[next[offset]]))offset=j
        if(offset)next=next.slice(offset).concat(next.slice(0,offset))
      }else{
        next=ring(path.getPoint(t),path.getTangent(t),radius,red+(endRed-red)*u,radius/.0008,axis)
      }
      for(let j=0;j<sides;j++){
        const k=(j+1)%sides
        faces.push(prev[j],prev[k],next[k],prev[j],next[k],next[j])
      }
      prev=next
    }
  }
  const inlet:number[][]=[]
  for(const tree of [area.supply,area.drain]){
    const red=Number(!tree.venous)
    const {nodes,curves,axes}=tree
    for(const [i,node] of nodes.entries()){
      if(node.children.length===2)fork(node,[nodes[node.prev],...node.children.map(j=>nodes[j])],red)
      else turns.set(node,{ring:ring(node.p,axes[i]!,node.radius,red,node.radius/.0008),distance:0})
    }
    inlet.push(turns.get(nodes[0])!.ring)
    for(let i=1;i<nodes.length;i++){
      const node=nodes[i],a=nodes[node.prev]
      strip(curves[i],border(a,node),border(node,a),node.radius,node.radius,red)
    }
  }
  for(const {a,b,path} of area.links){
    const first=turns.get(a)!,last=turns.get(b)!
    strip(path,first,{...last,ring:last.ring.slice().reverse()},a.radius,b.radius,1,0)
  }
  const geometry=new BufferGeometry()
  geometry.setIndex(faces)
  geometry.setAttribute('position',new Float32BufferAttribute(xyz.flatMap(v=>v.toArray().map(n=>Math.round(1e6*n))),3))
  geometry.setAttribute('territory',new Float32BufferAttribute(values,2))
  geometry.computeVertexNormals()
  return {geometry,inlet}
}
