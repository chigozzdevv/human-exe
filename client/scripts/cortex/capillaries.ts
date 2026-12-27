import { createHash } from 'node:crypto'
import { readFileSync,writeFileSync } from 'node:fs'
import { Mesh } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { fitCapillary } from '../../src/viewer/flow/cortex.ts'
import { specimen } from '../../src/viewer/flow/plexus.ts'
import { mask } from './mask.ts'
import { axes } from './axis.ts'
import { branches } from './branches.ts'
import { spread } from './fit.ts'
import { supply,type Knot } from './supply.ts'
import { release } from './archive.ts'

const folder=process.argv[2]
if(!folder)throw Error('Supply a directory for the H01 volume cache')
const input=readFileSync('../studio/assets/atlas/cortical.glb')
const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(input).buffer,'')
scene.updateMatrixWorld(true)
const vessel=scene.getObjectByName('capillaries')
if(!(vessel instanceof Mesh))throw Error('Missing cortical exchange site')
const sample=fitCapillary(vessel)
const projection=specimen(sample)
const scan=await mask(folder)
const medial=axes(scan,sample.stations.map(s=>s.center))
const paths=branches(medial,projection)
const cap=sample.stations.map(({center,radius:r})=>({v:center.clone().applyMatrix4(projection),r}))
const bed=supply(paths,cap)
const all=[...new Set(bed.flat())]
const before=all.map(node=>node.v.clone())
spread(bed)
const ids=new Map(all.map((p,i)=>[p,i]))
const reference=new Map(all.map((point,i)=>[point.id,i]))
reference.set(medial.roots[0],ids.get(cap[0])!)
reference.set(medial.roots[1],ids.get(cap.at(-1)!)!)
const fitted=all.map((n,i)=>n.id!==undefined?n.v.distanceTo(before[i]):0)
const source={file:release+scan.file,sha256:scan.digest,cortical:createHash('sha256').update(input).digest('hex')}
const nm=(x:number)=>Math.round(1000*x)
function encode({v,r}:Knot){return [nm(v.x),nm(v.y),nm(v.z),nm(r)]}
const layout={
  source,points:all.map(encode),sample:ids.get(cap[0]),
  paths:bed.map(path=>path.map(k=>ids.get(k))),
  traced:paths.map(path=>[ids.get(path[0]),reference.get(path.at(-1)!.id)]),
}
if(layout.traced.flat().some(i=>i===undefined)||Math.max(...fitted)>1.3||cap.some(c=>!before[ids.get(c)!].equals(c.v)))throw Error('Unstable cortical fit')
writeFileSync('../data/parameters/capillaries.json',JSON.stringify(layout)+'\n')
console.log(paths.length,'traces,',all.length,'stations, peak adjustment',nm(Math.max(...fitted)),'nm')
