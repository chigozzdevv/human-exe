import type { Compound } from './library.ts'

const weights:Record<string,number>={C:12.011,H:1.008,N:14.007,O:15.999,S:32.06,CL:35.45,F:18.998,NA:22.99,P:30.974,CA:40.078,K:39.098,MG:24.305,ZN:65.38,FE:55.845}
const valence:Record<string,number>={C:4,N:3,O:2,S:2}

function composition(model:Compound){
  if(model.deposit)throw Error('A deposited selection can omit atoms')
  const elements=model.atoms.map(a=>String(a[0]))
  const counts:Record<string,number>={}
  for(const e of elements){
    if(!Object.hasOwn(weights,e))throw Error('Unknown element '+e)
    counts[e]=(counts[e]??0)+1
  }
  // The peptide archives contain heavy atoms, so infer hydrogen from the neutral covalent graph.
  if('pdb'in model){
    const remaining=elements.map(e=>valence[e])
    for(const [i,j,order] of model.bonds){remaining[i]-=order;remaining[j]-=order}
    if(!remaining.every(n=>Number.isInteger(n)&&n>=0))throw Error('Unknown peptide valence')
    counts.H=remaining.reduce((s,v)=>s+v,0)
  }
  return counts
}

export function molarMass(model:Compound){
  const total=Object.entries(composition(model)).reduce((m,[k,n])=>m+weights[k]*n,0)
  if(!Number.isFinite(total)||total<=0)throw Error('Missing molar mass for '+model.name)
  return total
}

export function chemicalFormula(model:Compound){
  const counts=composition(model)
  const first=counts.C?['C','H']:[]
  const order=[...first,...Object.keys(counts).sort().filter(k=>!first.includes(k))]
  const formula=order.filter(el=>counts[el]).map(el=>el[0]+el.slice(1).toLowerCase()+(counts[el]>1?counts[el]:'')).join('')
  if(model.unspecifiedCharge)return formula
  const charge=model.charges?.reduce((q,[,v])=>q+v,0)??0
  return formula+(charge?(Math.abs(charge)>1?'^'+Math.abs(charge):'')+(charge>0?'+':'−'):'')
}
