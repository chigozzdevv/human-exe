import { MeshoptSimplifier } from 'meshoptimizer'
import { meshParts,saveMesh } from '../glb.ts'
import { archive,release } from './archive.ts'
import { neuron,synapses } from './contacts.ts'
import { passages } from './passage.ts'
import { surface } from '../volume.ts'
import { anchor,volume } from './volume.ts'

const cache=process.argv[2]
if(!cache)throw Error('Supply a directory for the H01 range cache')
await MeshoptSimplifier.ready
const input=archive(cache)
const contacts=await synapses(input)
const site=contacts.find(c=>c.id==='50564751')!
const tissue=await volume(input,'c2',256,30500)
const labels=await volume(input,'c2/subcompartments',256,30500)
const interstitium=await volume(input,'c2',64,9440,[4.8,10.38,-4.44])
const routes=passages(interstitium)
const branch=await volume(input,'c2',32,4400,site.post)
const close=await volume(input,'c2',8,1620,site.post)
const axon=close.at(...site.pre)
if(axon!==9849046826||close.at(...site.post)!==neuron||contacts.length!==1384)
  throw Error('Unexpected H01 synaptic partners')

const somas=new Set([648708023,576463815,372357308,881579670,677953807,954438735,721815933])
const glia=new Set([823541400,823555613,9805360893,706952866])
const branches=new Set([357916169,736562062,896253192,1172739317,1012141341,750666643,736489925,
  489281443,416158113,590742814])
const selected=new Set<number>()
for(const {pre,post} of contacts)if(Math.hypot(...post)<24) {
  const id=tissue.at(pre[0]*4-post[0]*3,pre[1]*4-post[1]*3,pre[2]*4-post[2]*3)
  if(id&&id!==axon&&id!==neuron&&!glia.has(id)&&!somas.has(id)&&!branches.has(id))selected.add(id)
}
const counts=new Map<number,number>()
for(let i=0;i<tissue.voxels.length;i++)if(labels.voxels[i]===100) {
  const id=tissue.voxels[i]
  if(id!==neuron&&id!==axon)counts.set(id,1+(counts.get(id)??0))
}
for(const [id] of [...counts].sort((a,b)=>b[1]-a[1]).slice(0,96))selected.add(id)
function nearWall(id:number,i:number) {
  if(id!==9805360893)return false
  const {nx,ny,delta,zero}=interstitium
  const x=(zero[0]+delta[0]*(i%nx))*.001-8.104167
  const y=(zero[1]+delta[1]*(Math.floor(i/nx)%ny))*.001-13.5625
  const z=(zero[2]+delta[2]*Math.floor(i/(nx*ny)))*.001-1.041667
  return x*x+y*y+z*z<22.09
}
const parts=[
  surface('foot',interstitium,nearWall,41000,173,4),
  surface('somata',tissue,(id,i)=>somas.has(id)&&labels.voxels[i]===103,41000,590),
  surface('astrocytes',tissue,(id,i)=>glia.has(id)&&labels.voxels[i]===102,86000,180),
  surface('dendrites',tissue,(id,i)=>branches.has(id)&&labels.voxels[i]===101,46000,155),
  surface('axons',tissue,(id,i)=>selected.has(id)&&labels.voxels[i]===100,28000,38),
  surface('myelin',tissue,(_,i)=>labels.voxels[i]===1100,21800,136),
  surface('afferent',branch,id=>id===axon,8500,95),
  surface('bouton',close,id=>id===axon,30000,820,6),
  surface('postsynaptic',close,id=>id===neuron,51000,6800,6),
]
const asset={version:'2.0',generator:'Human.exe',copyright:'Lichtman Lab at Harvard and Connectomics at Google, H01, Shapson-Coe et al., Science (2024), doi:10.1126/science.adk4858, CC BY 4.0 https://creativecommons.org/licenses/by/4.0/'}
const meta={
  source:release+'c2/',anchor,unit:'µm',voxelNm:tissue.delta,detailNm:close.delta,
  changes:'Selected neighbouring structures and incoming contact, recentered, cropped, surfaced, smoothed and simplified.',
  neuron,axon,site,routes,passageVoxelNm:interstitium.delta,contacts:contacts.filter(c=>Math.hypot(...c.post)<24),
}
const {info,raw}=meshParts(asset,parts,meta)
saveMesh('neuropil',info,raw)
