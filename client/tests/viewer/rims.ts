import assert from 'node:assert/strict'
import { Triangle,Vector3,type BufferGeometry } from 'three'
import { surface } from '../../scripts/alignment/surface.ts'

type Edge={a:number,b:number,part:number}
type Port={geometry:BufferGeometry,open:number,rims:number}

export function joined(wall:BufferGeometry,ports:Port[]) {
  const ids=new Map<string,number>()
  const vertices:Vector3[]=[]
  const edges=new Map<number,Edge>()
  const faces:Triangle[]=[]
  const shapes=[wall,...ports.map(p=>p.geometry)]
  const n=shapes.reduce((s,g)=>s+g.attributes.position.count,0)
  for(const [part,shape] of shapes.entries()){
    const p=shape.attributes.position
    const table=Array.from({length:p.count},(_,i)=>{
      const point=new Vector3().fromBufferAttribute(p,i)
      const key=point.toArray().join(',')
      if(!ids.has(key))ids.set(key,vertices.push(point)-1)
      return ids.get(key)!
    })
    const indices=shape.index!.array
    for(let i=0;i<indices.length;i++){
      const a=table[indices[i]],b=table[indices[i%3===2?i-2:i+1]]
      assert.notEqual(a,b)
      assert.ok(!edges.has(a*n+b),'Repeated directed edge')
      edges.set(a*n+b,{a,b,part})
      if(i%3===0)faces.push(new Triangle(vertices[a],vertices[b],vertices[table[indices[i+2]]]))
    }
  }
  for(const [i,port]of ports.entries()){
    let exposed=0,count=0
    const ring=new Map<number,number>()
    for(const {a,b,part}of edges.values()){
      if(part!==i+1)continue
      const reverse=edges.get(b*n+a)
      if(!reverse)exposed++
      else if(reverse.part===0){
        assert.ok(!ring.has(a),'Forked opening')
        ring.set(a,b)
      }else assert.equal(reverse.part,part)
    }
    assert.equal(exposed,port.open,'Unmatched outlet edges')
    for(const [start] of ring){
      let v=start,length=0
      do{
        const next=ring.get(v)
        assert.ok(next!==undefined,'Broken rim')
        ring.delete(v)
        v=next
        length++
      }while(v!==start)
      assert.ok(length>=3)
      count++
    }
    assert.equal(count,port.rims)
  }
  const hull=surface(faces)
  assert.ok(!faces.some(hull.intersects),'Folded lumen after joining')
  function shared(p:Vector3){
    const id=ids.get(p.toArray().join(','))
    return id===undefined?p:vertices[id]
  }
  return {...hull,shared}
}
