import { writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { BufferAttribute,BufferGeometry,Mesh,Vector3 } from 'three'
import { prepare } from '../../src/viewer/atlas/assets.ts'
import { referenceAtlas } from '../alignment/pack.ts'
import { solid } from '../alignment/solid.ts'
import { outerShell,surface,triangles,vertices } from '../alignment/surface.ts'
import { archive,signature,type Wall } from './archive.ts'
import { envelope } from './envelope.ts'

const files=new Map<string,Buffer>()
for(const body of ['female','male'] as const){
  const load=(id:string)=>prepare(referenceAtlas(id,false),id)
  const high=await load('anatomy-'+body),low=await load('overview-'+body)
  const wall=envelope(body,high.parts,low.parts)
  const mesh=new Mesh(new BufferGeometry().setAttribute('position',new BufferAttribute(Float32Array.from(wall.position,v=>v*1e-7),3))
    .setIndex(new BufferAttribute(Uint16Array.from(wall.index),1)))
  const shape=solid(mesh)
  const pieces=shape.decompose()
  const faces=triangles(mesh),boundary=surface(faces)
  if(shape.status()!=='NoError'||shape.volume()<=0||pieces.length!==1||faces.some(boundary.intersects))throw Error('Invalid abdominal wall')
  for(const {parts,vessels}of [high,low]){
    const skin=surface(outerShell(triangles(parts.get('skin')!)))
    const p=faces.find(({a})=>a.y>1000&&a.y<1010&&Math.abs(a.x)<5)!.a
    const start=new Vector3(0,p.y,0)
    const distance=skin.distance(start,p.clone().sub(start).normalize())
    // The low-detail male skin joins its two linings, so a parity test would classify the torso as outside.
    if(!Number.isFinite(distance)||distance<=p.distanceTo(start)||faces.some(skin.intersects))throw Error('Abdominal wall leaves skin')
    const checks=['sternum','ribs_l','ribs_r','pelvis','sacrum','diaphragm','liver','spleen','kidney_l','kidney_r','bladder','breast_l','breast_r']
    for(const name of checks){
      const m=parts.get(name)
      if(m&&triangles(m).some(boundary.intersects))throw Error(body+' muscle collision with '+name)
    }
    if(triangles(vessels!.fluid).some(boundary.intersects))throw Error('Muscle crosses blood channel')
  }
  const data:Wall={source:signature(body),meshes:{abdominal_muscles:wall}}
  for(const name of ['iliopsoas_l','iliopsoas_r']){
    const m=high.parts.get(name)!
    if(triangles(m).some(boundary.intersects))throw Error('Muscle crosses '+name)
    const position=vertices(m).flatMap(p=>p.toArray().map(x=>Math.round(x*1e4)))
    data.meshes[name]={position,index:Array.from(m.geometry.index!.array)}
  }
  files.set(archive(body),gzipSync(JSON.stringify(data),{level:9}))
  console.log(body,faces.length,'faces,',Math.round(shape.volume()/1000),'mL')
  for(const p of pieces)p.delete()
  shape.delete()
  mesh.geometry.dispose()
  for(const material of [ mesh.material ].flat())material.dispose()
  high.dispose()
  low.dispose()
}
for(const [name,content]of files)writeFileSync(name,content)
