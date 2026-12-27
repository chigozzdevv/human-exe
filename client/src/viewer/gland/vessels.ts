import { CatmullRomCurve3,Vector3 } from 'three'
import shape from '../../../../data/parameters/gland.json' with {type:'json'}
import { perfusion } from '../flow/pressure.ts'
import { channel } from './site.ts'

const point=(x:number,y:number,z:number)=>new Vector3(x,y,z)
const count=6
const theta=(i:number)=>2*Math.PI*i/count
const radius=shape.vesselRadiusUm

function around(y:number,angle:number,r:number){
  return channel(y).add(point(Math.cos(angle)*r,0,Math.sin(angle)*r))
}

function column(y:number,i:number){
  const wave=Math.sin(.027*(y+shape.depthUm)+theta(i)*2)
  const d=Math.max(0,Math.min(1,(y+shape.pitUm+120)/165))
  return around(y,theta(i)+.073*wave,32.7+.58*wave+10*d)
}

export function vessels(){
  const entry=point(-52,-775,-16),junction=point(-3,-718,1)
  const exit=point(83,-775,1)
  const tips=Array.from({length:count},(_,i)=>around(-42-4*Math.sin(theta(i)),theta(i),47))
  const nodes=[entry,junction,...tips,exit]
  const links:{a:Vector3,b:Vector3,r:number}[]=[]
  function vessel(a:number,b:number,r:number,mid:Vector3[]) {
    const path=new CatmullRomCurve3([nodes[a],...mid,nodes[b]])
    const length=path.getLength()
    const row=path.getSpacedPoints(Math.ceil(length/5.5))
    for(let j=1;j<row.length;j++)links.push({a:row[j-1],b:row[j],r})
    return {a,b,source:a,length,radius:r,flow:0,path}
  }
  const branches=[vessel(0,1,12.1,[point(-52,-762,-16),point(-43,-739,-11)])]
  const closest=shape.depthUm
  for(let i=0;i<count;i++){
    const start=around(-697,theta(i),24)
    const side=Array.from({length:53},(_,j)=>column(-closest+(j-27)*12,i))
    branches.push(vessel(1,2+i,radius,[start,around(-673,theta(i),33),...side]))
    const arc=Array.from({length:3},(_,k)=>around(-36.5+1.6*Math.sin(i+k),theta(i+(k+1)/4),47.2))
    branches.push(vessel(2+i,2+(i+1)%count,6.21,arc))
  }
  const outlet=nodes.length-1
  branches.push(vessel(2,outlet,14.15,[point(66,-52,2),point(76,-139,7),point(72,-345,4),
    point(81,-558,-5),point(83,-748,1)]))
  const pressure=new Float64Array(nodes.length)
  const choose=perfusion(branches,pressure,0,outlet)
  for(const line of branches)if(line.a!==line.source){
    line.path.points.reverse()
    line.path.updateArcLengths()
  }
  const flux=branches.reduce((s,b)=>s+b.flow*Number(b.b===outlet),0)
  if(Math.abs(flux-1)>1e-7)throw Error('Unbalanced gastric drainage')
  const path=branches[1].path
  function near(y:number){
    const p=new Vector3()
    let lo=0,hi=1
    for(let i=0;i<24;i++){
      const t=(lo+hi)*.5
      if(path.getPoint(t,p).y<y)lo=t
      else hi=t
    }
    return p
  }
  return {entry,exit,near,branches,nodes,links,choose,outlet,pressure}
}
export type Bed=ReturnType<typeof vessels>
