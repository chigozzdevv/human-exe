import { createHash } from 'node:crypto'
import { readFileSync,writeFileSync } from 'node:fs'
import { Vector3 } from 'three'

const input=readFileSync(process.argv[2])
const hash=createHash('sha256').update(input).digest('hex')
if(hash!=='8d101db771ce0263df0669534824ddb2504e1bca0eabc4ebd539e0d855223d11')throw Error('Unexpected revision of 9EA7')
const points:Vector3[]=[]
for(const line of input.toString().split('\n')) {
  if(!line.startsWith('ATOM '))continue
  const row=line.trim().split(/\s+/)
  if(row[3]!=='CA'||row[6]!=='A')continue
  const p=new Vector3(...row.slice(10,13).map(Number))
  const previous=points.at(-1)
  if(!Number.isFinite(p.length())||previous&&p.distanceTo(previous)>4.45)throw Error('Invalid carbon trace')
  points.push(p)
}
if(points.length!==4526)throw Error('Incomplete ApoB100 backbone')
const center=new Vector3()
for(const p of points)center.addScaledVector(p,1/points.length)
const q=new Vector3(),gradient=new Vector3()
let radius=0
for(let k=0;k<170;k++){
  radius=points.reduce((sum,p)=>sum+p.distanceTo(center),0)/points.length
  gradient.setScalar(0)
  for(const p of points) {
    const d=q.subVectors(p,center).length()
    gradient.addScaledVector(q,(d-radius)/d)
  }
  center.addScaledVector(gradient,1.75/points.length)
}
if(!(radius>80&&radius<125)||center.distanceTo(new Vector3(250,250,250))>50)
  throw Error('Unstable LDL fit')
const trace=points.map(p=>p.clone().sub(center).toArray().map(x=>Math.round(x*1000)/1000))
const result={pdb:'9EA7',sha256:hash,unit:'Å',method:'Alpha carbon coordinates relative to the fitted sphere center',
  origin:center.toArray(),radius,trace,url:'https://www.rcsb.org/structure/9EA7',paper:'https://doi.org/10.1038/s41586-024-08467-w'}
console.log(points.length,'residues, mean radius',radius,'Å',center.toArray())
writeFileSync('../data/parameters/lipoprotein.json',JSON.stringify(result)+'\n')
