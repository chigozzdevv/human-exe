import { Box3,BufferGeometry,Vector3,BufferAttribute } from 'three'

export function seal(source:BufferGeometry) {
  const points=source.attributes.position
  const n=points.count
  const edges=new Map<number,number>()
  const tri=source.index!.array
  for(let i=0;i<tri.length;i++){
    const a=tri[i],b=tri[i%3===2?i-2:i+1]
    const key=Math.min(a,b)*n+Math.max(a,b)
    edges.set(key,(edges.get(key)??0)+Math.sign(b-a))
  }
  const gaps:number[][]=[]
  for(const [key,winding] of edges)if(winding) {
    const a=Math.floor(key/n),b=key%n
    if(Math.abs(winding)!==1)throw Error('Ambiguous capillary boundary')
    gaps.push(winding>0?[a,b]:[b,a])
  }
  if(!gaps.length)return source
  const closed=Array.from(tri)
  const vertices=Array.from(points.array)
  while(gaps.length){
    const [start,to]=gaps.shift()!
    const loop=[start]
    let cursor=to
    while(cursor!==start){
      loop.push(cursor)
      const j=gaps.findIndex(edge=>edge[0]===cursor)
      if(j<0)throw Error('Open capillary boundary')
      cursor=gaps.splice(j,1)[0][1]
    }
    const outline=loop.map(i=>new Vector3().fromBufferAttribute(points,i))
    if(new Box3().setFromPoints(outline).getSize(new Vector3()).length()>2)
      throw Error('Capillary defect exceeds repair tolerance')
    const center=outline.reduce((s,p)=>s.add(p),new Vector3()).divideScalar(loop.length)
    const id=vertices.length/3
    vertices.push(center.x,center.y,center.z)
    for(const [k,v] of loop.entries())closed.push(v,id,loop[(k+1)%loop.length])
  }
  return new BufferGeometry().setAttribute('position',new BufferAttribute(Float32Array.from(vertices),3)).setIndex(closed)
}
