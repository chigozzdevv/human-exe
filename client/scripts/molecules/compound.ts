import { createHash } from 'node:crypto'

export const digest=(value:string)=>createHash('sha256').update(value).digest('hex')
export const rounded=(x:number)=>Number(x.toFixed(4))

export function conformer(cid:number,source:string,id?:string) {
  const lines=source.replaceAll('\r','').split('\n')
  if(id&&lines[lines.indexOf('> <PUBCHEM_CONFORMER_ID>')+1]!==id)
    throw Error('Unexpected conformer for '+cid)
  const columns=(line:string,count:number)=>Array.from({length:count},(_,i)=>Number(line.slice(3*i,3*i+3)))
  const [n,m]=columns(lines[3],2)
  if(Number(lines[0])!==cid||!lines[1].endsWith('3D')||!lines[3].includes('V2000')||!n||!Number.isInteger(m))
    throw Error('Expected a 3D PubChem conformer for '+cid)
  const atoms=lines.slice(4,4+n).map(line=>{
    const [x,y,z,symbol]=line.trim().split(/\s+/)
    if(!/^[A-Z][a-z]?$/.test(symbol)||![x,y,z].every(t=>Number.isFinite(Number(t))))throw Error('Invalid atom in '+cid)
    return [symbol.toUpperCase(),+x,+y,+z] as const
  })
  const graph=atoms.map(()=>new Set<number>())
  const bonds=lines.slice(4+n,4+n+m).map(line=>{
    const [a,b,order]=columns(line,3)
    if(a===b||!graph[a-1]||!graph[b-1]||graph[a-1].has(b-1)||![1,2,3].includes(order))throw Error('Invalid bond in '+cid)
    graph[a-1].add(b-1)
    graph[b-1].add(a-1)
    return [a-1,b-1,order]
  })
  const reach=new Set([0])
  for(const i of reach)for(const j of graph[i])reach.add(j)
  if(reach.size!==atoms.length)throw Error('Disconnected fragments in '+cid)
  const charges:number[][]=[]
  for(const line of lines.slice(4+n+m))if(line.startsWith('M  CHG')){
    const [count,...pairs]=line.slice(6).trim().split(/\s+/).map(Number)
    if(count*2!==pairs.length)throw Error('Invalid charge count in '+cid)
    for(let i=0;i<pairs.length;i+=2){
      const index=pairs[i]-1,charge=pairs[i+1]
      if(!atoms[index]||!Number.isInteger(charge)||charges.some(([a])=>a===index))throw Error('Invalid charge in '+cid)
      charges.push([index,charge])
    }
  }
  // The SDF header contains the export time, so pin the ordered atoms and bonds instead.
  const sha256=digest(JSON.stringify(charges.length?[atoms,bonds,charges]:[atoms,bonds]))
  return {cid,...(id?{conformer:id}:{}),sha256,atoms,bonds,charges:charges.length?charges:undefined}
}
