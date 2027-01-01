import { Vector3 } from 'three'
import { segmentGap } from '../vascular/clearance.ts'

type Route=[number,number[][],number[][]]
type Node={point:Vector3,parent:number,adjacent:number[]}

function clearBends(nodes:Node[],points:Vector3[]){
  const spans=nodes.flatMap(({adjacent},i)=>i<2?[]:adjacent.filter(j=>j>i).map(j=>[i,j]))
  const margin=.32
  const low=(a:number,b:number)=>Math.min(points[a].x,points[b].x)
  for(let pass=0;pass<6;pass++){
    spans.sort(([a,b],[c,d])=>low(a,b)-low(c,d))
    let moved=false
    for(const [k,[a,b]]of spans.entries()){
      const p=points[a],q=points[b]
      for(let l=k+1;l<spans.length;l++){
        const [c,d]=spans[l]
        if(low(c,d)>Math.max(p.x,q.x)+margin)break
        if(a===c||a===d||b===c||b===d)continue
        const u=points[c],v=points[d]
        if(Math.min(p.y,q.y)>Math.max(u.y,v.y)+margin||Math.min(u.y,v.y)>Math.max(p.y,q.y)+margin)continue
        const gap=segmentGap(p,q,u,v)
        const length=gap.length()
        if(length>=margin||length<1e-8)continue
        gap.multiplyScalar(.5*(margin-length)/length)
        for(const i of [a,b,c,d])if(nodes[i].parent>=2)points[i].addScaledVector(gap,i===a||i===b?1:-1)
        moved=true
      }
    }
    if(!moved)break
  }
}

export function supply(routes:Route[]) {
  const nodes:Node[]=[]
  function add(parent:number,p:number[]){
    const index=nodes.length
    const point=new Vector3().fromArray(p)
    const adjacent:number[]=[]
    if(parent>=0){
      nodes[parent].adjacent.push(index)
      adjacent.push(parent)
    }
    nodes.push({point,parent,adjacent})
    return index
  }
  add(-1,[0,0,0])
  add(-1,[0,0,0])
  const ids=new Map<string,number>()
  function trace(path:number[][],start:number){
    let parent=start
    for(let j=path.length-1;j>=0;j--){
      const p=path[j],key=p.join()
      let id=ids.get(key)
      if(id==null) {
        id=add(parent,p)
        ids.set(key,id)
      }
      if(nodes[id].parent!==parent)throw Error('Ambiguous lung vessel')
      parent=id
    }
    return parent
  }
  const tips=routes.map(([airway,a,b])=>{
    const u=trace(a,0),v=trace(b,1)
    nodes[u].adjacent.push(v)
    nodes[v].adjacent.push(u)
    return [airway,u,v]
  })
  const smooth=nodes.map(n=>n.point.clone())
  const current=nodes.map(n=>n.point.clone())
  const step=new Vector3()
  for(let k=0;k<6;k++){
    for(let i=2;i<nodes.length;i++){
      const {point,parent,adjacent}=nodes[i]
      if(parent<2)continue
      const p=smooth[i].set(0,0,0)
      for(const n of adjacent)p.add(current[n])
      const next=p.multiplyScalar(1/adjacent.length).lerp(current[i],adjacent.length>2?.78:.52)
      step.copy(next).sub(point).clampLength(0,adjacent.length>2?.41:.67)
      next.copy(point).add(step)
    }
    for(let i=2;i<nodes.length;i++)current[i].copy(smooth[i])
  }
  clearBends(nodes,smooth)
  const raw=[nodes.length,tips.length]
  for(let i=2;i<nodes.length;i++){
    const {x,y,z}=smooth[i]
    raw.push(nodes[i].parent,Math.round(x*100),Math.round((y-1200)*100),Math.round(z*100))
  }
  raw.push(...tips.flat())
  if(!raw.every(x=>Number.isSafeInteger(x)&&Math.abs(x)<=32767))throw Error('Pulmonary network exceeds the atlas bounds')
  return Buffer.from(Int16Array.from(raw).buffer).toString('base64')
}
