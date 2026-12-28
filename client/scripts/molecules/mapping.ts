import { Vector3 } from 'three'
import type { Structure } from '../../src/simulation/molecular/library.ts'

export function network(model:Structure){
  const {atoms,bonds}=model
  const heavy=atoms.flatMap(([element],i)=>element==='H'?[]:[i])
  const edges=atoms.map(()=>new Map<number,number>())
  for(const [i,j,n] of bonds){
    if(atoms[i][0]==='H'||atoms[j][0]==='H')continue
    edges[i].set(j,n)
    edges[j].set(i,n)
  }
  const positions=atoms.map(([,x,y,z])=>new Vector3(+x,+y,+z))
  const neighbors=edges.map(row=>new Set(row.keys()))
  const saturated=edges.map((row,i)=>atoms[i][0]==='C'&&row.size>=3&&[...row.values()].every(n=>n===1))
  function volume(i:number,row:number[]){
    const [x,y,z]=row.map(j=>positions[j].clone().sub(positions[i]))
    return x.cross(y).dot(z)
  }
  return {model,atoms,heavy,edges,neighbors,volume,saturated}
}

type Pair=[number,number]

export function matchAtoms(first:Structure,second:Structure,intact=false){
  const start=network(first),end=network(second)
  const swap=start.heavy.length>end.heavy.length
  const [small,large]=swap?[end,start]:[start,end]
  const options=small.atoms.map(([el],j)=>large.heavy.filter(i=>large.atoms[i][0]===el&&
    (!intact||large.neighbors[i].size===small.neighbors[j].size)))
  const placed=new Map<number,number>(),used=new Set<number>()
  let score=Infinity,steps=0,inversions=Infinity
  function flipped(){
    let count=0
    for(const [i,j]of placed){
      if(!small.saturated[i]||!large.saturated[j])continue
      const shared=[...small.neighbors[i]].filter(k=>placed.has(k)&&large.neighbors[j].has(placed.get(k)!))
      if(shared.length>=3&&small.volume(i,shared)*large.volume(j,shared.map(k=>placed.get(k)!))<0)count++
    }
    return count
  }
  let best:Pair[]=[]
  function connected() {
    const seen=new Set([placed.keys().next().value!])
    for(const i of seen){
      const j=placed.get(i)!
      for(const [a,b] of placed)if(small.edges[i].has(a)&&large.edges[j].has(b))seen.add(a)
    }
    return seen.size===placed.size
  }
  function visit(cost:number,open:number,skip=-1){
    if(cost>score||cost===score&&!inversions||open>(intact?0:1))return
    if(++steps>300000)throw Error('Ambiguous atom correspondence')
    if(placed.size===small.heavy.length-Number(skip>=0)){
      if(!connected())return
      // Prefer the orientation that preserves handedness when equivalent branches can swap.
      const flips=flipped()
      if(cost===score&&flips>=inversions)return
      score=cost
      inversions=flips
      best=Array.from(placed)
      return
    }
    let next=-1,priority=-Infinity
    for(const i of small.heavy)if(i!==skip&&!placed.has(i)){
      const neighbors=small.edges[i]
      let fixed=0
      for(const k of neighbors.keys())if(placed.has(k))fixed++
      const weight=100*fixed+5*neighbors.size-options[i].length
      if(weight>priority){priority=weight;next=i}
    }
    const around=small.edges[next]
    for(const candidate of options[next]){
      if(used.has(candidate))continue
      let changed=0,lost=0
      const attached=large.edges[candidate]
      if(around.size-Number(around.has(skip))>attached.size+1-open)continue
      for(const [i,j]of placed){
        const a=around.get(i),b=attached.get(j)
        if(a!==b){
          if(!a||!b)lost++
          else changed++
        }
      }
      // One ring may open during a conversion, but the retained scaffold must stay connected.
      if(lost+open>1)continue
      placed.set(next,candidate)
      used.add(candidate)
      visit(cost+lost*100+changed,open+lost,skip)
      placed.delete(next)
      used.delete(candidate)
    }
  }
  visit(0,0)
  if(intact&&!best.length)return []
  // Hydrolysis can add one terminal atom to the smaller product.
  if(!best.length&&small.heavy.length>3){
    for(const i of small.heavy)if(small.edges[i].size===1)visit(0,0,i)
  }
  if(!best.length)throw Error('No matching scaffold')
  return best.map(([i,j]):Pair=>swap?[j,i]:[i,j]).sort(([i],[j])=>i-j)
}
