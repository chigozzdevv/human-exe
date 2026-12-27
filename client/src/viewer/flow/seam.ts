import { Box3,BufferGeometry,Float32BufferAttribute,Ray,ShapeUtils,Triangle,Vector2,Vector3 } from 'three'

type Face={tri:Triangle,box:Box3,cuts:Vector3[][]}
type Side={a:Vector3,b:Vector3,hits:Map<Face,Vector3>}
type Adjacency=Map<Vector3,Vector3[]>

function link(table:Adjacency,a:Vector3,b:Vector3){
  if(!table.has(a))table.set(a,[])
  if(!table.has(b))table.set(b,[])
  table.get(a)!.push(b)
  table.get(b)!.push(a)
}

function edges({a,b,c}:Triangle){return [[a,b],[b,c],[c,a]]}

function surface(geometry:BufferGeometry) {
  const attr=geometry.getAttribute('position')
  const vertices=Array.from({length:attr.count},(_,i)=>new Vector3().fromBufferAttribute(attr,i))
  const id=new Map(vertices.map((v,i)=>[v,i]))
  const box=new Box3().setFromPoints(vertices)
  const index=geometry.index!.array
  const near:Adjacency=new Map()
  const sides=new Map<number,Side>()
  function edge(a:Vector3,b:Vector3){
    const i=id.get(a)!,j=id.get(b)!
    const key=Math.min(i,j)*vertices.length+Math.max(i,j)
    if(!sides.has(key)){
      link(near,a,b)
      sides.set(key,{a,b,hits:new Map()})
    }
    return sides.get(key)!
  }
  const faces:Face[]=[]
  for(let i=0;i<index.length;i+=3){
    const tri=new Triangle(vertices[index[i]],vertices[index[i+1]],vertices[index[i+2]])
    for(const [a,b]of edges(tri))edge(a,b)
    faces.push({tri,box:new Box3().setFromPoints([tri.a,tri.b,tri.c]),cuts:[]})
  }
  return {vertices,box,near,edge,faces,id,geometry}
}
type Surface=ReturnType<typeof surface>

function crossings(s:Surface,face:Face,other:Face,into:Vector3[]){
  const ray=new Ray(),point=new Vector3()
  const t=other.tri
  for(const [a,b]of edges(face.tri)){
    const {hits}=s.edge(a,b)
    const prior=hits.get(other)
    if(prior){into.push(prior);continue}
    ray.origin.copy(a)
    ray.direction.subVectors(b,a)
    if(!ray.intersectTriangle(t.a,t.b,t.c,false,point)||point.distanceToSquared(a)>a.distanceToSquared(b))continue
    const v=point.clone()
    hits.set(other,v)
    into.push(v)
  }
}

function loops(neighbors:Adjacency){
  const result:Vector3[][]=[]
  const pending=new Set(neighbors.keys())
  for(const p of pending){
    const loop:Vector3[]=[]
    let v=p
    do{
      pending.delete(v)
      const next=neighbors.get(v)!
      if(next.length!==2)throw Error('Open vessel junction')
      const q=next[0]===loop.at(-1)?next[1]:next[0]
      loop.push(v)
      v=q
    }while(v!==p)
    result.push(loop)
  }
  return result
}

// Crossing the shared rim changes which side of the original wall is exposed.
function exposed(s:Surface,start:Vector3){
  const status=new Map<Vector3,boolean>([[start,true]])
  const queue=[start]
  for(const p of queue)for(const q of s.near.get(p)!){
    const keep=status.get(p) !== Boolean(s.edge(p,q).hits.size%2)
    if(status.has(q)){
      if(status.get(q)!==keep)throw Error('Inconsistent vascular rim')
      continue
    }
    status.set(q,keep)
    queue.push(q)
  }
  return status
}

// Improve thin triangles along a cut before the shared rim is rounded to float coordinates.
function triangulate(rings:Vector2[][]){
  const points=rings.flat()
  const faces=ShapeUtils.triangulateShape(rings[0],rings.slice(1))
  function quality(i:number,j:number,k:number){
    const a=points[i],b=points[j],c=points[k]
    const area=(b.x-a.x)*(c.y-a.y)-(c.x-a.x)*(b.y-a.y)
    return area/(a.distanceToSquared(b)+b.distanceToSquared(c)+c.distanceToSquared(a))
  }
  for(let pass=0;pass<faces.length;pass++){
    let changed=false
    const diagonals=new Map<number,number>()
    for(let i=0;i<faces.length;i++){
      const f=faces[i]
      for(let k=0;k<3;k++){
        const a=f[k],b=f[(k+1)%3],c=f[(k+2)%3]
        const neighbor=diagonals.get(b*points.length+a)
        diagonals.set(a*points.length+b,i)
        if(neighbor===undefined)continue
        const g=faces[neighbor]
        const m=g.indexOf(b)
        if(m<0||g[(m+1)%3]!==a)continue
        const d=g[(m+2)%3]
        const before=Math.min(quality(a,b,c),quality(b,a,d))
        const after=Math.min(quality(c,d,b),quality(d,c,a))
        if(after<=Math.max(0,before)+1e-10)continue
        faces[i]=[c,d,b]
        faces[neighbor]=[d,c,a]
        changed=true
        break
      }
    }
    if(!changed)break
  }
  return faces
}

