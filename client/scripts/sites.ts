import { createHash } from 'node:crypto'
import { readFileSync,writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Vector3 } from 'three'
import { origin } from './molecules/origin.ts'
import { plane,type Selection } from './molecules/structure.ts'
import references from '../../studio/assets/bindings/sites.json' with {type:'json'}

interface Fold {
  environment:string
  layer?:Selection['membrane']
  support?:string
  omit?:number[][]
}
type Structure=(typeof references)[keyof typeof references] & {dictionary?:string,topology?:string,fold?:Fold}

function read(id:string,ref:Structure) {
  const input=readFileSync(join(process.argv[2],id+'.cif'))
  if(createHash('sha256').update(input).digest('hex')!==ref.sha256)throw Error('Recheck revision '+id)
  const raw=input.toString('utf8')
  function loop(name:string,required:string[],source=raw) {
    const offset=source.indexOf('\n_'+name+'.')
    const end=source.indexOf('\n#',offset)
    if(offset===-1||end===-1)throw Error('No '+name+' records in '+id)
    const rows=source.slice(offset,end).trim().split('\n')
    const fields=rows.filter(r=>r.startsWith('_'+name+'.')).map(r=>r.trim().slice(name.length+2))
    const index=required.map(key=>fields.indexOf(key))
    if(index.includes(-1))throw Error('Missing '+name+' column')
    return rows.slice(fields.length).filter(r=>r.trim()).map(r=>{
      const t=r.trim().split(/\s+/)
      if(t.length!==fields.length)throw Error('Unsupported row '+r)
      return index.map(i=>t[i].replace(/^["']|["']$/g,''))
    })
  }
  const sites=loop('atom_site',['group_PDB','type_symbol','label_atom_id','label_alt_id','label_comp_id',
    'label_asym_id','label_seq_id','Cartn_x','Cartn_y','Cartn_z','pdbx_PDB_model_num','auth_seq_id'])
    .filter(([,element,,alt,,,,,,,model])=>['.','A'].includes(alt)&&element!=='H'&&model==='1')
    .map(([group,element,name,,type,chain,seq,x,y,z,,auth])=>({group,name,type,chain,element,auth,
      seq:Number(seq==='.'?auth:seq),polymer:seq!=='.',p:new Vector3(+x,+y,+z)}))
  const polymer=ref.ligand==='peptide'
  const carbohydrate=ref.ligand==='glycan'
  const drug=sites.filter(a=>a.chain.length===1&&ref.copy.includes(a.chain)&&(
    polymer?a.polymer:carbohydrate||a.group==='HETATM'&&a.type===ref.ligand))
  if(drug.length!==ref.count)throw Error('Incomplete '+id+' ligand')
  const center=drug.reduce((v,a)=>v.add(a.p),new Vector3()).divideScalar(drug.length)
  const sq=(p:Vector3)=>Math.min(...drug.map(a=>p.distanceToSquared(a.p)))
  const mapping=new Map<number,number>()
  let spans:number[][]=[]
  if(ref.topology){
    const sequence=readFileSync(join(process.argv[2],ref.topology+'.txt'),'utf8')
    spans=Array.from(sequence.matchAll(/^FT   TRANSMEM\s+(\d+)\.\.(\d+)/gm),m=>[+m[1],+m[2]])
    const assignments=loop('struct_ref_seq',['pdbx_db_accession','pdbx_strand_id','seq_align_beg','seq_align_end','db_align_beg','db_align_end'])
    for(const [source,chain,begin,end,start,stop] of assignments){
      if(source!==ref.topology||chain!==ref.chains)continue
      if(+end-Number(begin)!==+stop-Number(start))throw Error('Ambiguous receptor alignment for '+id)
      for(let k=+begin;k<=+end;k++)mapping.set(k,k-Number(begin)+Number(start))
    }
    if(!sequence.includes('AC   '+ref.topology)||!spans.length||!mapping.size)throw Error('Missing membrane annotation for '+id)
  }
  const region=sites.filter(a=>a.group==='ATOM'&&a.chain.length===1&&ref.chains.includes(a.chain)&&(!mapping.size||mapping.has(a.seq)))
  const codes=(a:typeof region[number])=>a.chain+':'+a.seq
  const near=new Set(region.filter(a=>sq(a.p)<6.2**2).map(codes))
  const receptor=id==='5MZP'||id==='2YDO'
  const shell=!ref.topology&&!receptor&&id!=='2HI4'
  const selected=region.filter(a=>shell?near.has(codes(a)):!receptor||+a.auth<=324)
  if(near.size<6)throw Error('No contacts in '+id)
  const points=[...drug,...selected]
  const bonds:number[][]=[]
  const dictionary=ref.dictionary
  if(dictionary&&!Object.hasOwn(references,dictionary))throw Error('Unknown bond source for '+id)
  const templates=loop('chem_comp_bond',['comp_id','atom_id_1','atom_id_2','value_order'],
    dictionary?readFileSync(join(process.argv[2],dictionary+'.cif'),'utf8'):raw)
  for(const code of new Set(points.map(codes))) {
    const indices=new Map(points.flatMap((a,i)=>code===codes(a)?[[a.name,i] as const]:[]))
    const part=points[indices.values().next().value!]
    for(const [type,x,y,order] of templates) {
      if(type!==part.type||!indices.has(x)||!indices.has(y))continue
      const i=indices.get(x)!,j=indices.get(y)!
      const d=points[i].p.distanceTo(points[j].p)
      if(d<.86||d>2.22)throw Error('Bond length '+id+' '+type+' '+d)
      bonds.push([i,j,order==='doub'?2:1])
    }
    if(part.polymer && indices.has('C')){
      const j=points.findIndex(a=>a.name==='N'&&a.seq===part.seq+1&&a.chain===part.chain)
      if(j!==-1&&points[j].p.distanceTo(points[indices.get('C')!].p)<1.7)bonds.push([indices.get('C')!,j,1])
    }
  }
  if(polymer || carbohydrate) {
    const partners=['ptnr1','ptnr2'].flatMap(n=>[n+'_label_asym_id',n+'_auth_seq_id',n+'_label_atom_id'])
    const index=(chain:string,residue:string,atom:string)=>
      drug.findIndex(a=>a.chain===chain&&a.auth===residue&&a.name===atom)
    for(const [kind,a,b,c,d,e,f] of loop('struct_conn',['conn_type_id',...partners])) {
      if(kind!=='covale'&&kind!=='disulf')continue
      const i=index(a,b,c),j=index(d,e,f)
      if(i<0||j<0||bonds.some(([x,y])=>x===i&&y===j||y===i&&x===j))continue
      const distance=drug[i].p.distanceTo(drug[j].p)
      if(distance<.86||distance>2.22)throw Error('Invalid ligand bridge in '+id)
      bonds.push([i,j,1])
    }
  }
  const reached=new Set([0])
  for(const i of reached)for(const [a,b] of bonds){
    if(a===i)reached.add(b)
    if(b===i)reached.add(a)
  }
  if(reached.size!==drug.length)throw Error('Disconnected ligand in '+id+' '+reached.size+'/'+drug.length)
  const xyz=(p:Vector3)=>p.clone().sub(center).toArray().map(v=>Math.round(v*1000)/1000)
  const trace:number[][][]=[]
  let prev:typeof region[number]|undefined
  const {fold,...metadata}=ref
  const scaffold=fold?sites.filter(a=>a.group==='ATOM'&&a.chain.length===1&&a.name==='CA'&&
    (fold.support?.includes(a.chain)||ref.chains.includes(a.chain)&&!fold.omit?.some(([start,end])=>a.seq>=start&&a.seq<=end))):region
  const planeData=fold?.layer&&plane(scaffold.map(a=>({...a,atom:a.name})),center,fold.layer)
  for(const a of scaffold) {
    if(a.name!=='CA'||!fold&&a.p.distanceTo(center)>28)continue
    if(!prev||a.chain!==prev.chain||a.seq!==prev.seq+1||a.p.distanceTo(prev.p)>4.55)trace.push([])
    trace.at(-1)!.push(xyz(a.p))
    prev=a
  }
  console.log(id,ref.name,near.size,'residues',points.length,'atoms',bonds.length,'bonds')
  const names=points.map(a=>a.chain+'.'+a.type+a.auth+'.'+a.name)
  const polar:number[][]=[]
  for(let i=0;i<drug.length;i++)if(['O','N'].includes(drug[i].element))
    for(let j=drug.length;j<points.length;j++)if(['O','N'].includes(points[j].element)){
      const d=drug[i].p.distanceTo(points[j].p)
      if(d>=2.4&&d<=3.5)polar.push([i,j,Math.round(d*1000)/1000])
    }
  const metal:number[][]=[]
  if(id==='2HI4'){
    const index=(key:string)=>names.indexOf(key)
    const i=index('B.HEM900.FE'),j=index('A.CYS458.SG')
    if(i<0||j<0||Math.abs(points[i].p.distanceTo(points[j].p)-2.348)>.002)
      throw Error('Missing CYP1A2 heme coordination')
    metal.push([i,j])
  }
  let membrane
  if(ref.topology){
    const backbone=new Map<number,number>()
    for(const [i,a]of points.entries())if(i>=drug.length&&a.name==='CA')backbone.set(mapping.get(a.seq)!,i)
    const helices=spans.map(([a,b])=>Array.from({length:b-a+1},(_,i)=>{
      const k=backbone.get(a+i)
      if(k==null)throw Error('Missing membrane residue '+(a+i)+' in '+id)
      return k
    }))
    membrane={source:ref.topology,spans,helices}
  }
  if(shell!==!!fold)throw Error('Missing scaffold or conflicting membrane for '+id)
  const reference=origin(raw,id,scaffold,region.filter(a=>near.has(codes(a))))
  return {id,...metadata,reference,shell,metal,membrane,environment:fold?.environment,plane:planeData,
    atoms:points.map(a=>[a.element,...xyz(a.p)]),names,polar,bonds,trace:trace.filter(c=>c.length>2)}
}
const data=Object.fromEntries(Object.entries(references).map(([id,ref])=>[id,read(id,ref)]))
writeFileSync(new URL('../../data/parameters/sites.json',import.meta.url),JSON.stringify(data)+'\n')
