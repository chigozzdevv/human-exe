import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { Triangle, Vector3 } from 'three'
import type { Body } from '#player'
import { meshData,rings } from '../../src/viewer/flow/collar.ts'
import type { registerChest } from '../alignment/airways.ts'
import { surface } from '../alignment/surface.ts'

type Source=Awaited<ReturnType<typeof registerChest>>
export type Shell={positions:Float32Array,indices:Uint32Array}
export const location=(body:Body)=>'../studio/assets/alignment/airways/'+body+'.bin.gz'

export function reference(chest:Source){
  const {airways,common}=chest
  const values=[.243,airways[0].markers[common-1].y*1000]
  for(const key of ['trachea','bronchi']){
    const mesh=meshData(chest.surfaces.find(s=>s.key===key)!.geometry)
    const {points,index}=mesh
    for(const loop of rings(mesh)){
      const center=loop.reduce((s,k)=>s.add(points[k]),new Vector3()).divideScalar(loop.length)
      const id=points.push(center)-1
      for(let j=0;j<loop.length;j++)index.push(id,loop[(j+1)%loop.length],loop[j])
    }
    values.push(index.length/3)
    for(const k of index){
      const p=points[k]
      values.push(p.x*1000,p.y*1000,p.z*1000)
    }
  }
  // The atlas wall and a narrower core around each measured route constrain the reconstructed air space.
  const tracks=new Map<string|number,number[]>()
  const mm=(p:Vector3)=>p.toArray().map(v=>v*1000)
  for(const [j,{markers,radius}]of airways.entries()){
    const width=(i:number)=>Math.max(.58,radius[i]*655)
    for(let i=1;i<markers.length;i++){
      const segment=[...mm(markers[i-1]),...mm(markers[i])]
      tracks.set(segment.join('/'),[...segment,width(i-1),width(i)])
    }
    const end=mm(markers.at(-1)!)
    const r=radius.at(-1)!*1090+.15
    tracks.set(j,[...end,...end,r,r])
  }
  values.push(tracks.size)
  for(const segment of tracks.values())values.push(...segment)
  const raw=Buffer.from(Float32Array.from(values).buffer)
  const digest=createHash('sha256').update('airway-v1').update(raw).digest()
  return {raw,digest}
}

export function unpack(data:Buffer):Shell{
  if(data.length<8)throw Error('Truncated airway mesh')
  const vertices=data.readUInt32LE(),length=data.readUInt32LE(4)
  if(!vertices||!length||length%3||data.length!==8+vertices*12+length*4)throw Error('Invalid airway mesh')
  const positions=new Float32Array(data.buffer,data.byteOffset+8,3*vertices)
  const indices=new Uint32Array(data.buffer,data.byteOffset+8+12*vertices,length)
  if(!positions.every(Number.isFinite)||indices.some(i=>i>=vertices))throw Error('Invalid airway coordinates')
  return {positions,indices}
}

export function pack({positions,indices}:Shell){
  return Buffer.concat([Buffer.from(Uint32Array.of(positions.length/3,indices.length).buffer),
    Buffer.from(positions.buffer,positions.byteOffset,positions.byteLength),
    Buffer.from(indices.buffer,indices.byteOffset,indices.byteLength)])
}

export function facets({positions,indices}:Shell,scale=1){
  const points=Array.from({length:positions.length/3},(_,i)=>new Vector3().fromArray(positions,i*3).multiplyScalar(scale))
  const faces:Triangle[]=[]
  for(let i=0;i<indices.length;i+=3)
    faces.push(new Triangle(points[indices[i]],points[indices[i+1]],points[indices[i+2]]))
  return faces
}

export function lining(shell:Shell){
  const faces=facets(shell)
  return {faces,wall:surface(faces.slice())}
}

export function lumen(body:Body,chest:Source){
  const bytes=gunzipSync(readFileSync(location(body)))
  if(!reference(chest).digest.equals(bytes.subarray(0,32)))throw Error('Stale airway mesh for '+body)
  const shell=unpack(bytes.subarray(32))
  return {shell,...lining(shell)}
}
