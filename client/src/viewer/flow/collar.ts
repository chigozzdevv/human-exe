import {BufferGeometry,Float32BufferAttribute,Vector3} from 'three'

export function meshData(g:BufferGeometry) {
  const {position}=g.attributes
  const points=Array.from({length:position.count},(_,i)=>new Vector3().fromBufferAttribute(position,i))
  return {points,index:Array.from(g.index!.array)}
}

export type Surface=ReturnType<typeof meshData>

export function geometry({points,index}:Surface) {
  const g=new BufferGeometry()
  g.setAttribute('position',new Float32BufferAttribute(points.flatMap(v=>v.toArray()),3))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}

export function rings({points,index}:Surface) {
  const n=points.length
  const edges=new Set<number>()
  for(let i=0;i<index.length;i+=3)for(let k=0;k<3;k++){
    const a=index[i+k],b=index[i+(k+1)%3]
    if(!edges.delete(b*n+a))edges.add(a*n+b)
  }
  const next=new Map<number,number>()
  for(const id of edges)next.set(Math.floor(id/n),id%n)
  if(next.size!==edges.size)throw Error('Branched vessel opening')
  const loops:number[][]=[]
  while(next.size){
    const ring:number[]=[]
    let i:number=next.keys().next().value!
    do{
      ring.push(i)
      const j=next.get(i)
      if(j==null)throw Error('Open vessel rim')
      next.delete(i)
      i=j
    }while(i!==ring[0])
    loops.push(ring)
  }
  return loops
}

export function boundaries(g:BufferGeometry) {
  const data=meshData(g)
  const holes=rings(data).map(r=>r.map(i=>data.points[i]))
  if(holes.length!==2)throw Error('Expected inner and outer vessel boundaries')
  const area=(loop:Vector3[])=>{
    const n=new Vector3(),q=new Vector3()
    for(const [i,p]of loop.entries())n.add(q.crossVectors(p,loop[(i+1)%loop.length]))
    return n.lengthSq()
  }
  return holes.sort((a,b)=>area(b)-area(a))
}

export function cuff({points,index}:Surface,from:number[],to:number[]){
  let first=0
  for(let j=1;j<to.length;j++)if(points[from[0]].distanceToSquared(points[to[j]])<
    points[from[0]].distanceToSquared(points[to[first]]))first=j
  const a=from.length,b=to.length
  let i=0,j=0
  // Prefer the shorter diagonal when the two openings have different sampling densities.
  while(i<a||j<b){
    const l=from[i%a],r=to[(first+j)%b]
    const ll=from[(i+1)%a],rr=to[(first+j+1)%b]
    if(j===b||i<a&&points[ll].distanceToSquared(points[r])<points[l].distanceToSquared(points[rr])){
      index.push(l,ll,r)
      i++
    }else{
      index.push(l,rr,r)
      j++
    }
  }
}

export function trim(input:Surface,distance:(v:Vector3)=>number) {
  const {points:source,index:faces}=input
  const points:Vector3[]=[],index:number[]=[],n=source.length
  const ids=new Map<number,number>()
  const gap=source.map(distance)
  function at(a:number,b=a) {
    const key=Math.min(a,b)*n+Math.max(a,b)
    if(!ids.has(key)){
      const p=source[a]
      ids.set(key,points.push(a===b?p:p.clone().lerp(source[b],gap[a]/(gap[a]-gap[b])))-1)
    }
    return ids.get(key)!
  }
  for(let i=0;i<faces.length;i+=3){
    const piece:number[]=[]
    for(let k=0;k<3;k++){
      const a=faces[i+k],b=faces[i+(k+1)%3]
      if(gap[a]>=0)piece.push(at(a))
      if((gap[a]<0)!==(gap[b]<0))piece.push(at(a,b))
    }
    for(let j=2;j<piece.length;j++)index.push(piece[0],piece[j-1],piece[j])
  }
  return {points,index}
}
