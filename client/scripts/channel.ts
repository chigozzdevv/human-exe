import { createHash } from 'node:crypto'
import { readFileSync,writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Vector3 } from 'three'

const id='9DMH'
const sha256='56e513f661f40358c18496e7d3dcb80757f96b9b769c19faed8f474165b2cea0'
const source=readFileSync(join(process.argv[2],id+'.cif'))
if(createHash('sha256').update(source).digest('hex')!==sha256)throw Error('Structure revision changed')
const lines=source.toString('utf8').split('\n')
const chains='ABCDE'.split('')
const groups:Vector3[][][]=chains.map(()=>[])
const ligand:Vector3[][]=[[],[]]
const band:Vector3[]=[]
for(const line of lines){
  if(!/^(?:HETATM|ATOM)\s/.test(line))continue
  const [group,,element,atom,alt,residue,chain,,,,x,y,z]=line.split(/\s+/)
  if(alt!=='.'||element==='H')continue
  const v=new Vector3(+x,+y,+z)
  if(group==='ATOM'&&atom==='CA'){
    const segments=groups[chains.indexOf(chain)]
    if(!segments)throw Error('Unexpected chain')
    const prev=segments.at(-1)?.at(-1)
    if(!prev||prev.distanceTo(v)>4.55)segments.push([])
    segments.at(-1)!.push(v)
    if(v.z>=148&&v.z<179)band.push(v)
  }else if(group==='HETATM'&&residue==='ACH'){
    if(!['L','M'].includes(chain))throw Error('Unexpected ligand')
    ligand[chain==='L'?0:1].push(v)
  }
}
if(ligand.some(g=>g.length!==10)||groups.some(parts=>parts.flat().length<300)||band.length<320)
  throw Error('Incomplete acetylcholine reference')
const center=band.reduce((p,v)=>p.add(v),new Vector3()).divideScalar(band.length)
const xyz=(v:Vector3)=>[v.x-center.x,v.z-center.z,center.y-v.y].map(x=>Math.round(x*100)/100)
const subunits=groups.map(parts=>parts.filter(p=>p.length>2).map(p=>p.map(xyz)))
const bound=ligand.map(p=>p.map(xyz))
const data={id,sha256,url:'https://www.rcsb.org/structure/'+id,units:'Å',subunits,bound}
writeFileSync(new URL('../../data/parameters/channel.json',import.meta.url),JSON.stringify(data)+'\n')
console.log(subunits.map(p=>p.flat().length),bound.map(g=>g.length))
