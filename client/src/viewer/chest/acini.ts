import { Vector3 } from 'three'
import { scatter } from '../flow/particles.ts'
import type { Surface } from '../flow/collar.ts'
import { contour } from './capillaries.ts'

export const entrance=-1250
export const mouth=-109
export const inletRadius=135
export const liningRadius=(direction:Vector3)=>contour(direction)-6.92
const recesses=5,sections=5,arc=12,rows=10,width=recesses*arc,length=sections*rows
const turn=2*Math.PI

export function airspace(){
  const points:Vector3[]=[],index:number[]=[]
  const wall:Surface={points,index}
  function vertex(angle:number,z:number,r:number){
    return points.push(new Vector3(r*Math.cos(angle),r*Math.sin(angle),z))-1
  }
  function band(a:number[],b:number[]){
    for(let i=0;i<a.length;i++){
      const j=(i+1)%a.length
      index.push(a[i],a[j],b[i],b[i],a[j],b[j])
    }
  }
  function seal(row:number[],pole:number){
    for(let j=0;j<row.length;j++)index.push(row[j],row[(j+1)%row.length],pole)
  }
  const duct=new Map<number,number>()
  const dz=(-209-entrance)/length
  const twist=(y:number)=>.38*Math.sin(y*.081)
  function sample(x:number,y:number){
    const id=y*width+x%width
    if(!duct.has(id)){
      const a=turn*x/width+twist(y),z=entrance+y*dz
      const rough=Math.min(1,y/3,(length-y)/3)
      const i=vertex(a,z+rough*4.3*Math.sin(2*a+.62*y),inletRadius+rough*(6*Math.sin(a*3+y*.36)+2.5*Math.sin(y*.77)))
      duct.set(id,i)
    }
    return duct.get(id)!
  }
  for(let i=0;i<length;i++)for(let j=0;j<width;j++){
    if(i%rows>0 && i%rows<rows-1 && j%arc>0 && j%arc<arc-1)continue
    const a=sample(j,i),b=sample(j+1,i),c=sample(j,i+1),d=sample(j+1,i+1)
    index.push(a,b,c,c,b,d)
  }
  for(let i=0;i<sections;i++)for(let j=0;j<recesses;j++){
    const x=j*arc+arc/2,y=i*rows+rows/2,k=i*recesses+j
    const off=turn*x/width+twist(y)
    const h=entrance+y*dz
    const rim:number[]=[],rimAngles:number[]=[]
    const w=arc/2-1,b=rows/2-1
    function lip(u:number,v:number){
      rim.push(sample(x+u,y+v))
      rimAngles.push(Math.atan2(v/b,u/w))
    }
    for(let u=-w;u<w;u++)lip(u,-b)
    for(let v=-b;v<b;v++)lip(w,v)
    for(let u=w;u>-w;u--)lip(u,b)
    for(let v=b;v>-b;v--)lip(-w,v)
    let ring=rim
    const depth=167+37*scatter(k*29),drift=18*(scatter(k+41)-.5)
    const soft=(n:number)=>Math.sign(n)*Math.abs(n)**.84
    for(let m=1;m<=14;m++){
      const t=m/15,reach=Math.sin(.5*Math.PI*t)**1.16
      const rz=84*Math.cos(1.57*t**2.5)**.85
      const rx=(54+52*(1-Math.exp(-5*t)))*Math.cos(1.57*t**2.14)**.85
      const next=rimAngles.map(a=>{
        const nonuniform=Math.sin(Math.PI*t)
        const z=rz*soft(Math.sin(a))*(1+.031*Math.sin(3*a+k)*nonuniform)
        const r=inletRadius+reach*depth+nonuniform*6*Math.sin(a*3-k)
        const angle=off+rx*soft(Math.cos(a))/r+drift*reach/186
          +(twist(y+z/dz)-twist(y))*(1-reach)
        return vertex(angle,h+z,r)
      })
      band(ring,next)
      ring=next
    }
    seal(ring,vertex(off+drift/186,h,inletRadius+depth))
  }

  const inlet=Array.from({length:width},(_,j)=>sample(j,0))
  let rim=Array.from({length:width},(_,j)=>sample(j,length))
  const meridian=(j:number)=>turn*j/width+twist(length)
  for(let i=1;i<=10;i++){
    const t=i/10
    const r=44+(inletRadius-44)*(.5+.5*Math.cos(t*Math.PI))
    const row=rim.map((_,j)=>vertex(meridian(j),-209+t*(mouth+209),r))
    band(rim,row)
    rim=row
  }
  const neck=rim
  const direction=new Vector3()
  const start=Math.asin(44/117.6)
  const lining=points.length
  for(let i=1;i<52;i++){
    const t=i/52,theta=start+(Math.PI-start)*t
    const row=rim.map((_,j)=>{
      const a=meridian(j)
      direction.set(Math.sin(theta)*Math.cos(a),Math.sin(theta)*Math.sin(a),-Math.cos(theta))
      const r=liningRadius(direction)
      return vertex(a,r*direction.z,r*Math.sin(theta))
    })
    band(rim,row)
    rim=row
  }
  seal(rim,vertex(0,liningRadius(direction.set(0,0,1)),0))
  return {...wall,inlet,neck,lining}
}

let unit:ReturnType<typeof airspace>|undefined
export function alveolarDuct(){
  return unit??=airspace()
}
