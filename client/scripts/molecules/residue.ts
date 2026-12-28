import { Vector3 } from 'three'
import { digest,rounded } from './compound.ts'
import { records,table } from './structure.ts'

export type Component={name:string,ccd:string,sha256:string}
export type Chain={name:string,pdb:string,chains:string[],range?:number[],termini?:string[],sha256:string}

function order(value:string){
  value=value.toLowerCase()
  if(!['sing','doub','trip'].includes(value))throw Error('Unknown order '+value)
  return value==='doub'?2:value==='trip'?3:1
}

export function dictionary(tag:string,text:string){
  const keys=['atom_id','type_symbol','pdbx_model_Cartn_x_ideal','pdbx_model_Cartn_y_ideal','pdbx_model_Cartn_z_ideal']
  let rows=table(text,'chem_comp_atom',keys)
  const experimental=rows.some(a=>a.slice(2).includes('?'))
  if(experimental)rows=table(text,'chem_comp_atom',['atom_id','type_symbol','model_Cartn_x','model_Cartn_y','model_Cartn_z'])
  const index=new Map(rows.map(([name],i)=>[name,i]))
  const atoms=rows.map(([,el,...xyz])=>{
    if(xyz.some(x=>!Number.isFinite(+x)))throw Error('Missing ideal coordinate '+tag)
    return [el.toUpperCase(),...xyz.map(Number)]
  })
  const labels=['atom_id_1','atom_id_2','value_order']
  if(text.includes('_chem_comp_bond.pdbx_metal_coordination_flag'))labels.push('pdbx_metal_coordination_flag')
  const bonds:number[][]=[],coordination:number[][]=[]
  for(const [from,to,n,metal]of table(text,'chem_comp_bond',labels)){
    const a=index.get(from),b=index.get(to)
    if(a==null||b==null)throw Error('Invalid bond in '+tag)
    if(metal==='Y')coordination.push([a,b])
    else bonds.push([a,b,order(n)])
  }
  if(!atoms.length||bonds.length+coordination.length<atoms.length-1)throw Error('Incomplete component '+tag)
  const chargeRows=table(text,'chem_comp_atom',['charge'])
  const charges=chargeRows.flatMap(([charge],i)=>+charge?[[i,+charge]]:[])
  const partialCharge=chargeRows.some(([q])=>q==='?'||q==='.')
  return {ccd:tag,sha256:digest(text),experimental,atoms,bonds,charges:charges.length?charges:undefined,
    coordination:coordination.length?coordination:undefined,unspecifiedCharge:partialCharge||undefined}
}

export type Protonated={name:string,cid:number,template:string,protonate:string[],sha256:string}

export function protonated(ref:Protonated,text:string){
  const {atoms,bonds,charges=[],sha256}=dictionary(ref.template,text)
  const names=table(text,'chem_comp_atom',['atom_id']).map(row=>row[0])
  if(!ref.protonate.length)throw Error('Missing protonation sites')
  const point=(i:number)=>new Vector3(...atoms[i].slice(1).map(Number))
  for(const name of ref.protonate){
    const i=names.indexOf(name)
    const links=bonds.filter(([a,b])=>a===i||b===i)
    const others=links.map(([a,b])=>a===i?b:a)
    if(atoms[i]?.[0]!=='N'||charges.some(([j])=>j===i)||links.length!==3||
      links.some(([,,order])=>order!==1)||others.some(j=>atoms[j][0]!=='C'))throw Error('Expected a neutral tertiary amine at '+name)
    const nitrogen=point(i),out=new Vector3()
    for(const j of others)out.sub(point(j).sub(nitrogen).normalize())
    if(out.lengthSq()<.12)throw Error('Ambiguous proton direction at '+name)
    const site=nitrogen.addScaledVector(out.normalize(),1.02)
    if(atoms.some((_,j)=>i!==j&&point(j).distanceTo(site)<1.28))throw Error('Hydrogen clash at '+name)
    charges.push([i,1])
    bonds.push([i,atoms.length,1])
    atoms.push(['H',...site.toArray().map(rounded)])
  }
  const {cid,template,protonate}=ref
  return {cid,template,protonate,sha256,atoms,bonds,charges}
}

