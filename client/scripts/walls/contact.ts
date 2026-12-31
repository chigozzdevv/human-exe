import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Vector3,type Mesh } from 'three'
import type { Body } from '#player'
import { trunks } from '../arbor/parts.ts'
import { connect,type backbone } from '../../src/viewer/flow/routes.ts'
import type { anatomy } from '../alignment/space.ts'
import type { Region } from './archive.ts'
import { boundary } from './boundary.ts'
import { brachial } from './brachial.ts'
import { circulation,resolve } from './sampling.ts'

type Columns=ReturnType<typeof backbone>
type Parts=Map<string,Mesh>

function surfaces(parts:Parts){
  const chunks:Buffer[]=[]
  for(const [name,{geometry}]of parts){
    const position=geometry.attributes.position.array
    const indices=geometry.index!.array
    let offset=0
    for(const r of geometry.userData.regions as Region[]){
      const {first,count,length,reconstructed,id}=r
      const key=Buffer.from(name+'/'+id)
      const header=Uint32Array.of(key.length,count,length,circulation(r),Number(reconstructed))
      const xyz=position.slice(first*3,(first+count)*3)
      const triangles=Uint32Array.from(indices.subarray(offset,offset+length),i=>i-first)
      chunks.push(Buffer.from(header.buffer),key,Buffer.from(xyz.buffer),Buffer.from(triangles.buffer))
      offset+=length
    }
    if(offset!==indices.length)throw Error('Unassigned vessel faces in '+name)
  }
  return Buffer.concat(chunks)
}

function primary(id:string,parts:Parts){
  const model=connect(id,parts)
  const chunks:Buffer[]=[]
  try {
    for(const {b,points,faces,side}of trunks(model)){
      const key=Buffer.from('lumen/'+b.from+'>'+b.to)
      const header=Uint32Array.of(key.length,points.length,faces.length*3,side,1)
      const vertices=new Float32Array(points.length*3)
      const indices=new Uint32Array(faces.length*3)
      const ids=new Map<Vector3,number>()
      for(const [i,p]of points.entries()){
        ids.set(p,i)
        vertices.set([p.x*.001,p.y*.001,p.z*.001],3*i)
      }
      for(const [i,{a,b,c}]of faces.entries())indices.set([ids.get(a)!,ids.get(b)!,ids.get(c)!],3*i)
      chunks.push(Buffer.from(header.buffer),key,Buffer.from(vertices.buffer),Buffer.from(indices.buffer))
    }
  } finally {
    model.dispose()
  }
  return Buffer.concat(chunks)
}

function supports(lines:Columns){
  const byName=new Map<string,number[]>()
  const p=new Vector3()
  for(const {stations,native,names}of lines){
    for(const [i,index]of native.entries()){
      if(index<0)continue
      const key=names[index],a=stations[i],b=stations[i+1]
      const list=byName.get(key)??[]
      byName.set(key,list)
      const length=a.p.distanceTo(b.p)*1000
      const n=Math.ceil(length/.11)
      if(!n)throw Error('Empty vascular segment in '+key)
      // The added radius covers the unsampled half-step along a taper.
      const pad=.5*(length+1000*Math.abs(b.radius-a.radius))/n
      for(let j=0;j<=n;j++){
        const r=1000*(a.radius+(b.radius-a.radius)*j/n)
        p.lerpVectors(a.p,b.p,j/n).multiplyScalar(1000)
        list.push(p.x,p.y,p.z,r+.01+pad)
      }
    }
  }
  const chunks:Buffer[]=[]
  for(const [name,list]of byName){
    const key=Buffer.from(name)
    chunks.push(Buffer.from(Uint32Array.of(key.length,list.length/4).buffer),key,Buffer.from(Float64Array.from(list).buffer))
  }
  return Buffer.concat(chunks)
}

export function areas({geometry}:Mesh){
  const xyz=geometry.attributes.position,ix=geometry.index!.array
  const a=new Vector3(),b=new Vector3(),c=new Vector3()
  let offset=0
  return (geometry.userData.regions as Region[]).map(({length})=>{
    let total=0
    for(const stop=offset+length;offset<stop;offset+=3){
      a.fromBufferAttribute(xyz,ix[offset])
      b.fromBufferAttribute(xyz,ix[offset+1]).sub(a)
      c.fromBufferAttribute(xyz,ix[offset+2]).sub(a)
      total+=b.cross(c).length()
    }
    return total*5e5
  })
}

function apply(parts:Parts,data:Buffer){
  const xyz=new Float32Array(data.buffer,data.byteOffset,data.length/4)
  let offset=0
  for(const {geometry}of parts.values()){
    const pos=geometry.attributes.position
    pos.array.set(xyz.subarray(offset,offset+pos.array.length))
    offset+=pos.array.length
    geometry.computeBoundingBox()
  }
  if(offset*4!==data.length||!xyz.every(Number.isFinite))throw Error('Invalid vessel fit')
}

export class Crossing extends Error {
  branches:Set<string>
  constructor(names:string[],cause:unknown){
    super('Unresolved crossing between '+names.join(' and '),{cause})
    this.branches=new Set(names)
  }
}

export function separate(id:string,parts:Parts,lines:Columns,body:Body,frame:ReturnType<typeof anatomy>){
  const dir=mkdtempSync(join(tmpdir(),'human-vessels-'))
  const path=join(dir,'vessels')
  try {
    writeFileSync(path+'.fixed',primary(id,parts))
    resolve(parts,lines,body,frame)
    const before=new Map([...parts].map(([key,m])=>[key,areas(m)]))
    writeFileSync(path+'.ovl',surfaces(parts))
    writeFileSync(path+'.pipe',supports(lines))
    const shifts=Array.from(parts.values(),m=>Buffer.from(brachial(m,lines).buffer))
    writeFileSync(path+'.shift',Buffer.concat(shifts))
    boundary(path+'.protect',parts,frame,body,lines.find(b=>b.from==='gut')!.stations[0])
    try{
      execFileSync('cargo',['run','--release','--locked','--bin','vessels','--',path+'.ovl'],{stdio:['ignore','inherit','pipe']})
    }catch(error){
      if(!existsSync(path+'.retry'))throw error
      throw new Crossing(JSON.parse(readFileSync(path+'.retry','utf8')),error)
    }
    apply(parts,readFileSync(path+'.fit'))
    return before
  } finally {
    rmSync(dir,{recursive:true,force:true})
  }
}
