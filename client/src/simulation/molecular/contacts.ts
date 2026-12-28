import type { BindingSite } from '../sites.ts'
import type { Protein } from './library.ts'

type Region=Protein|BindingSite
type Pair={a:number,b:number,distance:number,kind:'metal'|'polar'|'nearest'}
const cache=new WeakMap<Region,Pair>()

function distance(model:Region,a:number,b:number){
  const [,x,y,z]=model.atoms[a],other=model.atoms[b]
  return Math.hypot(+x-Number(other[1]),+y-Number(other[2]),+z-Number(other[3]))
}

export function contact(model:Region){
  if(!model.count)return
  const saved=cache.get(model)
  if(saved)return saved
  const metal='polar'in model?model.metal:model.coordination
  const polar='polar'in model?model.polar:model.contacts
  const kind=metal?.length?'metal':polar.length?'polar':'nearest'
  const candidates=metal?.length?metal:polar
  let a=-1,b=-1,nearest=Infinity
  function compare(i:number,j:number){
    const d=distance(model,i,j)
    if(d<nearest){a=i;b=j;nearest=d}
  }
  for(const [i,j] of candidates)compare(i,j)
  if(!candidates.length){
    const context='polar'in model?0:model.context??0
    for(let i=0;i<model.count;i++)for(let j=model.count+context;j<model.atoms.length;j++){
      if(model.atoms[i][0]!=='H'&&model.atoms[j][0]!=='H')compare(i,j)
    }
  }
  if(!Number.isFinite(nearest))return
  const pair:Pair={a,b,distance:nearest,kind}
  cache.set(model,pair)
  return pair
}

const elements:Record<string,string>={
  C:'carbon',H:'hydrogen',N:'nitrogen',O:'oxygen',CL:'chlorine',P:'phosphorus',S:'sulfur',F:'fluorine',
  FE:'iron',MG:'magnesium',ZN:'zinc',NA:'sodium',K:'potassium',CA:'calcium',
}

export function separation(model:Region){
  const pair=contact(model)
  if(!pair)return
  const {a,b,distance,kind}=pair
  const name=(index:number)=>{
    const [chain,residue,atom]=model.names[index].split('.')
    const element=String(model.atoms[index][0])
    const label=elements[element]??element
    return label+' ('+chain+' '+residue+' '+atom+')'
  }
  const reason=kind==='metal'?'The metal coordination is recorded in the structure.':
    kind==='polar'?'The dotted line marks proximity. Distance alone cannot establish a hydrogen bond.':
    'These are the nearest heavy atoms in this selection. Proximity alone cannot establish a bond.'
  return 'In PDB '+model.id+', '+name(a)+' and '+name(b)+' are '+distance.toFixed(2)+' Å apart. '+reason
}
