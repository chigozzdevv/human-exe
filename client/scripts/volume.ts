import { MeshoptSimplifier } from 'meshoptimizer'

type Volume={
  nx:number,ny:number,nz:number
  delta:readonly number[]
  zero:readonly number[]
  voxels:Float64Array|Uint8Array
}

export function islands(v:Volume,keep:Uint8Array,minimum:number){
  const {nx,ny,voxels}=v
  const queue=new Int32Array(keep.length)
  const offsets=[-1,1,-nx,nx,-nx*ny,nx*ny]
  for(let j=0;j<keep.length;j++)if(keep[j]===1) {
    queue[0]=j
    keep[j]=2
    let i=0,n=1
    while(i<n){
      const k=queue[i++]
      for(const d of offsets) {
        const h=k+d
        if(Math.abs(d)===1&&Math.floor(k/nx)!==Math.floor(h/nx))continue
        if(Math.abs(d)===nx&&Math.floor(k/(nx*ny))!==Math.floor(h/(nx*ny)))continue
        if(keep[h]===1&&voxels[h]===voxels[k]){
          keep[h]=2
          queue[n++]=h
        }
      }
    }
    if(n<minimum)for(let i=0;i<n;i++)keep[queue[i]]=0
  }
}

function relax(vertices:Float32Array,indices:Uint32Array,steps:number) {
  const sum=new Float32Array(vertices.length),n=new Uint16Array(vertices.length/3)
  for(let j=0;j<steps;j++) {
    sum.fill(0)
    for(let i=0;i<indices.length;i++){
      const a=indices[i],b=indices[i%3===2?i-2:i+1]
      if(j===0)n[a]++
      for(let k=0;k<3;k++)sum[3*a+k]+=vertices[3*b+k]
    }
    for(let i=0;i<n.length;i++)if(n[i])for(let k=i*3;k<i*3+3;k++)
      vertices[k]+=.47*(sum[k]/n[i]-vertices[k])
  }
}

function contour(v:Volume,mask:Uint8Array) {
  const {nx,ny,nz,delta,zero}=v
  const dx=1,dy=nx,dz=nx*ny
  const corners=[0,dx,dy,dy+dx,dz,dz+dx,dz+dy,dz+dy+dx]
  const edges=[[0,1],[0,2],[0,4],[1,3],[1,5],[2,3],[2,6],[3,7],[4,5],[4,6],[5,7],[6,7]]
  const coord=(i:number,j:number)=>i>>j&1
  const lookup=Array.from({length:256},(_,key)=>{
    const center=[0,0,0]
    let n=0
    for(const [a,b] of edges)if(((key>>a)^(key>>b))&1) {
      for(let j=0;j<3;j++)center[j]+=coord(a,j)+coord(b,j)
      n+=2
    }
    return center.map(x=>x/n)
  })
  const pos:number[]=[],tri:number[]=[]
  const ids=new Int32Array(2*dz)
  function face(i:number,u:number,w:number,flip:boolean){
    const a=ids[i%(2*dz)],b=ids[(i-u)%(2*dz)],c=ids[(i-u-w)%(2*dz)],d=ids[(i-w)%(2*dz)]
    if(flip)tri.push(a,c,b,a,d,c)
    else tri.push(a,b,c,a,c,d)
  }
  for(let z=0;z<nz-1;z++)for(let y=0;y<ny-1;y++)for(let x=0;x<nx-1;x++) {
    const i=x+nx*y+dz*z
    let key=0
    for(let k=0;k<8;k++)if(mask[i+corners[k]])key|=1<<k
    if(key===0||key===255)continue
    ids[i%(2*dz)]=pos.length/3
    const [u,w,h]=lookup[key]
    pos.push((zero[0]+(x+u)*delta[0])*.001,(zero[1]+(y+w)*delta[1])*.001,(zero[2]+(z+h)*delta[2])*.001)
    const flip=(key&1)===0
    const change=flip?key:255-key
    if(y&&z&&(change&2))face(i,dy,dz,flip)
    if(z&&x&&(change&4))face(i,dz,dx,flip)
    if(x&&y&&(change&16))face(i,dx,dy,flip)
  }
  return {points:Float32Array.from(pos),faces:Uint32Array.from(tri)}
}

export function surface(name:string,v:Volume,select:(id:number,index:number)=>boolean,budget:number,minimum:number,smooth=4,focus=0){
  const mask=new Uint8Array(v.voxels.length)
  for(let i=0;i<mask.length;i++)if(select(v.voxels[i],i))mask[i]=1
  islands(v,mask,minimum)
  const {points,faces}=contour(v,mask)
  if(!faces.length)throw Error('No surface for '+name)
  relax(points,faces,smooth)
  // A radial expansion in the error metric keeps the original samples near the lens.
  const metric=focus>0?points.slice():points
  if(focus>0)for(let i=0;i<points.length;i+=3){
    const r=Math.hypot(points[i],points[i+1],points[i+2])
    const s=1+12/(1+r/focus)
    for(let j=i;j<i+3;j++)metric[j]*=s
  }
  const [indices]=MeshoptSimplifier.simplify(faces,metric,3,Math.min(budget*3,faces.length),.007)
  const [map,count]=MeshoptSimplifier.compactMesh(indices)
  const positions=new Float32Array(3*count)
  for(let i=0;i<map.length;i++)if(map[i]<count)for(let j=0;j<3;j++)positions[map[i]*3+j]=points[i*3+j]
  console.log(name,faces.length/3,indices.length/3)
  if(smooth>2)relax(positions,indices,2)
  return {name,positions,indices}
}
