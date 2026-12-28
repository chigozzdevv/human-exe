import { BufferAttribute,BufferGeometry,DynamicDrawUsage,Vector3 } from 'three'
import type { Storage } from './storage.ts'

type Node={p:Vector3,edge:boolean,id:number,area:number,height:number,room:number}
type Segment={a:Node,b:Node}
const key=(i:number,j:number)=>Math.min(i,j)*0x100000+Math.max(i,j)
const pitch=.0054
const sq=(x:number)=>x*x

function perimeter(triangles:Vector3[]){
  const map=new Map<Vector3,Node>(),boundary=new Map<number,Segment>()
  const nodes:Node[]=[]
  const point=(p:Vector3)=>{
    const v:Node={p,id:nodes.length,edge:true,area:0,height:0,room:0}
    nodes.push(v)
    return v
  }
  const faces=triangles.map(p=>{
    let v=map.get(p)
    if(!v)map.set(p,v=point(p))
    return v
  })
  for(let i=0;i<faces.length;i+=3)for(let j=0;j<3;j++){
    const a=faces[i+j],b=faces[i+(j+1)%3]
    const k=key(a.id,b.id)
    if(!boundary.delete(k))boundary.set(k,{a,b})
  }
  return {faces,nodes,boundary,point}
}

function subdivide(triangles:Vector3[],spacing:number){
  const {nodes,faces,boundary,point}=perimeter(triangles)
  const indices:number[]=[],splits=new Map<number,Node>()
  const rim=new Set(boundary.keys())
  const split=(a:Node,b:Node,c:Node)=>{
    const ab=a.p.distanceToSquared(b.p),bc=b.p.distanceToSquared(c.p),ca=c.p.distanceToSquared(a.p)
    if(Math.max(ab,bc,ca)<=spacing*spacing){
      const area=Math.abs((b.p.x-a.p.x)*(c.p.z-a.p.z)-(b.p.z-a.p.z)*(c.p.x-a.p.x))
      if(!area)return
      a.area+=area
      b.area+=area
      c.area+=area
      indices.push(a.id,b.id,c.id)
      return
    }
    if(bc>ab&&bc>=ca)[a,b,c]=[b,c,a]
    else if(ca>ab&&ca>bc)[a,b,c]=[c,a,b]
    const k=key(a.id,b.id)
    let m=splits.get(k)
    if(!m){
      m=point(a.p.clone().lerp(b.p,.5))
      m.edge=rim.has(k)
      if(m.edge){rim.add(key(a.id,m.id));rim.add(key(m.id,b.id))}
      splits.set(k,m)
    }
    split(a,m,c)
    split(m,b,c)
  }
  for(let i=0;i<faces.length;i+=3)split(faces[i],faces[i+1],faces[i+2])
  return {nodes,indices,border:[...boundary.values()]}
}

// The surface stays pinned at the rim and fades before either wall of a folded lumen.
function clearance(nodes:Node[],border:Segment[],storage:Pick<Storage,'moved'|'index'>,level:number){
  const {moved,index}=storage
  const stride=.007
  const bucket=(x:number,z:number)=>x*8192+z
  const table=new Map<number,Node[]>()
  for(const v of nodes){
    if(v.edge)continue
    const {x,z}=v.p
    const k=bucket(Math.floor(x/stride),Math.floor(z/stride))
    if(!table.has(k))table.set(k,[])
    table.get(k)!.push(v)
    v.room=1
  }
  function each(minX:number,maxX:number,minZ:number,maxZ:number,visit:(v:Node)=>void){
    for(let x=Math.floor(minX/stride);x<=Math.floor(maxX/stride);x++)
      for(let z=Math.floor(minZ/stride);z<=Math.floor(maxZ/stride);z++){
        const block=table.get(bucket(x,z))
        if(block)for(const v of block)visit(v)
      }
  }
  for(const segment of border){
    const a=segment.a.p,b=segment.b.p
    const x=b.x-a.x,z=b.z-a.z,length=sq(x)+sq(z)
    if(length<1e-19)continue
    each(Math.min(a.x,b.x)-stride,Math.max(a.x,b.x)+stride,Math.min(a.z,b.z)-stride,Math.max(a.z,b.z)+stride,v=>{
      const dx=v.p.x-a.x,dz=v.p.z-a.z
      const t=Math.max(0,Math.min(1,(dx*x+dz*z)/length))
      v.room=Math.min(v.room,(sq(dx-t*x)+sq(dz-t*z))/sq(stride))
    })
  }
  for(let i=0;i<index.length;i+=3){
    const a=moved[index[i]],b=moved[index[i+1]],c=moved[index[i+2]]
    if(Math.min(a.y,b.y,c.y)>level+.004||Math.max(a.y,b.y,c.y)<level-.004)continue
    const x=b.x-a.x,z=b.z-a.z,dx=c.x-a.x,dz=c.z-a.z,det=x*dz-dx*z
    if(Math.abs(det)<1e-17)continue
    each(Math.min(a.x,b.x,c.x),Math.max(a.x,b.x,c.x),Math.min(a.z,b.z,c.z),Math.max(a.z,b.z,c.z),v=>{
      const rx=v.p.x-a.x,rz=v.p.z-a.z
      const u=(rx*dz-dx*rz)/det,w=(rz*x-z*rx)/det
      if(u<0||w<0||u+w>1)return
      const gap=Math.abs(a.y+u*(b.y-a.y)+w*(c.y-a.y)-level)
      v.room=Math.min(v.room,gap/.004)
    })
  }
}

