import assert from 'node:assert/strict'
import { Triangle,Vector3,type BufferGeometry } from 'three'
import type { Area } from '../../src/viewer/flow/pial.ts'
import { surface } from '../../scripts/alignment/surface.ts'
import type { joined } from './rims.ts'

export function checkFeed(area:Area,hull:ReturnType<typeof joined>,ends:BufferGeometry[]){
  const {position}=area.surface.attributes,faces=area.surface.index!.array
  const count=position.count
  const outlets=new Map<number,Vector3>()
  const required=new Set<number>()
  for(const [k,g] of ends.entries()){
    const matches=new Map<Vector3,number>()
    for(const i of area.inlet[k]){
      const p=new Vector3().fromBufferAttribute(position,i)
      const q=hull.shared(p)
      assert.notEqual(p,q,'Detached cortical supply or return')
      matches.set(q,i)
      outlets.set(i,q)
    }
    const v=g.attributes.position,idx=g.index!.array
    const ids=Array.from({length:v.count},(_,i)=>matches.get(hull.shared(new Vector3().fromBufferAttribute(v,i))))
    for(let i=0;i<idx.length;i++){
      const a=ids[idx[i]],b=ids[idx[i%3===2?i-2:i+1]]
      if(a!==undefined&&b!==undefined)required.add(b*count+a)
    }
  }
  assert.equal(required.size,16)
  const t=new Triangle(),a=new Vector3(),b=new Vector3(),c=new Vector3()
  const point=(i:number,p:Vector3)=>outlets.get(i)??p.fromBufferAttribute(position,i)
  for(let i=0;i<faces.length;i+=3){
    const p=faces[i],q=faces[i+1],r=faces[i+2]
    if(required.size){
      required.delete(p*count+q)
      required.delete(q*count+r)
      required.delete(r*count+p)
    }
    t.a=point(p,a)
    t.b=point(q,b)
    t.c=point(r,c)
    assert.ok(!hull.intersects(t),'Cortical tree intersects the primary circulation')
  }
  assert.equal(required.size,0)
}

export function checkTree(area:Area){
  const {position}=area.surface.attributes,faces=area.surface.index!.array
  const n=position.count
  const vertices=Array.from({length:n},(_,i)=>new Vector3().fromBufferAttribute(position,i))
  const triangles:Triangle[]=[],edges=new Set<number>()
  function add(a:number,b:number,c:number){
    const triangle=new Triangle(vertices[a],vertices[b],vertices[c])
    assert.ok(triangle.getArea()>0)
    triangles.push(triangle)
    for(const key of [a*n+b,b*n+c,c*n+a]){
      assert.ok(!edges.has(key),'Repeated cortical edge')
      edges.add(key)
    }
  }
  for(let i=0;i<faces.length;i+=3)add(faces[i],faces[i+1],faces[i+2])
  // Close only the two external openings so ray parity tests the entire internal circuit.
  for(const ring of area.inlet)for(let i=1;i<ring.length-1;i++)add(ring[0],ring[i+1],ring[i])
  for(const key of edges)assert.ok(edges.has(key%n*n+Math.floor(key/n)),'Open cortical wall')
  assert.equal(n-edges.size/2+triangles.length,2-2*(area.links.length-1))
  const tree=surface(triangles)
  assert.ok(!triangles.some(tree.intersects),'Intersecting cortical walls')
  const curves=[...area.supply.curves.slice(1),...area.drain.curves.slice(1),...area.links.map(s=>s.path)]
  const p=new Vector3()
  for(const path of curves)for(const t of [.2,.33,.5,.66,.8,1]){
    path.getPoint(t,p).multiplyScalar(1e6)
    assert.ok(tree.inside(p),'Tracer outside the pial lumen at '+p.toArray())
  }
}
