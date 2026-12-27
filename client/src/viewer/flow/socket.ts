import { Triangle,Vector3 } from 'three'
import type { Surface } from './collar.ts'
import type { column } from './routes.ts'
import type { models } from '../../simulation/circulation.ts'

export type Branch=typeof models.female[number]&ReturnType<typeof column>

function face(points:Vector3[],rim:number[]){
  const [a,b,c]=rim.map(i=>points[i])
  const n=new Vector3()
  Triangle.getNormal(a,b,c,n)
  const x=b.distanceTo(c),y=a.distanceTo(c),z=a.distanceTo(b)
  const center=new Vector3().addScaledVector(a,x).addScaledVector(b,y).addScaledVector(c,z).divideScalar(x+y+z)
  const radius=new Triangle(a,b,c).getArea()*2/(x+y+z)
  return {n,center,radius,rim}
}

type Opening=ReturnType<typeof face>

function select(points:Vector3[],rings:number[][],branch:Branch,guide:Vector3,phase?:number){
  const segment=phase!=null?Math.floor(branch.stationAt(phase)):undefined
  let best=-Infinity,selected:{k:number,opening:Opening}|undefined
  const v=new Vector3()
  for(let k=1;k<rings.length-2;k++){
    const row=rings[k],next=rings[k+1]
    const a=branch.stations[k].p,b=branch.stations[k+1].p
    if(segment==null?Math.abs(a.y-guide.y)>.013:k!==segment)continue
    for(let j=0;j<row.length;j++){
      const l=(j+1)%row.length
      for(const rim of [[row[j],row[l],next[l]],[row[j],next[l],next[j]]]){
        const opening=face(points,rim)
        const {n,radius,center}=opening
        if(radius<.000035)continue
        if(segment!=null){
          const score=v.subVectors(guide,center).normalize().dot(n)+Math.min(.064,radius*360)
          if(score>best){best=score;selected={k,opening}}
          continue
        }
        const toward=v.subVectors(guide,center).setY(0).normalize().dot(n)
        const score=toward-86*Math.abs(center.y-guide.y)+Math.min(1,radius*2060)*.22-
          .31*v.lerpVectors(a,b,.5).sub(center).normalize().dot(n)
        if(score>best){best=score;selected={k,opening}}
      }
    }
  }
  if(!selected)throw Error('No room for a side branch on '+branch.name)
  return selected
}

export function outletAt(branch:Branch,guide:Vector3,wall:Surface,labels:number[],rings:number[][],phase?:number){
  const {points,index}=wall
  const {k,opening}=select(points,rings,branch,guide,phase)
  const {center,n,rim,radius}=opening
  const a=branch.stations[k].p,b=branch.stations[k+1].p
  const unit=b.clone().sub(a)
  const f=Math.min(.98,Math.max(.02,unit.dot(center.clone().sub(a))/unit.lengthSq()))
  let low=branch.phaseAt(k),high=branch.phaseAt(k+1)
  for(let i=0;i<35;i++){
    const m=(low+high)/2
    if(branch.stationAt(m)<k+f)low=m
    else high=m
  }
  const t=(low+high)*.5,p=new Vector3(),r=branch.sample(t,p)
  let start=-1
  for(let i=0;i<index.length;i+=3)if(index[i]===rim[0]&&index[i+1]===rim[1]&&index[i+2]===rim[2]){
    start=i
    break
  }
  if(start<0)throw Error('Missing artery or vein opening')
  function cut(circle:number[]){
    const count=circle.length
    const nearest=rim.map((j,i)=>{
      const a=points[j],b=points[rim[(i+1)%3]]
      const axis=b.clone().sub(a).cross(n).normalize()
      let k=0
      for(let j=1;j<count;j++)
        if(points[circle[j]].dot(axis)>points[circle[k]].dot(axis))k=j
      return k
    })
    const faces:number[]=[]
    for(let j=0;j<3;j++){
      const next=(j+1)%3
      faces.push(rim[j],rim[next],circle[nearest[j]])
      for(let k=nearest[j];k!==nearest[next];k=(k+1)%count)
        faces.push(rim[next],circle[(k+1)%count],circle[k])
    }
    if(faces.length!==3*(count+3))throw Error('Folded aperture')
    for(let i=0;i<3;i++)index[start+i]=faces[i]
    for(let i=3;i<faces.length;i+=3){
      index.push(faces[i],faces[i+1],faces[i+2])
      labels.push(branch.index)
    }
  }
  return {branch,p,t,r,center,n,radius:Math.min(.000465,radius*.79),cut}
}
