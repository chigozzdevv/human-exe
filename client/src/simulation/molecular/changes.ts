import { compound,correspondence,type Compound } from './library.ts'

export const firstMolecule=.491,sequenceSpan=.354

export function presentation(phase:number,count:number) {
  if(!Number.isInteger(count)||count<2)throw RangeError('A comparison needs at least two structures')
  const cursor=Math.max(0,Math.min(count-1,(phase-firstMolecule)/sequenceSpan*count-.5))
  const index=Math.min(count-2,Math.floor(cursor))
  const t=cursor-index
  const blend=(x:number)=>{
    const v=Math.max(0,Math.min(1,(x-.018)/.32))
    return v*v*(3-2*v)
  }
  const enter=blend(t),leave=blend(1-t)
  const emphasis=Math.min(enter,leave)
  return {index,enter,leave,emphasis,shift:(1+enter-leave)/2,both:emphasis===1}
}

function neighborhood(model:Compound){
  const edges=model.atoms.map(()=>new Map<number,number>())
  for(const [i,j,n] of model.bonds){
    edges[i].set(j,n)
    edges[j].set(i,n)
  }
  return edges
}

// Two Kekulé drawings of one benzene ring can place all three double bonds on opposite edges.
function resonance(a:Compound,start:Map<number,number>[],end:Map<number,number>[],forward:Map<number,number>,i:number,x:number){
  function ring(node:number,order:number,seen:Set<number>):boolean {
    for(const [q,n] of start[node]){
      const p=forward.get(q)
      if(n!==order||p==null||a.atoms[q][0]!=='C'||end[forward.get(node)!].get(p)!==3-order)continue
      if(seen.size===6){
        if(q===i)return true
      }else if(!seen.has(q)&&ring(q,3-n,new Set([...seen,q])))return true
    }
    return false
  }
  const n=start[i].get(x)!
  return a.atoms[i][0]==='C'&&a.atoms[x][0]==='C'&&n<=2&&
    end[forward.get(i)!].get(forward.get(x)!)===3-n&&ring(x,3-n,new Set([i,x]))
}

export interface Difference {
  first:Set<number>
  second:Set<number>
  preserved:number
  description:string
}
const measurements=new Map<string,Difference>()
export function difference(before:string,after:string):Difference {
  const key=before+'/'+after
  const cached=measurements.get(key)
  if(cached)return cached
  const a=compound(before),b=compound(after),pairs=correspondence(before,after)
  const first=new Set<number>(),second=new Set<number>()
  const start=neighborhood(a),end=neighborhood(b)
  const forward=new Map(pairs.map(([i,j])=>[i,j])),reverse=new Map(pairs.map(([i,j])=>[j,i]))
  const group=(m:Compound,i:number,j:number,n:number)=>[String(m.atoms[i][0]),String(m.atoms[j][0])].sort().join(['','–','=','≡'][n])
  const details=new Set<string>()
  for(const [i,j] of pairs){
    for(const [x,n] of start[i]){
      const y=forward.get(x)
      if(y==null&&a.atoms[x][0]!=='H'){
        first.add(x).add(i)
        second.add(j)
        details.add(group(a,i,x,n)+' lost')
      }
      if(y==null||x<i||n===end[j].get(y)||resonance(a,start,end,forward,i,x))continue
      first.add(i).add(x)
      second.add(j).add(y)
      const to=end[j].get(y)
      details.add(group(a,i,x,n)+(to?' becomes '+group(a,i,x,to):' lost'))
    }
    for(const [y,n] of end[j]){
      const x=reverse.get(y)
      if(b.atoms[y][0]==='H'||x!=null&&(x<i||start[i].has(x)))continue
      second.add(j).add(y)
      first.add(i)
      if(x!=null)first.add(x)
      details.add(group(b,j,y,n)+' added')
    }
  }
  if(!details.size){
    const charge=(m:Compound,index:number)=>m.charges?.find(([i])=>i===index)?.[1]??0
    const protons=(m:Compound,edges:Map<number,number>)=>[...edges.keys()].filter(i=>m.atoms[i][0]==='H')
    for(const [i,j] of pairs){
      const delta=charge(b,j)-charge(a,i)
      if(!delta)continue
      const left=protons(a,start[i]),right=protons(b,end[j])
      if(right.length-left.length!==delta||left.length&&right.length)throw Error('Ambiguous proton change for '+key)
      first.add(i)
      second.add(j)
      for(const x of left)first.add(x)
      for(const y of right)second.add(y)
      details.add(a.atoms[i][0]+'–H '+(delta>0?'added':'lost'))
    }
  }
  if(!details.size)throw Error('No bond change for '+key)
  const description='The highlights mark bond changes at the shared part of the two structures ('+[...details].join(', ')+').'
  const result={first,second,preserved:pairs.length,description}
  measurements.set(key,result)
  return result
}

export function fragments(keys:string[]){
  const [parent,a,b]=keys
  const rows=correspondence(parent,a+'+'+b)
  const maps=[0,1].map(side=>new Map(rows.filter(([,part])=>side===part).map(([i,,j])=>[i,j])))
  const bond=compound(parent).bonds.find(([i,j])=>maps[0].has(i)!==maps[0].has(j))
  if(!bond||!maps[0].has(-1))throw Error('Missing cleavage at '+parent)
  const carbon=bond.find(i=>maps[0].has(i))!
  const bridge=bond.find(i=>maps[1].has(i))!
  const links=maps.map(map=>Array.from(map).filter(([i])=>i>=0))
  const atom=maps[0].get(-1)!
  const marked=[new Set([carbon,bridge]),new Set([maps[0].get(carbon)!,atom]),new Set([maps[1].get(bridge)!])]
  const model=compound(parent),element=model.atoms[bridge][0]
  const carbonyl=(m:Compound,i:number)=>m.bonds.some(([a,b,n])=>n===2&&(a===i||b===i)&&m.atoms[a===i?b:a][0]==='O')
  const peptide=(m:Compound)=>m.bonds.some(([i,j,n])=>n===1&&(m.atoms[i][0]==='N'&&carbonyl(m,j)||m.atoms[j][0]==='N'&&carbonyl(m,i)))
  const products=element==='N'?([a,b].some(key=>peptide(compound(key)))?'peptides':'amino acids'):
    carbonyl(model,carbon)?'ester products':'sugars'
  return {links,marked,element,products}
}

export function splitPhase(phase:number){
  return 4*(phase-firstMolecule)/sequenceSpan
}
