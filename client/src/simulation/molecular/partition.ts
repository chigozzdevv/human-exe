import branches from '../../../../data/parameters/molecular/branches.json' with {type:'json'}
import type { Balance } from '../exposure/balance.ts'
import type { Scene } from './library.ts'

export function partition(script:Scene,balance:Balance) {
  const key=script.partition
  if(!key)return
  if(!Object.hasOwn(branches,key))throw RangeError('Missing clearance reference '+key)
  const {shares}=branches[key as keyof typeof branches]
  const total=Object.values(shares).reduce((sum,n)=>sum+n,0)
  return Object.entries(shares).map(([route,n])=>({route,fraction:balance.cleared*n/total}))
}

export function allocation(script:Scene,balance:Balance){
  const split=partition(script,balance)
  if(!split)return
  const list=split.map(({route,fraction})=>route+' '+Number((fraction*100).toFixed(2))+'%').join(' · ')
  return list+'. These illustrative shares of the current modeled input divide total clearance using normalized median partial clearances from a separate cohort. They give no metabolite concentrations.'
}
