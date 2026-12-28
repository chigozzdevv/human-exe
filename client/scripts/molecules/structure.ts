import { Matrix4,Vector3 } from 'three'
import type { Protein } from '../../src/simulation/molecular/library.ts'
import { waterPath } from './water.ts'
import { category,origin } from './origin.ts'
import { digest,rounded } from './compound.ts'

export interface Selection {
  pdb?:string
  prediction?:{source:string,checksum:string,offset:number,size:number}
  name:string
  chains:string[]
  group?:Protein['group']
  components:string[]
  context?:string[]
  assembly?:number
  center?:string
  landmark?:string
  axis?:[string,string]
  exclude?:[number,number][]
  membrane?:{source:string,chain:string,spans:number[][],cytosolicStart?:boolean}
  aquaporin?:boolean
  radius?:number
  sha256:string
}

export function table(text:string,name:string,keys:string[]) {
  const start=text.indexOf('\n_'+name+'.')
  if(start<0)return []
  const lines=text.slice(start,text.indexOf('\n#',start)).trim().split('\n')
  if(lines.every(line=>line.startsWith('_'+name+'.'))){
    const values:Record<string,string>=Object.fromEntries(lines.map(line=>line.slice(name.length+2).trim().split(/\s+/)))
    if(keys.some(k=>values[k]==null))throw Error('Missing '+name+' attribute')
    return [keys.map(k=>values[k])]
  }
  const labels=lines.filter(row=>row.startsWith('_'+name+'.')).map(x=>x.trim().slice(name.length+2))
  const indices=keys.map(k=>labels.indexOf(k))
  if(indices.includes(-1))throw Error('Missing '+name+' column')
  if(name==='pdbx_struct_oper_list'||name==='struct_conn'){
    const tokens=lines.slice(labels.length).join(' ').match(/'[^']*'|"[^"]*"|\S+/g)??[]
    if(tokens.length%labels.length)throw Error('Malformed '+name+' record')
    return Array.from({length:tokens.length/labels.length},(_,row)=>indices.map(i=>tokens[row*labels.length+i]))
  }
  return lines.slice(labels.length).filter(s=>s.trim()).map(line=>{
    const row=line.trim().split(/\s+/)
    if(row.length!==labels.length)throw Error('Unexpected '+name+' format '+line.slice(0,60))
    return indices.map(i=>row[i].replace(/^(["'])(.*)\1$/,'$2'))
  })
}

export function records(id:string,text:string) {
  return table(text,'atom_site',['group_PDB','type_symbol','label_atom_id','label_alt_id','label_comp_id','label_asym_id',
    'label_seq_id','Cartn_x','Cartn_y','Cartn_z','pdbx_PDB_model_num','auth_seq_id'])
    .filter(([,el,,alt,,,,,,,model])=>model==='1'&&['.','A'].includes(alt)&&!['H','D'].includes(el))
    .map(([group,el,atom,,type,chain,seq,x,y,z,,auth])=>{
      const residue=chain+'.'+type+auth
      const p=new Vector3(+x,+y,+z)
      if(!Number.isFinite(p.lengthSq()))throw Error('Invalid coordinate in '+id)
      return {group,el,atom,type,chain,seq:+seq,auth,residue,key:residue+'.'+atom,p}
    })
}

export function plane(region:{chain:string,atom:string,seq:number,p:Vector3}[],center:Vector3,ref:NonNullable<Selection['membrane']>) {
  const backbone=region.filter(v=>v.chain===ref.chain&&v.atom==='CA')
  const average=(items:typeof backbone)=>items.reduce((p,a)=>p.add(a.p),new Vector3()).divideScalar(items.length)
  const paths=ref.spans.map(([start,end],index)=>{
    const atoms=backbone.filter(a=>a.seq>=start&&a.seq<=end)
    if(atoms.length<10)return
    const first=average(atoms.slice(0,4)),last=average(atoms.slice(-4))
    if(first.distanceTo(last)<12)return
    return {index,mid:first.clone().lerp(last,.5).sub(center),direction:first.sub(last).normalize()}
  }).filter(v=>v!=null)
  if(paths.length<2)throw RangeError('Insufficient membrane spans for '+ref.source)
  const normal=paths[0].direction.clone()
  for(let iteration=0;iteration<4;iteration++){
    const sum=new Vector3()
    for(const {direction}of paths)sum.addScaledVector(direction,direction.dot(normal))
    normal.copy(sum.normalize())
  }
  if(Boolean(paths[0].index%2)!==!!ref.cytosolicStart)normal.negate()
  const coordinates=paths.map(p=>p.mid.dot(normal)).sort((a,b)=>a-b)
  const offset=(coordinates[Math.floor(paths.length/2)]+coordinates[Math.floor((paths.length-1)/2)])/2
  return {source:ref.source,offset:rounded(offset),normal:normal.toArray().map(rounded),segments:paths.length}
}

function expand(text:string,assembly:number,source:ReturnType<typeof records>){
  const row=table(text,'pdbx_struct_assembly_gen',['assembly_id','oper_expression','asym_id_list']).find(([id])=>+id===assembly)
  if(!row||!/^1(,\d+)*$/.test(row[1]))throw Error('Unsupported biological assembly')
  const fields=[1,2,3].flatMap(i=>['matrix['+i+'][1]','matrix['+i+'][2]','matrix['+i+'][3]','vector['+i+']'])
  const transforms=table(text,'pdbx_struct_oper_list',['id',...fields])
  const chains=new Set(row[2].split(','))
  const copies=row[1].split(',').slice(1)
  const atoms=source.filter(a=>chains.has(a.chain))
  return copies.flatMap(key=>{
    const transform=transforms.find(x=>x[0]===key)?.slice(1).map(Number)
    if(!transform)throw Error('Missing assembly matrix')
    const matrix=new Matrix4().fromArray([...transform,0,0,0,1]).transpose()
    if(!(Math.abs(matrix.determinant()-1)<.0001))throw Error('Invalid assembly transform')
    return atoms.map(a=>({...a,p:a.p.clone().applyMatrix4(matrix),chain:key+'/'+a.chain,key:key+'/'+a.key,residue:key+'/'+a.residue}))
  })
}

function reliable(text:string,key:NonNullable<Selection['prediction']>){
  const {checksum,source}=key
  const entry=text.match(/^_entry.id\s+(\S+)/m)?.[1]
  const digest=text.match(/^_ma_target_ref_db_details.seq_db_sequence_checksum\s+(\w+)/m)?.[1]
  if(entry!=='AF-'+source+'-F1'||digest!==checksum)throw Error('Check the UniProt mapping for '+source)
  const scores=table(text,'atom_site',['label_atom_id','label_seq_id','B_iso_or_equiv'])
  return new Set(scores.filter(([name,,value])=>name==='CA'&&+value>=70).map(([,position])=>+position))
}

export function structure(id:string,ref:Selection,text:string,templates=text) {
  const sha256=digest(text)
  const usable=ref.prediction&&reliable(text,ref.prediction)
  const all=records(id,text)
  // Modified amino acids can be deposited as nonstandard atoms within the peptide chain.
  const modifications=category(text,'pdbx_struct_mod_residue').filter(r=>r.label_comp_id!==r.parent_comp_id)
  for(const atom of all)if(atom.group==='HETATM'&&modifications.some(r=>r.label_asym_id===atom.chain&&
    +r.label_seq_id===atom.seq&&r.label_comp_id===atom.type))atom.group='ATOM'
  const region=all.filter(a=>a.group==='ATOM'&&ref.chains.includes(a.chain)&&(!usable||usable.has(a.seq))&&
    !ref.exclude?.some(([from,to])=>a.seq>=from&&a.seq<=to))
  const take=(keys:string[])=>all.filter(a=>keys.includes(a.chain+'.'+a.type)||keys.includes(a.residue))
  const component=take(ref.components)
  const context=take(ref.context??[])
  if(ref.assembly){
    region.push(...expand(text,ref.assembly,region))
    context.push(...expand(text,ref.assembly,[...component,...context]))
  }
  for(const c of ref.components)if(!component.some(a=>a.chain+'.'+a.type===c||a.residue===c))throw Error('Missing '+id+' '+c)
  for(const c of ref.chains)if(!region.some(a=>a.chain===c))throw Error('Missing '+id+' chain '+c)
  for(const c of ref.context??[])if(!context.some(a=>a.chain+'.'+a.type===c||a.residue===c))throw Error('Missing nearby molecule '+c)
  const point=(key:string)=>{
    const p=all.find(a=>a.key===key)?.p
    if(!p)throw Error('Missing '+key+' in '+id)
    return p.clone()
  }
  const mean=(list:typeof all)=>list.reduce((sum,a)=>sum.add(a.p),new Vector3()).divideScalar(list.length)
  const center=ref.center?point(ref.center):mean(component.length?component:region)
  const membrane=ref.membrane&&plane(region,center,ref.membrane)
  const axis=membrane?membrane.normal:ref.axis?point(ref.axis[1]).sub(point(ref.axis[0])).normalize().toArray().map(rounded):undefined
  const local=(p:Vector3)=>p.clone().sub(center).toArray().map(rounded)
  const trace:number[][][]=[]
  let previous:typeof region[number]|undefined
  for(const a of region)if(a.atom==='CA'){
    if(!previous||a.chain!==previous.chain||a.seq!==previous.seq+1||a.p.distanceTo(previous.p)>4.55)trace.push([])
    trace.at(-1)!.push(local(a.p))
    previous=a
  }
  const radius=ref.radius??6.2
  const near=new Set(region.filter(a=>component.length?component.some(b=>a.p.distanceToSquared(b.p)<radius**2):
    a.p.distanceTo(center)<radius).map(a=>a.residue))
  const channel=ref.aquaporin&&membrane&&ref.membrane&&waterPath(region,ref.membrane.chain,membrane.normal)
  if(ref.aquaporin&&!channel)throw Error('Missing pore frame in '+id)
  if(channel)for(const atom of region)if(channel.points.some(p=>atom.p.distanceToSquared(p)<5.4**2))near.add(atom.residue)
  const pore=channel?{...channel,points:channel.points.map(local)}:undefined
  const pocket=region.filter(a=>near.has(a.residue))
  const reference=origin(text,id,region.filter(a=>!a.chain.includes('/')),pocket.map(a=>({seq:a.seq,chain:a.chain.split('/').at(-1)!})))
  const selected=[...component,...context,...pocket]
  if(!trace.length||!near.size||new Set(selected.map(a=>a.key)).size!==selected.length)throw Error('Check '+id+' pocket')
  const pairs=table(templates,'chem_comp_bond',['comp_id','atom_id_1','atom_id_2','value_order'])
  const lookup=new Map(selected.map((a,i)=>[a.key,i]))
  const landmark=ref.landmark??(component.length?undefined:ref.center)
  if(landmark&&!region.some(a=>a.key===landmark&&near.has(a.residue)))throw Error('Missing structural landmark for '+id)
  const modified=modifications.find(r=>landmark?.startsWith(r.label_asym_id+'.'+r.label_comp_id+r.auth_seq_id+'.'))
  const modification=modified?category(text,'chem_comp').find(r=>r.id===modified.label_comp_id)?.name:undefined
  const bonds:number[][]=[]
  const contacts:number[][]=[]
  const bond=(a:number,b:number,n:number)=>{
    const d=selected[a].p.distanceTo(selected[b].p)
    if(d<.78||d>2.54)throw Error('Invalid bond in '+id+' '+selected[a].key+' '+selected[b].key+' '+d)
    bonds.push([a,b,n])
  }
  for(const [i,a] of selected.entries()){
    for(const [res,atom,target,order] of pairs)if(res===a.type&&atom===a.atom){
      const j=lookup.get(a.residue+'.'+target)
      if(j!=null)bond(i,j,order==='doub'?2:order==='trip'?3:1)
    }
    if(a.group==='ATOM'&&a.atom==='C'){
      const j=selected.findIndex(b=>b.chain===a.chain&&b.seq===a.seq+1&&b.atom==='N')
      if(j>=0&&a.p.distanceTo(selected[j].p)<1.72)bond(i,j,1)
    }
    if(i<component.length&&['N','O','S','FE','ZN','MG','CA','NA','K'].includes(a.el))for(const [j,b] of selected.entries()){
      if(j<component.length+context.length||!['O','N','S'].includes(b.el))continue
      const distance=a.p.distanceTo(b.p)
      if(distance<=3.35)contacts.push([i,j,rounded(distance)])
    }
  }
  const coordination:number[][]=[]
  const fields=[1,2].flatMap(n=>['label_asym_id','label_comp_id','auth_seq_id','label_atom_id','symmetry'].map(k=>'ptnr'+n+'_'+k))
  const metals=component.some(v=>['MG','ZN','FE','NA','K','CA'].includes(v.el))
  for(const [kind,a,r,i,x,u,b,s,j,y,v] of table(text,'struct_conn',['conn_type_id',...fields])){
    if(u!=='1_555'||v!=='1_555')continue
    const first=lookup.get(a+'.'+r+i+'.'+x)
    const second=lookup.get(b+'.'+s+j+'.'+y)
    if(first==null||second==null)continue
    if(kind==='disulf'||kind==='covale'){
      if(!bonds.some(([m,n])=>m===first&&n===second||m===second&&n===first))bond(first,second,1)
    }else if(kind==='metalc'&&metals&&(first<component.length||second<component.length)){
      const d=selected[first].p.distanceTo(selected[second].p)
      if(d<2.55)coordination.push([first,second,rounded(d)])
    }
  }
  const link=ref.prediction?'https://alphafold.ebi.ac.uk/entry/'+ref.prediction.source:undefined
  if(usable&&(!selected.some(a=>a.key===ref.center)||!bonds.length))throw Error('Check prediction confidence for '+id)
  return {id,sha256,reference,name:ref.name,group:ref.group,link,axis,membrane,pore,landmark,modification,context:context.length||undefined,
    coordination:coordination.length?coordination:undefined,trace:trace.filter(row=>row.length>2),count:component.length,
    atoms:selected.map(a=>[a.el,...local(a.p)]),names:selected.map(a=>a.key),bonds,contacts}
}
