import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Vector3, Quaternion } from 'three'

function read(id:string, ligand:string, sha256:string) {
  const source=readFileSync(join(process.argv[2],id+'.pdb'))
  if (createHash('sha256').update(source).digest('hex')!==sha256) throw Error('Unexpected structure '+id)
  const lines=source.toString('ascii').split('\n')
  const trace=new Map<number,Vector3>()
  const atoms:{name:string,position:Vector3,serial:number}[]=[]
  const bonds:number[][]=[]
  for(const line of lines) {
    if (line[21]!=='A' || ![' ','A'].includes(line[16])) continue
    const name=line.slice(12,16).trim(), residue=Number(line.slice(22,26))
    const v=new Vector3(...[30,38,46].map(i=>Number(line.slice(i,i+8))))
    if (line.startsWith('ATOM  ') && name==='CA' && residue<=324) trace.set(residue,v)
    if (line.startsWith('HETATM') && line.slice(17,20)===ligand)
      atoms.push({name,position:v,serial:Number(line.slice(6,11))})
  }
  const indices=new Map(atoms.map((a,i)=>[a.serial,i]))
  for (const line of lines.filter(l=>l.startsWith('CONECT'))) {
    const [from,...to]=line.slice(6).trim().split(/ +/).map(s=>indices.get(Number(s)))
    if (from==null) continue
    for (const j of to) if (j!=null && j>from) bonds.push([from,j])
  }
  const all=[...trace.values(),...atoms.map(a=>a.position)]
  return {id,ligand,sha256,trace,atoms,bonds,all}
}
const caffeine=read('5MZP','CFF','6b534050f448e9838a90f853c8c879633618dd08226ef19789b65d8d9830a4e6')
const adenosine=read('2YDO','ADN','47752abf2452db20bf6b4c39182e19216e0d723107ba016699c840728cf4b711')
function mean(points:Vector3[]) {
  return points.reduce((v,p)=>v.add(p),new Vector3()).divideScalar(points.length)
}
const origin=mean(caffeine.atoms.map(a=>a.position))
for (const v of caffeine.all) v.sub(origin)
const match=[...caffeine.trace.keys()].filter(i=>adenosine.trace.has(i) && caffeine.trace.get(i)!.length()<12)
const sites=(model:typeof caffeine)=>match.map(i=>model.trace.get(i)!)
const reference=sites(caffeine), fitted=sites(adenosine)
const center=mean(reference), offset=mean(fitted)
const target=reference.map(v=>v.clone().sub(center))
for(const p of adenosine.all) p.sub(offset)
// Align the local Cα neighbourhood rigidly to preserve intramolecular distances.
for(let n=0;n<300;n++) {
  const axis=new Vector3()
  let norm=0
  for(let j=0;j<fitted.length;j++) {
    axis.add(new Vector3().crossVectors(fitted[j],target[j]))
    norm+=target[j].lengthSq()
  }
  const theta=axis.length()/norm
  if (theta<1e-10) break
  const q=new Quaternion().setFromAxisAngle(axis.normalize(),theta)
  for(const p of adenosine.all) p.applyQuaternion(q)
}
for(const p of adenosine.all) p.add(center)
const rmsd=Math.sqrt(fitted.reduce((s,v,i)=>s+v.distanceToSquared(reference[i]),0)/match.length)
if (!Number.isFinite(rmsd) || rmsd>2 || match.length<25) throw Error('Check alignment')
const xyz=(v:Vector3)=>v.toArray().map(x=>Number(x.toFixed(3)))
function serialize({id,ligand,sha256,trace,atoms,bonds}:typeof caffeine) {
  return {id,url:'https://www.rcsb.org/structure/'+id,sha256,chain:'A',ligand,
    atoms:atoms.map(a=>({name:a.name,xyz:xyz(a.position)})),bonds,
    backbone:[...trace].map(([i,v])=>[i,...xyz(v)])}
}
const data={units:'Å',license:'CC0',selection:'Chain A, residue numbers ≤324, blank or A alternative. Cα and ligand heavy atoms. CONECT bonds without order.',
  alignment:{reference:'5MZP',radius:12,matched:match.length,rmsd:Number(rmsd.toFixed(3))},
  caffeine:serialize(caffeine),adenosine:serialize(adenosine)}
writeFileSync(new URL('../../data/parameters/receptor.json',import.meta.url),JSON.stringify(data)+'\n')
console.log(data.alignment)