export function rippleSurface(storage:Pick<Storage,'moved'|'index'>,triangles:Vector3[],time:number,impact:number,jet:Vector3,spacing=pitch){
  const {nodes,indices,border}=subdivide(triangles,spacing)
  if(!nodes.length)return {nodes,indices}
  clearance(nodes,border,storage,nodes[0].p.y)
  let displaced=0,area=0
  for(const v of nodes){
    if(!v.room)continue
    const {x,z}=v.p
    const r=Math.hypot(x-jet.x,z-jet.z)
    const ring=Math.exp(-r*41)*Math.sin(467*r-time*11.1)
    const tide=.42*Math.sin(125*x+78*z-2.3*time)+.23*Math.sin(71*x-164*z+2.7*time)
    v.height=(tide+1.08*impact*ring)*.001
    displaced+=v.area*v.height*v.room
    area+=v.area*v.room
  }
  // Removing the area-weighted mean keeps the integrated volume equal to the simulation.
  const bias=area?displaced/area:0
  for(const v of nodes)v.height=v.room*(v.height-bias)
  return {nodes,indices}
}

export function meniscusMesh(storage:Storage){
  const geometry=new BufferGeometry()
  const buffer=(size:number,count:number)=>new BufferAttribute(new Float32Array(size*count),size).setUsage(DynamicDrawUsage)
  let points=buffer(3,8192),edge=buffer(1,8192)
  let faces=new BufferAttribute(new Uint32Array(49152),1).setUsage(DynamicDrawUsage)
  function bind(){
    geometry.setAttribute('position',points)
    geometry.setAttribute('mobility',edge)
    geometry.setIndex(faces)
    geometry.setDrawRange(0,0)
  }
  bind()
  function refresh(target:BufferAttribute,count:number){
    target.clearUpdateRanges()
    target.addUpdateRange(0,count*target.itemSize)
    target.needsUpdate=true
  }
  function update(triangles:Vector3[],time:number,impact:number,jet:Vector3,detail:boolean){
    if(!triangles.length){geometry.setDrawRange(0,0);return}
    const {nodes,indices}=rippleSurface(storage,triangles,time,impact,jet,detail?pitch:pitch*3)
    if(nodes.length>points.count||indices.length>faces.count){
      geometry.dispose()
      const n=2*Math.max(nodes.length,Math.ceil(indices.length/6))
      points=buffer(3,n)
      edge=buffer(1,n)
      faces=new BufferAttribute(new Uint32Array(n*6),1).setUsage(DynamicDrawUsage)
      bind()
    }
    for(const v of nodes){
      points.setXYZ(v.id,v.p.x,v.p.y+v.height,v.p.z)
      edge.setX(v.id,v.room)
    }
    faces.set(indices)
    refresh(points,nodes.length)
    refresh(edge,nodes.length)
    refresh(faces,indices.length)
    geometry.setDrawRange(0,indices.length)
  }
  return {geometry,update}
}
