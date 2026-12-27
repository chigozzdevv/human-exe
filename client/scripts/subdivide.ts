import type {Vector3} from 'three'

type Surface={
  amount:(i:number)=>number
  insert:(i:number,j:number)=>void
}

// Keep shared rims and measured cross-sections fixed while refining the surrounding triangles.
export function refine(points:Vector3[],faces:number[],region?:Surface) {
  const n=points.length
  const around=points.map(()=>new Set<number>())
  const mid=new Map<number,number>()
  const opposite=new Map<number,number[]>()
  const next:number[]=[]
  function split(a:number,b:number,c:number) {
    around[a].add(b)
    around[b].add(a)
    if(region&&region.amount(a)===0&&region.amount(b)===0)return -1
    const key=Math.min(a,b)*n+Math.max(a,b)
    if(!mid.has(key)){
      mid.set(key,points.push(points[a].clone().lerp(points[b],.5))-1)
      opposite.set(key,[])
      region?.insert(a,b)
    }
    opposite.get(key)!.push(c)
    return mid.get(key)!
  }
  function patch(a:number,b:number,c:number,u:number,v:number,w:number) {
    if(u<0)next.push(a,b,c)
    else if(v<0)next.push(a,u,c,u,b,c)
    else if(w<0)next.push(a,u,c,u,v,c,u,b,v)
    else next.push(a,u,w,b,v,u,c,w,v,u,v,w)
  }
  for(let i=0;i<faces.length;i+=3){
    const a=faces[i],b=faces[i+1],c=faces[i+2]
    if(a===b||b===c||c===a)continue
    const u=split(a,b,c),v=split(b,c,a),w=split(c,a,b)
    if(u<0&&v>=0)patch(b,c,a,v,w,u)
    else if(w>=0&&(v<0||u<0))patch(c,a,b,w,u,v)
    else patch(a,b,c,u,v,w)
  }
  for(const [key,adjacent]of opposite)if(adjacent.length===2){
    const index=mid.get(key)!
    points[index].lerp(points[adjacent[0]].clone().lerp(points[adjacent[1]],.5),.25*(region?.amount(index)??1))
  }
  const reposition=around.map((row,i)=>{
    if(!row.size)return points[i]
    const beta=(row.size===3?3/16:3/(8*row.size))*(region?.amount(i)??1)
    const p=points[i].clone().multiplyScalar(1-beta*row.size)
    for(const j of row)p.addScaledVector(points[j],beta)
    return p
  })
  reposition.forEach((p,i)=>points[i]=p)
  return next
}
