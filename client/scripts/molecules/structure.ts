import { Vector3 } from 'three'
import { digest,rounded } from './compound.ts'

export interface Selection {
  pdb?:string
  prediction?:{source:string,checksum:string,offset:number,size:number}
  name:string
  chains:string[]
  components:string[]
  center?:string
  axis?:[string,string]
  exclude?:[number,number][]
  membrane?:{source:string,chain:string,spans:number[][]}
  radius?:number
  sha256:string
}

export function table(text:string,name:string,keys:string[]) {
  const start=text.indexOf('\n_'+name+'.')
  if(start<0)return []
  const lines=text.slice(start,text.indexOf('\n#',start)).trim().split('\n')
  if(lines.every(line=>line.startsWith('_'+name+'.'))){
    const values=Object.fromEntries(lines.map(line=>line.slice(name.length+2).trim().split(/\s+/)))
    if(keys.some(k=>values[k]==null))throw Error('Missing '+name+' attribute')
    return [keys.map(k=>values[k])]
  }
  const labels=lines.filter(row=>row.startsWith('_'+name+'.')).map(x=>x.trim().slice(name.length+2))
  const indices=keys.map(k=>labels.indexOf(k))
  if(indices.includes(-1))throw Error('Missing '+name+' column')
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

function plane(region:ReturnType<typeof records>,center:Vector3,ref:NonNullable<Selection['membrane']>) {
  const backbone=region.filter(v=>v.chain===ref.chain&&v.atom==='CA')
  const average=(items:typeof backbone)=>items.reduce((p,a)=>p.add(a.p),new Vector3()).divideScalar(items.length)
  const paths=ref.spans.map(([start,end])=>{
    const atoms=backbone.filter(a=>a.seq>=start&&a.seq<=end)
    if(atoms.length<10)return
    const first=average(atoms.slice(0,4)),last=average(atoms.slice(-4))
    if(first.distanceTo(last)<12)return
    return {mid:first.clone().lerp(last,.5).sub(center),direction:first.sub(last).normalize()}
  }).filter(v=>v!=null)
  if(paths.length<2)throw RangeError('Insufficient membrane spans for '+ref.source)
  const normal=paths[0].direction.clone()
  for(let iteration=0;iteration<4;iteration++){
    const sum=new Vector3()
    for(const {direction}of paths)sum.addScaledVector(direction,direction.dot(normal))
    normal.copy(sum.normalize())
  }
  const coordinates=paths.map(p=>p.mid.dot(normal)).sort((a,b)=>a-b)
  const offset=(coordinates[Math.floor(paths.length/2)]+coordinates[Math.floor((paths.length-1)/2)])/2
  return {source:ref.source,offset:rounded(offset),normal:normal.toArray().map(rounded),segments:paths.length}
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
  const region=all.filter(a=>a.group==='ATOM'&&ref.chains.includes(a.chain)&&(!usable||usable.has(a.seq))&&
    !ref.exclude?.some(([from,to])=>a.seq>=from&&a.seq<=to))
  const component=all.filter(a=>ref.components.includes(a.chain+'.'+a.type)||ref.components.includes(a.residue))
  for(const c of ref.components)if(!component.some(a=>a.chain+'.'+a.type===c||a.residue===c))throw Error('Missing '+id+' '+c)
  for(const c of ref.chains)if(!region.some(a=>a.chain===c))throw Error('Missing '+id+' chain '+c)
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
  const selected=[...component,...region.filter(a=>near.has(a.residue))]
  if(!trace.length||!near.size||new Set(selected.map(a=>a.key)).size!==selected.length)throw Error('Check '+id+' pocket')
  const pairs=table(templates,'chem_comp_bond',['comp_id','atom_id_1','atom_id_2','value_order'])
  const lookup=new Map(selected.map((a,i)=>[a.key,i]))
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
    if(i<component.length&&['N','O','S','FE','ZN','MG','CA'].includes(a.el))for(const [j,b] of selected.entries()){
      if(j<component.length||!['O','N','S'].includes(b.el))continue
      const distance=a.p.distanceTo(b.p)
      if(distance<=3.35)contacts.push([i,j,rounded(distance)])
    }
  }
  const link=ref.prediction?'https://alphafold.ebi.ac.uk/entry/'+ref.prediction.source:undefined
  if(usable&&(!selected.some(a=>a.key===ref.center)||!bonds.length))throw Error('Check prediction confidence for '+id)
  return {id,sha256,name:ref.name,link,axis,membrane,trace:trace.filter(row=>row.length>2),count:component.length,
    atoms:selected.map(a=>[a.el,...local(a.p)]),names:selected.map(a=>a.key),bonds,contacts}
}
