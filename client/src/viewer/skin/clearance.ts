import { Vector3,type BufferGeometry } from 'three'

export type Seam={link:BufferGeometry,sides:number}
type Node={v:Vector3,r:number}

function rings({link,sides}:Seam){
  const position=link.getAttribute('position')
  const p=new Vector3()
  return Array.from({length:position.count/sides},(_,i)=>{
    const v=new Vector3()
    for(let j=0;j<sides;j++)v.add(p.fromBufferAttribute(position,i*sides+j))
    v.divideScalar(sides)
    let r=0
    for(let j=0;j<sides;j++)r=Math.max(r,v.distanceTo(p.fromBufferAttribute(position,i*sides+j)))
    return {v,r}
  })
}

export function vesselClearance(paths:{nodes:Node[]}[],seams:Seam[],margin:number){
  const tile=(x:number)=>Math.floor(x/160)
  const p=new Vector3()
  function segment({v:start,r:a}:Node,{v:end,r:b}:Node){
    const d=end.clone().sub(start)
    const wall=Math.max(a,b)
    const len=d.lengthSq()
    return {start,end,d,wall,len}
  }
  const bins=new Map<number,ReturnType<typeof segment>[]>()
  for(const nodes of [...paths.map(path=>path.nodes),...seams.map(rings)]){
    for(let i=1;i<nodes.length;i++){
      const part=segment(nodes[i-1],nodes[i])
      const {start,end,wall}=part
      const pad=wall+margin
      for(let x=tile(Math.min(start.x,end.x)-pad);x<=tile(Math.max(start.x,end.x)+pad);x++){
        for(let y=tile(Math.min(start.y,end.y)-pad);y<=tile(Math.max(start.y,end.y)+pad);y++){
          const key=x+4096*y
          if(!bins.has(key))bins.set(key,[])
          bins.get(key)!.push(part)
        }
      }
    }
  }
  // Each capsule encloses both rings and the triangles joining them.
  return (c:Vector3)=>{
    const candidates=bins.get(tile(c.x)+4096*tile(c.y))
    let gap=margin
    if(candidates)for(const {start,d,len,wall} of candidates){
      const t=len?Math.max(0,Math.min(1,p.copy(c).sub(start).dot(d)/len)):0
      gap=Math.min(gap,p.copy(start).addScaledVector(d,t).distanceTo(c)-wall)
      if(gap<=0)break
    }
    return gap
  }
}
