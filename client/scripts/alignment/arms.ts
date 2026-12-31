import { createHash } from 'node:crypto'
import { readFileSync,writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { MathUtils,Vector3 } from 'three'
import { bodyPart } from './part.ts'
import type { MeshData } from '../abdomen/envelope.ts'

const directory=process.argv[2]
if(!directory)throw Error('Supply the BodyParts3D 4.0 is_a OBJ directory')
const sources=[3262,3277,3286,3368,3349,3391].map(id=>readFileSync(join(directory,'FJ'+id+'.obj')))
if(createHash('sha256').update(Buffer.concat(sources)).digest('hex')!=='c7d2013d864ee96ae79cdc349b5f787b4e6d32f5e94563c401362620f904ab82')
  throw Error('Unknown upper limb reference')

// Map transverse sections between the shoulder, elbow and wrist in the resting pose, in millimetres.
function fit(p:Vector3,side:number,part:number) {
  const upper=part===0
  const dy=1118-p.y
  const t=upper?-dy/276:dy/227
  const twist=upper?0:MathUtils.smoothstep(t,0,1)
  const x=side*p.x+(side<0?1.26:0)-(upper?210-46*t:210+41*t)
  const z=p.z-(upper?-34+10*t:-34+48*t)
  const cos=Math.cos(1.39*twist),sin=Math.sin(1.39*twist)
  const scale=upper?.67:.68-.17*twist
  const lateral=upper?181-11*t:181+34*t
  const depth=upper?-31+4*t:-31+10*t-(part===2?4:0)*(1-twist)
  return p.set(side*(lateral+scale*(cos*x-sin*z)),1074-(upper?.79*dy:.96*dy+1.5),depth+scale*(sin*x+cos*z))
}

const meshes:Record<string,MeshData>={}
for(const [i,bytes] of sources.entries()){
  const side=i<3?1:-1,part=i%3
  const key=(part===0?'humerus_':'forearm_')+(side===1?'l':'r')
  const {points,faces}=bodyPart(bytes)
  const {position,index}=meshes[key]??={position:[],index:[]}
  const first=position.length/3
  for(const p of points)for(const v of fit(p,side,part).toArray())position.push(Math.round(v*1e4))
  for(const k of faces)index.push(first+k)
}
writeFileSync('../studio/assets/alignment/arms.json.gz',gzipSync(JSON.stringify(meshes),{level:9}))
