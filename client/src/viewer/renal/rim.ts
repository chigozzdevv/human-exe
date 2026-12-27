import { Vector3, type Mesh } from 'three'

export function rim(part:Mesh,seed:Vector3) {
  const pos=part.geometry.attributes.position
  const points=Array.from({length:pos.count},(_,i)=>new Vector3().fromBufferAttribute(pos,i).multiplyScalar(1000))
  const index=part.geometry.index!.array
  const edges=new Map<number,[number,number]>()
  for(let i=0;i<index.length;i+=3)for(let j=0;j<3;j++){
    const a=index[i+j],b=index[i+(j+1)%3]
    if(!edges.delete(points.length*b+a))edges.set(points.length*a+b,[a,b])
  }
  const ends=new Map(edges.values()),rings=[]
  while(ends.size){
    const first=ends.keys().next().value!
    const ring:Vector3[]=[]
    let i=first
    do{
      if(!ends.has(i))throw Error('Broken ureteral rim')
      ring.push(points[i])
      const j=ends.get(i)!
      ends.delete(i)
      i=j
    }while(i!==first)
    const center=ring.reduce((v,p)=>v.add(p),new Vector3()).divideScalar(ring.length)
    const area=new Vector3()
    for(const [i,p] of ring.entries())area.add(new Vector3().crossVectors(p.clone().sub(center),ring[(i+1)%ring.length].clone().sub(center)))
    if(center.distanceTo(seed)<4.8)rings.push({center,ring,area:area.length()*.5,normal:area.normalize()})
  }
  if(!rings.length)throw Error('Missing rim near '+seed.toArray().join(', ')+' on '+part.name)
  return rings.sort((a,b)=>b.area-a.area)[0]
}
