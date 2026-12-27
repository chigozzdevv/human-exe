import Kernel from 'manifold-3d'
import { Vector3, type Mesh } from 'three'
import { vertices } from './surface.ts'

const api=await Kernel()
api.setup()
export const {Manifold}=api
export type Solid=InstanceType<typeof Manifold>

export function indexed(positions:Float32Array,indices:Uint32Array){
  return new Manifold(new api.Mesh({numProp:3,vertProperties:positions,triVerts:indices}))
}

export function solid(mesh:Mesh){
  const index=new Map<string,number>()
  const coordinates:number[]=[]
  const weld=vertices(mesh).map(p=>{
    const key=p.toArray().map(v=>Math.round(v*20000)).join()
    if(!index.has(key)){
      index.set(key,coordinates.length/3)
      coordinates.push(p.x,p.y,p.z)
    }
    return index.get(key)!
  })
  const model=new api.Mesh({numProp:3,vertProperties:Float32Array.from(coordinates),
    triVerts:Uint32Array.from(mesh.geometry.index!.array,i=>weld[i])})
  model.merge()
  return new Manifold(model)
}

export function loft(rows:Vector3[][]){
  const n=rows[0].length
  const coords=Float32Array.from(rows.flatMap(r=>r.flatMap(p=>p.toArray())))
  const indices:number[]=[]
  for(let j=0;j<rows.length-1;j++){
    for(let i=0;i<n;i++){
      const a=j*n+i,b=j*n+(i+1)%n
      indices.push(a,b,a+n,b,b+n,a+n)
    }
  }
  const end=(rows.length-1)*n
  for(let i=1;i<n-1;i++){
    indices.push(0,i+1,i,end,end+i,end+i+1)
  }
  return new Manifold(new api.Mesh({numProp:3,vertProperties:coords,triVerts:Uint32Array.from(indices)}))
}

export function sleeve(path:Vector3[],radius:number,sides=14) {
  const x=new Vector3(0,1,0),y=new Vector3(),d=new Vector3()
  const rows=path.map((p,i)=>{
    d.subVectors(path[Math.min(i+1,path.length-1)],path[Math.max(0,i-1)]).normalize()
    if(Math.abs(x.dot(d))>.98)x.set(0,0,1)
    x.addScaledVector(d,-d.dot(x)).normalize()
    y.crossVectors(d,x)
    return Array.from({length:sides},(_,k)=>{
      const t=2*Math.PI*k/sides
      return p.clone().addScaledVector(x,radius*Math.cos(t)).addScaledVector(y,radius*Math.sin(t))
    })
  })
  return loft(rows)
}

export function carve(base:Solid,tools:Solid[]){
  const model=Manifold.difference([base,...tools])
  if(model.status()!=='NoError'||model.isEmpty())throw Error('Invalid reconstructed opening')
  return model
}
