import { Box3,Vector3 } from 'three'
import type { Body } from '#player'
import { fitTract,type Tract } from '../../src/viewer/gut/fit.ts'
import { unpack } from '../../src/viewer/gut/format.ts'
import type { Station } from '../../src/viewer/flow/walls.ts'
import { fittedTract } from '../tract.ts'
import { openings,storage } from '../../src/viewer/gut/storage.ts'

const step=.68
const column=(x:number,y:number)=>4096*y+x

// Fill between successive surface intersections, including separate loops of bowel on the same ray.
function rasterize(p:Vector3[],faces:number[],write:(x:number,y:number,lo:number,hi:number)=>void){
  const lines=new Map<number,number[]>()
  const left=new Vector3(),right=new Vector3()
  for(let j=0;j<faces.length;j+=3){
    const a=p[faces[j]],b=p[faces[j+1]],c=p[faces[j+2]]
    const bottom=Math.ceil(Math.min(a.y,b.y,c.y)),top=Math.max(a.y,b.y,c.y)
    for(let y=bottom;y<top;y++){
      for(let k=0;k<3;k++){
        const u=p[faces[j+k]],v=p[faces[j+(k+1)%3]]
        if((u.y>y)===(v.y>y))continue
        const point=u.y<v.y?left:right
        point.lerpVectors(u,v,(y-u.y)/(v.y-u.y))
      }
      const x0=Math.ceil(Math.min(left.x,right.x)),x1=Math.max(left.x,right.x)
      for(let x=x0;x<x1;x++){
        const key=column(x,y),hits=lines.get(key)??[]
        hits.push(left.z+(x-left.x)*(right.z-left.z)/(right.x-left.x))
        lines.set(key,hits)
      }
    }
  }
  for(const [key,hits]of lines){
    if(hits.length%2)throw Error('Open digestive volume at '+key)
    const y=Math.round(key/4096),x=key-4096*y
    hits.sort((a,b)=>a-b)
    for(let j=0;j<hits.length;j+=2)write(x,y,hits[j],hits[j+1])
  }
}

export function passage(body:Body,site:Station,pad=1,side:'inner'|'outer'='inner'){
  const tract=registered(body,site)
  const inside=lumen(tract,pad,side)
  for(const mesh of tract.surfaces)mesh.geometry.dispose()
  return inside
}

function registered(body:Body,site:Station){
  return fitTract(body,unpack(Uint8Array.from(fittedTract()).buffer),site)
}

function motion(tract:Tract,side:'inner'|'outer',scale:number){
  const {sweep,groups,axis,positions,shape}=tract
  if(!sweep||!shape)throw Error('Missing digestive motion')
  const pool=storage(tract)
  const layers=[1,2,3].map(i=>{
    const indices=groups[i+(side==='outer'?4:0)]
    const ids=Array.from(new Set(indices)),key=new Map(ids.map((n,j)=>[n,j]))
    const faces=Array.from(indices,n=>key.get(n)!)
    const points=ids.map(()=>new Vector3())
    const ends=openings(indices).map(loop=>{
      const rim=loop.map(n=>key.get(n)!)
      const center=new Vector3()
      const at=points.push(center)-1
      for(let j=0;j<rim.length;j++)faces.push(at,rim[(j+1)%rim.length],rim[j])
      return {rim,center}
    })
    return {points,ids,ends,faces,i,count:indices.length}
  })
  const delta=new Vector3()
  function sample(k:number){
    const t=k/(shape!.steps-1)
    pool.fill(t*1050,k*2.14,1)
    for(const {points,ids,ends,i}of layers){
      for(let j=0;j<ids.length;j++){
        const n=ids[j],p=points[j].fromBufferAttribute(positions,n)
        if(i===1)p.addScaledVector(delta.fromBufferAttribute(pool.offset,n),t)
        else sweep!.transform(p,axis.getW(n),t,p)
        p.multiplyScalar(scale)
      }
      for(const {rim,center} of ends){
        center.setScalar(0)
        for(const j of rim)center.add(points[j])
        center.divideScalar(rim.length)
      }
    }
  }
  return {layers,sample,steps:shape.steps}
}

export function contours(body:Body,site:Station,visit:(triangles:Float32Array)=>void){
  const tract=registered(body,site)
  try{
    const {sample,layers,steps}=motion(tract,'inner',1000)
    const size=layers.reduce((n,o)=>n+o.count*3,0)
    const triangles=new Float32Array(size)
    for(let k=0;k<steps;k++){
      sample(k)
      let at=0
      for(const {points,faces,count}of layers){
        for(let i=0;i<count;i++,at+=3)points[faces[i]].toArray(triangles,at)
      }
      visit(triangles)
    }
  }finally{for(const mesh of tract.surfaces)mesh.geometry.dispose()}
}

export function lumen(tract:Tract,pad=1,side:'inner'|'outer'='inner'){
  const {layers,sample,steps}=motion(tract,side,1000/step)
  const bounds=new Box3()
  for(let k=0;k<steps;k++){
    sample(k)
    for(const {points}of layers)for(const p of points)bounds.expandByPoint(p)
  }
  const origin=bounds.min.floor().addScalar(-3)
  const size=bounds.max.ceil().sub(origin).addScalar(4)
  const cells=new Uint8Array(size.x*size.y*size.z)
  function fill(x:number,y:number,a:number,b:number){
    const low=Math.floor(a)-origin.z-pad,high=Math.ceil(b)-origin.z+1+pad
    for(let j=y-origin.y-pad;j<=y-origin.y+pad;j++)for(let i=x-origin.x-pad;i<=x-origin.x+pad;i++){
      const start=(j*size.x+i)*size.z
      cells.fill(1,start+low,start+high)
    }
  }
  for(let k=0;k<steps;k++){
    sample(k)
    for(const {points,faces}of layers)rasterize(points,faces,fill)
  }
  function inside(p:Vector3){
    const x=Math.round(p.x/step)-origin.x,y=Math.round(p.y/step)-origin.y,z=Math.round(p.z/step)-origin.z
    return x>=0&&y>=0&&z>=0&&x<size.x&&y<size.y&&z<size.z&&cells[(y*size.x+x)*size.z+z]===1
  }
  function clearance(p:Vector3,limit:number){
    const x=p.x/step-origin.x,y=p.y/step-origin.y,z=p.z/step-origin.z
    const r=limit/step+.69
    if(x<-r||y<-r||z<-r||x>=size.x+r||y>=size.y+r||z>=size.z+r)return limit
    if(inside(p))return 0
    let nearest=r*r
    for(let i=Math.max(0,Math.ceil(x-r));i<size.x&&i<=x+r;i++){
      for(let j=Math.max(0,Math.ceil(y-r));j<size.y&&j<=y+r;j++){
        const d=(i-x)**2+(j-y)**2
        if(d>=nearest)continue
        const base=(j*size.x+i)*size.z
        for(let k=Math.max(0,Math.ceil(z-r));k<size.z&&k<=z+r;k++){
          if(cells[base+k])nearest=Math.min(nearest,d+(k-z)**2)
        }
      }
    }
    return nearest===r*r?limit:Math.max(0,(Math.sqrt(nearest)-.69)*step)
  }
  return Object.assign(inside,{clearance})
}
