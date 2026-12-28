import { Vector3,type Mesh } from 'three'
import type { backbone } from '../../src/viewer/flow/routes.ts'
import type { Region } from './archive.ts'

type Columns=ReturnType<typeof backbone>

function chord(x:Vector3,y:Vector3,s:number,t:number,out:Vector3){
  return out.copy(x).lerp(y,s/(s-t))
}

// Weight each slice by edge length to avoid pulling the centre towards densely sampled vertices.
function sections(points:Vector3[],faces:number[],line:Columns[number]['stations']){
  const n=new Vector3(),p=new Vector3(),a=new Vector3(),b=new Vector3()
  const centers:{center:Vector3,diff:Vector3}[]=[]
  for(let j=1;j<line.length-1;j++){
    n.subVectors(line[j+1].p,line[j-1].p).normalize()
    p.copy(line[j].p).multiplyScalar(1000)
    const offset=n.dot(p)
    const along=points.map(v=>n.dot(v)-offset)
    let sum=0
    const center=new Vector3()
    for(let at=0;at<faces.length;at+=3){
      let i=faces[at],k=faces[at+1],l=faces[at+2]
      const x=along[i]>0,y=along[k]>0,z=along[l]>0
      if(x===y&&x===z)continue
      if(x===y)[i,l]=[l,i]
      else if(x===z)[i,k]=[k,i]
      const left=chord(points[i],points[k],along[i],along[k],a)
      const right=chord(points[i],points[l],along[i],along[l],b)
      const length=left.distanceTo(right)
      if(left.lerp(right,.5).distanceTo(p)>9.5)continue
      center.addScaledVector(left,length)
      sum+=length
    }
    if(sum<3.5||sum/(2*Math.PI)>5.9)continue
    center.divideScalar(sum)
    const diff=p.clone().sub(center)
    if(diff.length()<=9)centers.push({center,diff})
  }
  return points.map(v=>{
    let total=0
    const delta=new Vector3()
    for(const q of centers){
      const w=Math.max(0,1-v.distanceToSquared(q.center)/12**2)**3
      delta.addScaledVector(q.diff,w)
      total+=w
    }
    return delta.multiplyScalar(.95/(total+.018)).clampLength(0,7.8)
  })
}

export function brachial(mesh:Mesh,source:Columns){
  const g=mesh.geometry
  const pos=g.attributes.position,ix=g.index!.array
  const shift=new Float32Array(pos.count*3)
  if(!mesh.name.includes('_arm_'))return shift
  let offset=0
  for(const r of g.userData.regions as Region[]){
    const start=offset
    offset+=r.length
    if(!/^(?:left|right) (?:medial brachial vein|brachial artery)$/i.test(r.label??''))continue
    const root=source.find(l=>l.stations.some(q=>q.wall===r))
    if(!root)throw Error('Unregistered upper arm vessel '+r.label)
    const points=Array.from({length:r.count},(_,i)=>new Vector3().fromBufferAttribute(pos,i+r.first).multiplyScalar(1000))
    const faces=Array.from(ix.subarray(start,offset),v=>v-r.first)
    const delta=sections(points,faces,root.stations)
    for(const [i,d]of delta.entries())d.toArray(shift,(r.first+i)*3)
  }
  return shift
}