function peptide(chain:ReturnType<typeof records>,range:number[]){
  const [first,last]=range
  if(range.length!==2||!range.every(Number.isInteger)||first<1||last<first)throw RangeError('Invalid peptide span')
  const data=chain.filter(x=>x.seq>=first&&x.seq<=last)
  const ends=data.filter(x=>x.atom==='CA')
  if(ends.length!==last-first+1||!ends.length||new Set(ends.map(x=>x.chain)).size!==1)
    throw Error('Incomplete peptide sequence')
  if(data.some(x=>x.seq===last&&x.atom==='OXT'))return data
  const carbon=data.find(x=>x.seq===last&&x.atom==='C')
  const nitrogen=chain.find(x=>x.seq===last+1&&x.atom==='N')
  if(!carbon||!nitrogen||nitrogen.p.distanceTo(carbon.p)>1.6)throw Error('Missing peptide bond at the cleavage site')
  // The modeled terminal oxygen follows the cleaved C–N direction.
  const p=nitrogen.p.clone().sub(carbon.p).setLength(1.31).add(carbon.p)
  data.push({...carbon,p,atom:'OXT',el:'O',key:carbon.residue+'.OXT'})
  return data
}

function closeTerminus(data:ReturnType<typeof records>,group:string){
  const site=data.filter(r=>r.residue===group)
  const alpha=site.find(a=>a.atom==='CA')
  const carbon=site.find(a=>a.atom==='C')
  const oxygen=site.find(a=>a.atom==='O')
  if(!alpha||!carbon||!oxygen||site.some(a=>a.atom==='OXT'))throw Error('Invalid terminal carboxyl '+group)
  const direction=(r:typeof carbon)=>carbon.p.clone().sub(r.p).normalize()
  const p=direction(alpha).add(direction(oxygen)).setLength(1.31).add(carbon.p)
  if(data.some(a=>a!==carbon&&a.p.distanceTo(p)<1.8))throw Error('Terminal oxygen collision at '+group)
  data.push({...carbon,p,atom:'OXT',el:'O',key:group+'.OXT'})
}

export function polymer(ref:Pick<Chain,'chains'|'pdb'|'range'|'termini'>,text:string){
  const chain=records(ref.pdb,text).filter(r=>ref.chains.includes(r.chain))
  const data=ref.range?peptide(chain,ref.range):chain
  for(const group of ref.termini??[])closeTerminus(data,group)
  const origin=data.reduce((v,x)=>v.add(x.p),data[0].p.clone().setScalar(0)).divideScalar(data.length)
  const index=new Map(data.map((a,i)=>[a.key,i]))
  const atoms=data.map(x=>[x.el,...x.p.clone().sub(origin).toArray().map(rounded)])
  const bonds:number[][]=[]
  const add=(i:number,j:number,n=1)=>{
    if(bonds.some(([a,b])=>a===i&&b===j||a===j&&b===i))return
    const d=data[i].p.distanceTo(data[j].p)
    if(!(d>.84&&d<2.3))throw Error('Incorrect polymer link in '+ref.pdb)
    bonds.push([i,j,n])
  }
  const pairs=table(text,'chem_comp_bond',['comp_id','atom_id_1','atom_id_2','value_order'])
  for(const [i,a]of data.entries()){
    for(const [type,source,target,n]of pairs)if(a.type===type&&a.atom===source){
      const j=index.get(a.residue+'.'+target)
      if(j!=null)add(i,j,order(n))
    }
    if(a.atom==='C'&&a.seq){
      const j=data.findIndex(b=>b.atom==='N'&&b.chain===a.chain&&b.seq===a.seq+1)
      if(j>=0)add(i,j)
    }
  }
  const fields=['label_asym_id','label_comp_id','label_atom_id']
  for(const [kind,c1,n1,k1,c2,n2,k2]of table(text,'struct_conn',
    ['conn_type_id',...fields.map(v=>'ptnr1_'+v),...fields.map(v=>'ptnr2_'+v)])){
    if(kind!=='disulf'&&kind!=='covale')continue
    const left=data.filter(x=>x.chain===c1&&x.type===n1&&x.atom===k1)
    const right=data.filter(x=>x.chain===c2&&x.type===n2&&x.atom===k2)
    for(const a of left)for(const b of right)if(a!==b&&a.p.distanceTo(b.p)<2.3)add(index.get(a.key)!,index.get(b.key)!)
  }
  const seen=new Set([0])
  for(const k of seen)for(const [a,b]of bonds)if(k===a||k===b)seen.add(k===a?b:a)
  if(seen.size!==atoms.length)throw Error('Disconnected peptide '+ref.pdb+' '+seen.size+' of '+atoms.length)
  return {pdb:ref.pdb,range:ref.range,termini:ref.termini,sha256:digest(text),atoms,bonds}
}
