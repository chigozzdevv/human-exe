import { Box3, Vector3 } from 'three'
import { Manifold } from '../alignment/solid.ts'
import type { Patch } from './regions.ts'

export type Axis={p:Vector3,r:number}
const key=(x:number,y:number,z:number)=>x+4096*(y+4096*z)
const voxel=(n:number)=>Math.floor(n/8)

function segment(a:Axis,b:Axis) {
  const {x,y,z}=a.p
  const v=b.p.clone().sub(a.p)
  const d=v.lengthSq()
  const factor=1/Math.max(.000001,d)
  return (qx:number,qy:number,qz:number)=>{
    const px=qx-x,py=qy-y,pz=qz-z
    const fraction=(px*v.x+py*v.y+pz*v.z)*factor
    const t=Math.min(1,Math.max(0,fraction))
    const distance=Math.sqrt(Math.max(0,px*px+py*py+pz*pz-d*t*(2*fraction-t)))
    return a.r+t*(b.r-a.r)-distance
  }
}

function extract(volume:InstanceType<typeof Manifold>):Patch {
  const mesh=volume.getMesh()
  const points:Vector3[]=[]
  for(let i=0;i<mesh.vertProperties.length;i+=mesh.numProp)points.push(new Vector3().fromArray(mesh.vertProperties,i))
  return {points,faces:Array.from(mesh.triVerts)}
}

export function envelope(rows:Axis[],resolution=.84,tolerance=.037) {
  const bounds=new Box3()
  const grid=new Map<number,ReturnType<typeof segment>[]>()
  for(let i=1;i<rows.length;i++){
    const a=rows[i-1],b=rows[i]
    const fill=segment(a,b)
    const box=new Box3().expandByPoint(a.p).expandByPoint(b.p).expandByScalar(Math.max(a.r,b.r)+resolution*2)
    bounds.union(box)
    for(let x=voxel(box.min.x);x<=voxel(box.max.x);x++)
      for(let y=voxel(box.min.y);y<=voxel(box.max.y);y++)
        for(let z=voxel(box.min.z);z<=voxel(box.max.z);z++){
          const at=key(x,y,z)
          const group=grid.get(at)??[]
          group.push(fill)
          grid.set(at,group)
        }
  }
  const implicit=([x,y,z]:number[])=>{
    const entries=grid.get(key(voxel(x),voxel(y),voxel(z)))
    let f=-20
    if(entries)for(const distance of entries)f=Math.max(f,distance(x,y,z))
    return f
  }
  const raw=Manifold.levelSet(implicit,{min:bounds.min.toArray(),max:bounds.max.toArray()},resolution,0,.016)
  const mesh=raw.simplify(tolerance)
  try {
    if(mesh.isEmpty()||mesh.status()!=='NoError')throw Error('Invalid vessel envelope')
    return extract(mesh)
  } finally {
    mesh.delete()
    raw.delete()
  }
}

export function contour(rows:Axis[],sides:number) {
  const points:Vector3[]=[],faces:number[]=[]
  const axis=new Vector3(),bitangent=new Vector3()
  const normal=new Vector3()
  const radial=new Vector3()
  const add=(p:Vector3,r:number)=>{
    const start=points.length
    for(let j=0;j<sides;j++){
      const a=j*Math.PI*2/sides
      radial.copy(normal).multiplyScalar(r*Math.cos(a)).addScaledVector(bitangent,r*Math.sin(a))
      points.push(p.clone().add(radial))
      const v=start+j,w=start+(j+1)%sides
      if(start>0)faces.push(v-sides,w-sides,v,v,w-sides,w)
    }
  }
  const tip=(i:number,offset:number,sign:number)=>{
    const {p,r}=rows[i]
    const k=points.push(p.clone().addScaledVector(axis,sign*r))-1
    for(let j=0;j<sides;j++) {
      const a=offset+j,b=offset+(j+1)%sides
      if(sign>0)faces.push(a,b,k)
      else faces.push(b,a,k)
    }
  }
  let mouth=new Vector3()
  for(let i=0;i<rows.length;i++){
    const {p,r}=rows[i]
    const before=rows[i-1]?.p??p,after=rows[i+1]?.p??p
    axis.subVectors(p,before).normalize().add(new Vector3().subVectors(after,p).normalize()).normalize()
    if(!i){
      mouth=axis.clone()
      normal.set(1,0,0)
      if(Math.abs(axis.x)>.78)normal.set(0,1,0)
    }
    normal.addScaledVector(axis,-normal.dot(axis)).normalize()
    bitangent.crossVectors(axis,normal)
    if(!i)for(let j=4;j>0;j--){
      const a=Math.PI*j/10
      add(p.clone().addScaledVector(axis,-r*Math.sin(a)),r*Math.cos(a))
    }
    add(p,r)
    if(i===rows.length-1)for(let j=1;j<=4;j++){
      const a=Math.PI*j/10
      add(p.clone().addScaledVector(axis,r*Math.sin(a)),r*Math.cos(a))
    }
  }
  tip(rows.length-1,points.length-sides,1)
  axis.copy(mouth)
  tip(0,0,-1)
  return {points,faces}
}