function assemble(s:Surface,start:Vector3){
  const outside=exposed(s,start)
  const vertices:number[]=[],indices:number[]=[]
  const ids=new Map<Vector3,number>()
  const normal=new Vector3(),right=new Vector3(),up=new Vector3(),span=new Vector3()
  const attributes=Object.entries(s.geometry.attributes)
    .filter(([key])=>key!=='position'&&key!=='normal')
    .map(([key,input])=>({key,input,values:[] as number[]}))
  function append(p:Vector3,tri:Triangle){
    if(!ids.has(p)){
      ids.set(p,vertices.length/3)
      vertices.push(p.x,p.y,p.z)
      if(attributes.length){
        const index=s.id.get(p)
        const w=index===undefined?tri.getBarycoord(p,new Vector3()):null
        for(const {values,input} of attributes)for(let j=0;j<input.itemSize;j++){
          const at=(v:Vector3)=>input.getComponent(s.id.get(v)!,j)
          values.push(w?w.x*at(tri.a)+w.y*at(tri.b)+w.z*at(tri.c):input.getComponent(index!,j))
        }
      }
    }
    indices.push(ids.get(p)!)
  }
  for(const {tri,cuts}of s.faces){
    if(!cuts.length){
      if(outside.get(tri.a)===false)continue
      append(tri.a,tri)
      append(tri.b,tri)
      append(tri.c,tri)
      continue
    }
    const boundary:Adjacency=new Map()
    for(const [a,b]of cuts)link(boundary,a,b)
    let hole=true
    for(const [a,b]of edges(tri)){
      const hits=[...s.edge(a,b).hits.values()].sort((p,q)=>p.distanceToSquared(a)-q.distanceToSquared(a))
      if(hits.length)hole=false
      let current=a,keep=outside.get(a)!
      for(const q of hits){
        if(keep)link(boundary,current,q)
        current=q
        keep=!keep
      }
      if(keep)link(boundary,current,b)
    }
    const rings=loops(boundary)
    tri.getNormal(normal)
    right.subVectors(tri.b,tri.a).normalize()
    up.crossVectors(normal,right)
    const plane=(v:Vector3)=>{
      span.subVectors(v,tri.a)
      return new Vector2(span.dot(right),span.dot(up))
    }
    const regions=hole&&rings.length===2?[rings.sort((a,b)=>Number(b.includes(tri.a))-Number(a.includes(tri.a)))]:rings.map(r=>[r])
    for(const region of regions) {
      const coords=region.map(r=>r.map(plane))
      const points=region.flat()
      for(const face of triangulate(coords)){
        const [a,b,c]=face.map(i=>points[i])
        append(a,tri)
        append(b,tri)
        append(c,tri)
      }
    }
  }
  const out=new BufferGeometry()
  out.setAttribute('position',new Float32BufferAttribute(vertices,3))
  for(const {key,input,values}of attributes)out.setAttribute(key,new Float32BufferAttribute(values,input.itemSize))
  out.setIndex(indices)
  out.computeVertexNormals()
  return out
}

export function joinWalls(wall:BufferGeometry,tube:BufferGeometry,atStart:boolean|'both') {
  const a=surface(wall),b=surface(tube)
  const local=a.faces.filter(f=>b.box.intersectsBox(f.box))
  let center:Vector3|undefined
  for(const y of b.faces){
    if(!a.box.intersectsBox(y.box))continue
    for(const x of local){
      if(!x.box.intersectsBox(y.box))continue
      const pair:Vector3[]=[]
      crossings(a,x,y,pair)
      crossings(b,y,x,pair)
      if(!pair.length)continue
      if(pair.length!==2)throw Error('Ambiguous vessel boundary')
      center??=pair[0]
      x.cuts.push(pair)
      y.cuts.push(pair)
    }
  }
  if(!center)throw Error('Detached vessel wall')
  const origin=center
  const shell=new Set([a.faces.find(f=>f.cuts.length)!.tri.a])
  for(const p of shell)for(const n of a.near.get(p)!)shell.add(n)
  const far=Array.from(shell).reduce((v,p)=>p.distanceToSquared(origin)>v.distanceToSquared(origin)?p:v)
  const outside=atStart==='both'?b.vertices[Math.floor(b.vertices.length/2)]:atStart?b.vertices.at(-1)!:b.vertices[0]
  return {wall:assemble(a,far),tube:assemble(b,outside)}
}
