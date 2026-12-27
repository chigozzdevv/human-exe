import { Box3, BufferAttribute, BufferGeometry, CatmullRomCurve3, Quaternion, Vector3 } from 'three'

// Continue both surfaces of the annular opening along the same tangent as the source arteriole.
export function extendVessel(geometry:BufferGeometry,incoming:boolean) {
  const axis=(incoming?new Vector3(.526,.85,.025):new Vector3(.396,.64,.675)).normalize()
  const pos=geometry.attributes.position,indices=geometry.index!.array
  const points=Array.from({length:pos.count},(_,i)=>new Vector3().fromBufferAttribute(pos,i))
  const d=points.map(p=>p.dot(axis))
  const end=Math.max(...d)
  function slice(offset:number) {
    const plane=end-offset
    const edges=new Map<number,number>(),boundary:number[][]=[],faces:number[]=[]
    const count=d.length
    for(let i=0;i<indices.length;i+=3) {
      const clipped:number[]=[]
      for(let j=0;j<3;j++) {
        const a=indices[i+j],b=indices[i+(j+1)%3]
        if(d[a]<=plane) clipped.push(a)
        if((d[a]<=plane)===(d[b]<=plane)) continue
        const key=Math.min(a,b)*count+Math.max(a,b)
        if(!edges.has(key)) {
          const p=points[a].clone().lerp(points[b],(plane-d[a])/(d[b]-d[a]))
          edges.set(key,points.push(p)-1)
        }
        clipped.push(edges.get(key)!)
      }
      for(let j=1;j<clipped.length-1;j++) faces.push(clipped[0],clipped[j],clipped[j+1])
      for(let j=0;j<clipped.length;j++) {
        const a=clipped[j],b=clipped[(j+1)%clipped.length]
        if(a>=count && b>=count) boundary.push([a,b])
      }
    }
    const rim=[...edges.values()]
    const center=new Box3().setFromPoints(rim.map(i=>points[i])).getCenter(new Vector3())
    center.addScaledVector(axis,plane-center.dot(axis))
    return {boundary,faces,rim,center}
  }
  const {boundary,faces,rim,center}=slice(3.43)
  const along=(x:number,y:number,z:number)=>new Vector3(x,y,z).add(center)
  const path=new CatmullRomCurve3([center,center.clone().addScaledVector(axis,6),
    ...(incoming?[along(9,16,-1.5),along(15,32,-4),along(42,65,-19)]:
      [along(5,11,8),along(1,21,10),along(-14,22,6),
      new Vector3(-26,32,5),new Vector3(-36.5,11,2),new Vector3(-37,-10,2)])])
  let last=rim
  const ids=new Map(rim.map((index,i)=>[index,i]))
  const q=new Quaternion()
  const count=incoming?32:86
  for(let i=1;i<=count;i++){
    const t=i/count
    q.setFromUnitVectors(axis,path.getTangent(t))
    const c=path.getPoint(t)
    const next=rim.map(id=>points.push(points[id].clone().sub(center).applyQuaternion(q).add(c))-1)
    for(const [x,y] of boundary){
      const a=ids.get(x)!,b=ids.get(y)!
      faces.push(last[b],last[a],next[a],next[a],next[b],last[b])
    }
    last=next
  }
  const packed:number[]=[],remap=new Map<number,number>()
  const index=faces.map(i=>{
    if(!remap.has(i)) {
      remap.set(i,remap.size)
      packed.push(points[i].x,points[i].y,points[i].z)
    }
    return remap.get(i)!
  })
  geometry.setIndex(index)
  geometry.setAttribute('position',new BufferAttribute(new Float32Array(packed),3))
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  const course=Array.from({length:16},(_,i)=>slice(18.5-i*.942).center)
  const lumen=new CatmullRomCurve3([...course,...path.points])
  return {lumen,opening:rim.length,rim:last.map(i=>points[i])}
}
