import { createHash } from 'node:crypto'
import { readFileSync,writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Matrix4,Vector3 } from 'three'

const folder=process.argv[2]
const pdb='6JXK'
const data=readFileSync(join(folder,pdb+'.cif'))
const sha256=createHash('sha256').update(data).digest('hex')
if(sha256!=='45c00cc78e08ba0d7768f87c24ba42494914c9bfae16f5535d4a800f5915de8d')
  throw Error('Review the gastric pump structure revision')
const source='P19156'
const annotation=readFileSync(join(folder,source+'.txt'),'utf8')
const helices=Array.from(annotation.matchAll(/^FT   TRANSMEM\s+(\d+)\.\.(\d+)/gm),m=>[+m[1],+m[2]])
const alignment=data.toString().match(/^1\s+1\s+6JXK\s+A\s+2\s+\?\s+987\s+\?\s+P19156\s+(\d+)\s+\?\s+1034\s+\?\s+(\d+)/m)
if(!alignment||helices.length!==10)throw Error('Check the ATP4A sequence mapping')
const offset=+alignment[1]-Number(alignment[2])
const atoms:{chain:string,code:number,position:Vector3}[]=[]
const trace=new Map<number,Vector3>()
const ids:number[]=[],cysteine:number[]=[]
const elements=['C','N','O','S']
let sulfur=-1
for(const line of data.toString().split('\n')){
  if(!/^ATOM\s/.test(line))continue
  const [,,element,atom,alt,res,chain,,,,x,y,z,,,,seq]=line.split(/\s+/)
  if((chain!=='A'&&chain!=='B')||alt!=='.')continue
  const position=new Vector3(+x,+y,+z)
  const carbon=atom==='CA'
  const code=elements.indexOf(element)
  const i=atoms.length
  if(code<0||!Number.isFinite(position.length()))throw Error('Invalid atom in '+pdb)
  if(carbon){
    if(chain==='A')trace.set(+seq+offset,position)
    ids.push(i)
  }
  if(chain==='A'&&seq==='813'&&res==='CYS'){
    cysteine.push(i)
    if(atom==='SG')sulfur=i
  }
  atoms.push({position,chain,code})
}
if(atoms.length!==9834||ids.length!==1258||sulfur===-1)throw Error('Missing pump subunit or binding landmark')
const inner=new Vector3(),outer=new Vector3()
for(const [n,[a,b]] of helices.entries()){
  for(let k=0;k<4;k++){
    inner.add(trace.get(n%2?b-k:a+k)!)
    outer.add(trace.get(n%2?a+k:b-k)!)
  }
}
const mid=inner.clone().add(outer).multiplyScalar(.5/(helices.length*4))
const y=outer.clone().sub(inner).normalize()
const x=y.clone().cross(atoms[sulfur].position.clone().sub(mid)).normalize()
const z=x.clone().cross(y).normalize()
const basis=new Matrix4().makeBasis(x,y,z).setPosition(mid)
const toLocal=basis.clone().invert()
const model={
  pdb,sha256,source,helices,offset,basis:basis.elements,sequence:3,chains:['A','B'],
  elements,scale:.01,split:atoms.findIndex(a=>a.chain==='B'),ids,cysteine,sulfur,
  atoms:atoms.flatMap(({position,code})=>[...position.applyMatrix4(toLocal).toArray().map(n=>Math.round(n*100)),code]),
}
writeFileSync('../data/parameters/pump.json',JSON.stringify(model)+'\n')
console.log(pdb,ids.length,'residues',atoms.length,'atoms',atoms[sulfur].position.toArray())
