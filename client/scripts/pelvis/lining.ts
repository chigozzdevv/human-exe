import { Triangle, Vector3, MathUtils } from 'three'
import { surface } from '../alignment/surface.ts'
import { pelvicFrame } from '../../src/viewer/pelvis/fit.ts'
import type { ReferenceMesh } from '../reference.ts'

const world=pelvicFrame('female')

function boundaries(parts:ReferenceMesh[]) {
  let id=0
  const exact=new WeakMap<Vector3,number>()
  const inverse=world.clone().invert()
  const edges=new Map<string,[Vector3,Vector3]>()
  const faces:Triangle[]=[],dome:Triangle[]=[]
  const key=(p:Vector3)=>exact.get(p)!
  const cell=(v:Vector3)=>Math.floor(v.x*100)*1e11+Math.floor(v.y*100)*1e5+Math.floor(v.z*100)
  const grid=new Map<number,Vector3[]>()
  function join(v:Vector3) {
    const bucket=cell(v)
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++){
      const group=grid.get(bucket+i*1e11+j*1e5+k)
      if(group)for(const q of group)if(q.distanceToSquared(v)<1e-8)return q
    }
    if(!grid.has(bucket))grid.set(bucket,[])
    grid.get(bucket)!.push(v)
    exact.set(v,id++)
    return v
  }
  for(const part of parts){
    if(!/urinary_bladder|ureteral_orifice/.test(part.name))continue
    const {positions,indices}=part
    const vertices=Array.from({length:positions.length/3},(_,i)=>{
      const v=new Vector3().fromArray(positions,i*3).applyMatrix4(world).multiplyScalar(1000)
      const aligned=join(v)
      if(aligned!==v)aligned.clone().multiplyScalar(.001).applyMatrix4(inverse).toArray(positions,i*3)
      return aligned
    })
    for(let i=0;i<indices.length;i+=3){
      const a=vertices[indices[i]],b=vertices[indices[i+1]],c=vertices[indices[i+2]]
      if(a===b||b===c||a===c)continue
      const face=new Triangle(a,b,c)
      faces.push(face)
      if(part.name.endsWith('_dome'))dome.push(face)
      for(const [p,q]of [[a,b],[b,c],[c,a]]){
        const k=key(p),j=key(q)
        if(!edges.delete(j+'/'+k))edges.set(k+'/'+j,[p,q])
      }
    }
  }
  const next=new Map(edges.values()),loops:Vector3[][]=[]
  if(next.size!==edges.size)throw Error('Branched bladder boundary')
  while(next.size){
    const first=next.keys().next().value!
    const loop=[]
    let p=first
    do{
      const q=next.get(p)
      if(!q)throw Error('Open bladder boundary')
      loop.push(p)
      next.delete(p)
      p=q
    }while(p!==first)
    loops.push(loop)
  }
  loops.sort((a,b)=>b.length-a.length)
  if(loops.map(v=>v.length).join(',')!=='258,19,18,13')throw Error('Unexpected female bladder landmarks')
  return {loops,dome:surface(dome),faces}
}

// The female atlas omits the inner dome, so loft its free rim beneath the sampled outer surface.
export function lining(parts:ReferenceMesh[]):ReferenceMesh {
  const {loops,dome,faces}=boundaries(parts)
  const roof=loops[0]
  const axis=new Vector3(0,1,-.65).normalize(),inward=axis.clone().negate()
  const center=new Vector3(0,879,-27)
  const patch:Triangle[]=[]
  function sample(index:number,t:number){
    const k=3+Math.round(33*t)
    const p=new Vector3()
    for(let i=-k;i<=k;i++)p.add(roof[(index+i+roof.length)%roof.length])
    p.divideScalar(2*k+1).lerp(center,t)
    const from=p.clone().addScaledVector(axis,30)
    const clearance=30-dome.distance(from,inward)
    if(!Number.isFinite(clearance))throw Error('Inner dome missed the atlas surface')
    const lift=Math.max((clearance-1.2)*MathUtils.smoothstep(t,.02,.161),clearance*.49)
    return p.addScaledVector(axis,lift)
  }
  let rim=roof
  for(let j=1;j<26;j++){
    const row=roof.map((_,i)=>sample(i,j/26))
    for(let i=0;i<rim.length;i++){
      const k=(i+1)%rim.length
      patch.push(new Triangle(rim[k],rim[i],row[i]),new Triangle(rim[k],row[i],row[k]))
    }
    rim=row
  }
  function close(ring:Vector3[],p:Vector3){
    for(let i=0;i<ring.length;i++)patch.push(new Triangle(ring[(i+1)%ring.length],ring[i],p))
  }
  close(rim,sample(0,1))
  const tissue=surface([...faces,...patch])
  if(patch.some(t=>t.getArea()<1e-10||tissue.intersects(t)))throw Error('Overlapping bladder lining')
  const positions:number[]=[],indices:number[]=[]
  const lookup=new Map<Vector3,number>()
  const local=world.clone().invert()
  for(const {a,b,c}of patch)for(const p of [a,b,c]){
    if(!lookup.has(p)){
      lookup.set(p,positions.length/3)
      positions.push(...p.clone().multiplyScalar(.001).applyMatrix4(local).toArray())
    }
    indices.push(lookup.get(p)!)
  }
  return {name:'fundus_of_urinary_bladder_lining',positions:Float32Array.from(positions),indices:Uint32Array.from(indices)}
}
