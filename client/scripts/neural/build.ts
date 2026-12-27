import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { Mesh } from 'three'
import { triangles } from '../alignment/surface.ts'
import { referenceAtlas } from '../alignment/pack.ts'
import { prepare } from '../../src/viewer/atlas/assets.ts'
import { registerChest,sourceChest } from '../alignment/airways.ts'
import { fitTract } from '../../src/viewer/gut/fit.ts'
import { lumen } from '../pleura/lumen.ts'
import { seedTract } from '../tract.ts'
import { muscleSite } from '../../src/viewer/muscle/connection.ts'
import { canal, type Level } from './canal.ts'
import { arms } from './arms.ts'
import { legs } from './legs.ts'
import { network } from './network.ts'
import { scaffold } from './scaffold.ts'
import { space } from './space.ts'
import { thorax } from './thorax.ts'

const source=scaffold(process.argv[2])
const dataset={
  title:'A 3D human whole-body model with integrated organs vasculature musculoskeletal and nervous systems for mapping nerves',
  credit:'Elias Soltani, Liam Fisher, David P. Nickerson, Peter Hunter and Nat Castaneda Ruan, SPARC 307 v8 (2025)',
  doi:'https://doi.org/10.26275/bbvg-gj86',
  file:'primary/mapclient_workflow/Organs/nervesWithVagus.exf',
  digest:source.digest,
  license:'https://creativecommons.org/licenses/by/4.0/',
  transformation:'Selected bilateral spinal, phrenic, vagal, brachial, femoral, sciatic and distal limb paths. Matched coincident source points 1488 and 229 and bridged 970 to 1007 and 1040 to 1078 in the left brachial plexus. Refit curves to each atlas, remapped roots to fitted HRA cord levels, and reconstructed motor terminals with negative identifiers. Radii and terminal fields are illustrative.',
  units:'x, y, z, radius in mm. Positive x is anatomical left.',
}
const reference=seedTract()
async function fit(body:'female'|'male'){
  const load=(key:string)=>prepare(referenceAtlas(key+'-'+body),key+'-'+body)
  const high=await load('anatomy'),low=await load('overview')
  const chest=await registerChest(sourceChest(body),high)
  const airway=lumen(body,chest)
  const tract=fitTract(body,reference,high.vessels!.branches.find(b=>b.from==='gut')!.stations[0])
  const {levels}=JSON.parse(gunzipSync(readFileSync('../studio/assets/alignment/spine/'+high.id+'.json.gz')).toString()) as {levels:Record<Level,number>}
  const barriers=[...triangles(high.vessels!.fluid),...triangles(low.vessels!.fluid)]
  for(const {key,geometry} of chest.surfaces)if(['trachea','bronchi','cartilage'].includes(key)){
    const tube=new Mesh(geometry)
    for(const face of triangles(tube))barriers.push(face)
    for(const m of [tube.material].flat())m.dispose()
  }
  const corridor=space(body,[high.parts,low.parts],tract,barriers)
  const net=network(canal(body),levels,source,corridor)
  thorax(net,high,chest.airways,tract,airway.wall)
  for(const side of ['l','r'] as const)arms(net,muscleSite(body,high.bounds,'forearm',side))
  for(const side of ['l','r'] as const)legs(net,muscleSite(body,high.bounds,'thigh',side))
  const elements=new Set<number>()
  for(const track of net.tracks) {
    for(const id of track.source){
      if(elements.has(id))throw Error('Duplicated SPARC segment '+id)
      elements.add(id)
    }
    let length=0
    for(let i=4;i<track.path.length;i+=4)length+=Math.hypot(...track.path.slice(i,i+3).map((x,j)=>x-track.path[i+j-4]))
    const distance=net.nodes.get(track.from)!.distanceTo(net.nodes.get(track.to)!)
    const limit=track.kind==='axillary'?1.96:1.68
    if(length>limit*distance&&length>10)throw Error('Excessive nerve detour '+track.from+' to '+track.to)
  }
  console.log(body,net.tracks.length,'fitted paths from',elements.size,'SPARC segments')
  chest.release()
  for(const s of chest.surfaces)s.geometry.dispose()
  for(const s of tract.surfaces)s.geometry.dispose()
  high.dispose()
  low.dispose()
  return net.tracks
}

const output={dataset,female:await fit('female'),male:await fit('male')}
writeFileSync('../data/parameters/nerves.json',JSON.stringify(output)+'\n')
