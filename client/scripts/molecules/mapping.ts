import type { Structure } from '../../src/simulation/molecular/library.ts'

function network({atoms,bonds}:Structure){
  const heavy=atoms.flatMap(([element],i)=>element==='H'?[]:[i])
  const edges=atoms.map(()=>new Map<number,number>())
  for(const [i,j,n] of bonds){
    if(atoms[i][0]==='H'||atoms[j][0]==='H')continue
    edges[i].set(j,n)
    edges[j].set(i,n)
  }
  return {atoms,heavy,edges}
}

type Pair=[number,number]

export function matchAtoms(first:Structure,second:Structure){
  const start=network(first),end=network(second)
  const swap=start.heavy.length>end.heavy.length
  const [small,large]=swap?[end,start]:[start,end]
  const options=small.atoms.map(([el])=>large.heavy.filter(i=>large.atoms[i][0]===el))
  const placed=new Map<number,number>(),used=new Set<number>()
  let score=Infinity,steps=0
  let best:Pair[]=[]
  function visit(cost:number,open:number){
    if(cost>=score||open>1)return
    if(++steps>300000)throw Error('Ambiguous atom correspondence')
    if(placed.size===small.heavy.length){
      score=cost
      best=Array.from(placed)
      return
    }
    let next=-1,priority=-Infinity
    for(const i of small.heavy)if(!placed.has(i)){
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
      if(around.size>attached.size+1-open)continue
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
      visit(cost+lost*100+changed,open+lost)
      placed.delete(next)
      used.delete(candidate)
    }
  }
  visit(0,0)
  if(!best.length)throw Error('No matching scaffold')
  const pairs=best.map(([i,j]):Pair=>swap?[j,i]:[i,j]).sort(([i],[j])=>i-j)
  const seen=new Set([pairs[0][0]])
  for(const i of seen){
    const j=pairs.find(p=>p[0]===i)![1]
    for(const [a,b] of pairs)if(start.edges[i].has(a)&&end.edges[j].has(b))seen.add(a)
  }
  if(seen.size!==pairs.length)throw Error('Disconnected molecular comparison')
  return pairs
}
