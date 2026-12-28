import type { Structure } from '../../src/simulation/molecular/library.ts'
import { matchAtoms,network } from './mapping.ts'

export function cleavage(parent:Structure,first:Structure,second:Structure){
  const source=network(parent)
  const products=[network(first),network(second)]
  const results:number[][][]=[]
  for(const [bridge,[symbol]]of parent.atoms.entries()){
    if((symbol!=='O'&&symbol!=='N')||source.neighbors[bridge].size!==2)continue
    for(const carbon of source.neighbors[bridge]){
      if(parent.atoms[carbon][0]!=='C')continue
      if(symbol==='N'&&!parent.bonds.some(([i,j,n])=>n===2&&(i===carbon||j===carbon)&&parent.atoms[i===carbon?j:i][0]==='O'))continue
      const left=new Set([carbon])
      for(const i of left)for(const j of source.neighbors[i])if(i!==carbon||j!==bridge)left.add(j)
      if(left.has(bridge))continue
      const indices=[...left,bridge]
      const right=source.neighbors.flatMap((n,i)=>n.size&&!left.has(i)?[i]:[])
      const rows:number[][]=[]
      for(const [side,product]of products.entries()){
        const ids=side?right:indices
        if(ids.length!==product.neighbors.filter(n=>n.size).length)break
        const atoms=ids.map(i=>!side&&i===bridge?['O',...parent.atoms[i].slice(1)]:parent.atoms[i])
        const bonds=parent.bonds.flatMap(([i,j,n])=>{
          const a=ids.indexOf(i),b=ids.indexOf(j)
          return a>=0&&b>=0?[[a,b,n]]:[]
        })
        if(bonds.length!==product.model.bonds.filter(([i,j])=>product.neighbors[i].has(j)).length)break
        const pairs=matchAtoms({...parent,atoms,bonds},product.model,true)
        if(pairs.length!==ids.length)break
        const matched=new Map(pairs.map(([a,b])=>[ids[a],b]))
        const valid=Array.from(matched).every(([i,j])=>{
          const adjacent=[...source.neighbors[i]].filter(n=>matched.has(n))
          const links=adjacent.map(n=>matched.get(n)!)
          if(links.some(l=>!product.neighbors[j].has(l)))return false
          if(adjacent.length<3||parent.atoms[i][0]!=='C'||parent.bonds.some(([x,y,n])=>n>1&&(i===x||i===y)))return true
          return source.volume(i,adjacent)*product.volume(j,links)>0
        })
        if(!valid)break
        // The donor gains an oxygen from water, while the original bridge stays on the other product.
        for(const [i,j]of matched)rows.push([i===bridge&&!side?-1:i,side,j])
        if(side)results.push(rows)
      }
    }
  }
  // Symmetric esters can give the same products from either end of the parent.
  const signature=(rows:number[][])=>new Map(rows.filter(([i])=>i>=0).map(([i,side,j])=>[side+'/'+j,i]))
  const firstMatch=results.length&&signature(results[0])
  function equivalent(rows:number[][]){
    if(!firstMatch)return false
    const next=signature(rows)
    const mirror=new Map([...firstMatch].map(([key,i])=>[i,next.get(key)!]))
    const charge=(i:number)=>parent.charges?.find(([k])=>i===k)?.[1]??0
    return source.heavy.every(i=>{
      const j=mirror.get(i)
      if(j==null||parent.atoms[i][0]!==parent.atoms[j][0]||charge(i)!==charge(j))return false
      const adjacent=[...source.neighbors[i]],mapped=adjacent.map(k=>mirror.get(k)!)
      if(adjacent.some((k,n)=>source.edges[i].get(k)!==source.edges[j].get(mapped[n])))return false
      return !source.saturated[i]||source.volume(i,adjacent)*source.volume(j,mapped)>0
    })
  }
  if(!results.length||!results.slice(1).every(equivalent))throw Error('Expected a unique cleavage with matching stereochemistry in '+parent.name)
  return results[0]
}
