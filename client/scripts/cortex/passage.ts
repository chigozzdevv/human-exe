import { queue } from '../../src/viewer/queue.ts'
import { capillary,cellSurface } from '../../src/viewer/flow/cortex.ts'
import { type Grid } from './archive.ts'
import { map3,type Volume } from './volume.ts'

export function passages(v:Volume,count=6) {
  const {nx,ny,nz,delta,zero,voxels}=v
  const plane=nx*ny
  const xyz=(k:number):Grid=>[k%nx,Math.floor(k/nx)%ny,Math.floor(k/plane)]
  const position=(k:number)=>{
    const u=xyz(k)
    return map3(j=>(u[j]*delta[j]+zero[j])*.001)
  }
  const from=capillary.toArray(),to=cellSurface.toArray()
  function cell(p:number[]) {
    const [x,y,z]=map3(j=>Math.round((p[j]*1000-zero[j])/delta[j]))
    return x+y*nx+z*plane
  }
  const start=cell(from),end=cell(to)
  if(voxels[start]||voxels[end])throw Error('The exchange anchors intersect labelled tissue')
  const offsets=[1,-1,nx,-nx,plane,-plane]
  const [a,b,c]=xyz(start),[tx,ty,tz]=xyz(end)
  const dx=tx-a,dy=ty-b,dz=tz-c
  const scale=1/(dx*dx+dy*dy+dz*dz)
  const radius=52
  const penalty=new Uint8Array(voxels.length)
  const parent=new Int32Array(voxels.length)
  const scores=new Int32Array(voxels.length)
  const touched:number[]=[]
  function allowed(i:number){
    const x=i%nx,y=Math.floor(i/nx)%ny,z=Math.floor(i/plane)
    if(x<1||x>=nx-1||y<1||y>=ny-1||z<1||z>=nz-1)return false
    const t=((x-a)*dx+(y-b)*dy+(z-c)*dz)*scale
    return t>=-.009&&t<=1.01&&(x-a-t*dx)**2+(y-b-t*dy)**2+(z-c-t*dz)**2<radius*radius
  }
  function straight(i:number,j:number){
    const p=xyz(i),q=xyz(j)
    const delta=map3(k=>q[k]-p[k])
    const step=map3(k=>Math.sign(delta[k])*[1,nx,plane][k])
    const half=map3(k=>delta[k]?.5/Math.abs(delta[k]):Infinity)
    const t=half.slice()
    while(i!==j){
      const d=Math.min(...t)
      const choices=[0]
      for(let k=0;k<3;k++)if(t[k]<d+1e-9){
        for(let m=0,n=choices.length;m<n;m++)choices.push(choices[m]+step[k])
        t[k]+=2*half[k]
      }
      for(const shift of choices)if(voxels[i+shift])return false
      i+=choices.at(-1)!
    }
    return true
  }
  function search() {
    for(const i of touched)scores[i]=0
    touched.length=0
    const q=queue<{index:number,total:number,score:number}>()
    q.push({index:start,total:1,score:1})
    scores[start]=1
    parent[start]=-1
    while(q.heap.length) {
      const {index,score}=q.pop()
      if(scores[index]!==score)continue
      if(index===end)break
      for(const shift of offsets){
        const i=index+shift
        if(voxels[i])continue
        const next=score+10+penalty[i]
        if(scores[i]&&scores[i]<=next||!allowed(i))continue
        if(!scores[i])touched.push(i)
        scores[i]=next
        parent[i]=index
        const x=i%nx,y=Math.floor(i/nx)%ny,z=Math.floor(i/plane)
        const dist=Math.abs(x-tx)+Math.abs(y-ty)+Math.abs(z-tz)
        q.push({index:i,total:next+13*dist,score:next})
      }
    }
    if(!scores[end])throw Error('No open path to the neuronal membrane')
    const path:number[]=[]
    for(let i=end;i!==-1;i=parent[i]){
      path.push(i)
      for(let z=-5;z<=5;z++)for(let y=-5;y<=5;y++)for(let x=-5;x<=5;x++){
        const j=i+x+y*nx+z*plane
        penalty[j]=Math.max(penalty[j],Math.max(0,36-x*x-y*y-z*z))
      }
    }
    path.reverse()
    const result:Grid[]=[from]
    for(let k=0;k<path.length;){
      result.push(position(path[k]))
      if(k===path.length-1)break
      let j=Math.min(k+20,path.length-1)
      while(j>k+1&&!straight(path[k],path[j]))j--
      k=j
    }
    result.push(to)
    for(let i=1;i<result.length;i++){
      const a=result[i-1],b=result[i]
      for(let j=0;j<=600;j++){
        const t=j/600
        if(v.at(a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t))
          throw Error('Path intersects segmented H01 tissue')
      }
    }
    return result
  }
  return Array.from({length:count},search)
}
