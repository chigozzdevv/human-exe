export type Segment={a:number,b:number,length:number,flow:number,radius?:number}

export function perfusion(segments:Segment[],pressure:Float64Array,inlet:number|number[],outlet:number|number[]) {
  const count=pressure.length
  const neighbors=Array.from({length:count},()=>[] as number[])
  const outgoing=Array.from({length:count},()=>[] as Segment[])
  const conductance=segments.map(({a,b,length,radius=1},i)=>{
    if(!neighbors[a]||!neighbors[b]||a===b||!(length>0&&radius>0))throw Error('Broken capillary segment')
    const weight=radius**4/length
    if(!(weight>0&&Number.isFinite(weight)))throw Error('Invalid capillary resistance')
    neighbors[a].push(i)
    neighbors[b].push(i)
    return weight
  })
  const feeds=Array.isArray(inlet)?inlet:[inlet]
  const drains=Array.isArray(outlet)?outlet:[outlet]
  const fixed=new Set([...feeds,...drains])
  if(!feeds.length||!drains.length||fixed.size!==feeds.length+drains.length||
    [...fixed].some(i=>!neighbors[i])||neighbors.some(v=>!v.length))
    throw Error('Missing capillary junction')
  const connected=new Set([feeds[0]])
  for(const i of connected)for(const k of neighbors[i]){
    const {a,b}=segments[k]
    connected.add(a===i?b:a)
  }
  if(connected.size!==count)throw Error('Disconnected capillary')
  for(const i of feeds)pressure[i]=1
  for(const i of drains)pressure[i]=0
  let residual=1
  for(let step=0;step<6000&&residual>1e-14;step++) {
    residual=0
    for(let i=0;i<count;i++){
      if(fixed.has(i))continue
      let weight=0,total=0
      for(const k of neighbors[i]){
        const {a,b}=segments[k]
        weight+=conductance[k]
        total+=pressure[a===i?b:a]*conductance[k]
      }
      const delta=total/weight-pressure[i]
      residual=Math.max(residual,Math.abs(delta))
      pressure[i]+=1.81*delta
    }
  }
  if(!(residual<1e-9))throw Error('Capillary pressure did not converge')
  let flux=0
  for(const node of feeds)for(const i of neighbors[node]){
    const {a,b}=segments[i]
    flux+=(1-pressure[a===node?b:a])*conductance[i]
  }
  if(!(flux>0&&Number.isFinite(flux)))throw Error('No capillary flow')
  for(const [i,link] of segments.entries()){
    if(pressure[link.a]<pressure[link.b])[link.a,link.b]=[link.b,link.a]
    link.flow=(pressure[link.a]-pressure[link.b])*conductance[i]/flux
    if(link.flow>0)outgoing[link.a].push(link)
  }
  return function choose(from:number,t:number){
    const links=outgoing[from]
    if(!links.length)throw Error('Capillary ends before venous return')
    let n=t*links.reduce((sum,k)=>sum+k.flow,0)
    for(const e of links) {
      n-=e.flow
      if(n<=0)return e.b
    }
    return links.at(-1)!.b
  }
}
