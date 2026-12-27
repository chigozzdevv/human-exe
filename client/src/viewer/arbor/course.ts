import { Matrix4,Triangle,Vector3 } from 'three'
import { meshData } from '../flow/collar.ts'
import type { VascularModel } from '../flow/routes.ts'
import { distances } from './distance.ts'
import type { Link } from './graft.ts'

const scale=new Matrix4().makeScale(1000,1000,1000)
const mm=(xyz:number[])=>new Vector3().fromArray(xyz)

function trace(tree:NonNullable<VascularModel['arbor']>,link:Link,target:Vector3){
  const {record}=tree.byId[link.patch]
  const {mesh}=tree.patch(record.id,link.route,scale,link.patch)
  const {points,index:indices}=meshData(mesh)
  mesh.dispose()
  const faces:Triangle[]=[]
  let gap=Infinity,at=0
  const sample=new Vector3()
  for(let i=0;i<indices.length;i+=3){
    const face=new Triangle(points[indices[i]],points[indices[i+1]],points[indices[i+2]])
    const d=face.closestPointToPoint(target,sample).distanceToSquared(target)
    faces.push(face)
    if(d<gap){gap=d;at=i}
  }
  if(gap>.00002)throw Error('Missing vascular outlet on '+record.id)
  const source=mm(link.atPatch)
  const previous=new Int32Array(points.length)
  const part={key:record.id,i:link.patch,record:{...record,first:0},points,faces,indices}
  const {values}=distances(part,source,previous)
  const cost=(i:number)=>values[i]+points[i].distanceTo(target)
  let v=indices[at]
  for(let i=at+1;i<at+3;i++)if(cost(indices[i])<cost(v))v=indices[i]
  const path=[target]
  while(v>=0){
    path.push(points[v])
    v=previous[v]
  }
  path.push(source)
  return path.reverse()
}

// The camera retraces the same wall edges used to propagate the vascular signal.
export function tributary(net:VascularModel,link:Link,end:Vector3){
  const tree=net.arbor
  if(!tree)throw Error('Missing vascular registration')
  const chain=[link]
  while(chain[0].parent>=0)chain.unshift(tree.byId[chain[0].parent].link)
  const branch=net.branches[link.route]
  const t=chain[0].transit[0]
  const root=new Vector3()
  branch.sample(t,root)
  const points=branch.stations.slice(0,Math.ceil(branch.stationAt(t))).map(v=>v.p.clone())
  points.push(root)
  const origin=points.length
  const turns:number[]=[]
  for(const [j,node] of chain.entries()){
    const next=chain[j+1]
    const target=next?mm(next.atParent):end.clone().multiplyScalar(1000)
    const joint=node.sleeve?.slice(1,-1).map(mm)??[mm(node.atParent)]
    const path=trace(tree,node,target)
    turns.push(points.length)
    points.push(...joint.concat(path).map(v=>v.multiplyScalar(.001)))
  }
  const lengths=[0]
  for(let i=1;i<points.length;i++)lengths.push(lengths[i-1]+points[i-1].distanceTo(points[i]))
  const total=lengths.at(-1)!
  function point(u:number,p:Vector3){
    if(u<=0)return p.copy(points[0])
    if(u>=1)return p.copy(points.at(-1)!)
    const d=u*total
    let i=0,hi=lengths.length-1
    while(hi-i>1){
      const j=(i+hi)>>1
      if(lengths[j]>d)hi=j
      else i=j
    }
    return p.lerpVectors(points[i],points[hi],(d-lengths[i])/(lengths[hi]-lengths[i]))
  }
  return {point,turns,points,origin,chain,branch,total,lengths}
}
