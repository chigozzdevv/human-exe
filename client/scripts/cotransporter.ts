import { createHash } from 'node:crypto'
import { readFileSync,writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Matrix4,Vector3 } from 'three'

const folder=process.argv[2]
if(!folder)throw Error('Provide the folder containing the AlphaFold coordinates and UniProt entry for Q13621')
const source='Q13621',model='AF-Q13621-F1-model_v6'
const data=readFileSync(join(folder,model+'.cif'))
const sha256=createHash('sha256').update(data).digest('hex')
if(sha256!=='57942813956ed99e85c4d34b42cd339d6f0bf7dddb30aa1962f9f537367fe17b')
  throw Error('Review the NKCC2 prediction revision')
const raw=data.toString()
const annotation=readFileSync(join(folder,source+'.txt'),'utf8')
const checksum=raw.match(/^_ma_target_ref_db_details.seq_db_sequence_checksum\s+(\w+)/m)?.[1]
if(!annotation.includes('AC   '+source+';')||!checksum||!annotation.includes(checksum+' CRC64;')||
   !annotation.includes('GN   Name=SLC12A1')||!raw.includes('_entry.id AF-Q13621-F1'))
  throw Error('Check the human SLC12A1 sequence mapping')

// Exclude the flexible termini and the low-confidence loop, including its isolated residue 455.
const ranges=[[175,448],[458,646]]
const ids:number[]=[],residues:number[]=[],confidence:number[]=[]
const elements=['C','N','O','S']
const atoms:{position:Vector3,code:number}[]=[]
const backbone=new Map<number,Vector3>()
for(const line of raw.split('\n')){
  if(!line.startsWith('ATOM '))continue
  const [,,element,name,alt,,chain,,seq,,x,y,z,,score,,,,,,frame,entry]=line.split(/\s+/)
  if(!ranges.some(([a,b])=>+seq>=a&&+seq<=b))continue
  const position=new Vector3(+x,+y,+z)
  const code=elements.indexOf(element)
  if(!Number.isFinite(position.length())||alt!=='.'||chain!=='A'||frame!=='1'||entry!==source||
    !(+score>=70&&+score<=100)||code<0)throw Error('Unexpected atom in '+model)
  if(name==='CA'){
    ids.push(atoms.length)
    residues.push(+seq)
    confidence.push(+score)
    backbone.set(+seq,position)
  }
  atoms.push({position,code})
}
if(atoms.length!==3519||backbone.size!==463||ids.length!==463)throw Error('Incomplete NKCC2 core')

// These alternating backbone intervals orient the illustration, without assigning experimental helix boundaries.
const segments=[[178,199],[205,231],[259,284],[298,318],[320,344],[379,400],[413,431],[494,520],[544,562],[563,584]]
const inside=new Vector3(),outside=new Vector3()
for(const [i,[a,b]]of segments.entries()){
  for(let j=0;j<4;j++){
    inside.add(backbone.get(i%2?b-j:a+j)!)
    outside.add(backbone.get(i%2?a+j:b-j)!)
  }
}
const mid=inside.clone().add(outside).multiplyScalar(1/(8*segments.length))
const y=outside.clone().sub(inside).normalize()
const z=backbone.get(178)!.clone().sub(mid)
const x=y.clone().cross(z).normalize()
z.crossVectors(x,y)
const basis=new Matrix4().makeBasis(x,y,z).setPosition(mid)
const local=basis.clone().invert()
const record={
  source,model,checksum,sha256,ranges,segments,basis:basis.elements,elements,scale:.01,
  ids,residues,confidence,
  atoms:atoms.flatMap(({position,code})=>[...position.applyMatrix4(local).toArray().map(n=>Math.round(n*100)),code]),
}
writeFileSync(new URL('../../data/parameters/nkcc2.json',import.meta.url),JSON.stringify(record)+'\n')
console.log(model,ids.length,'residues',atoms.length,'non-hydrogen atoms')
