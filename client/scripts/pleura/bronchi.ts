import { Vector3 } from 'three'
import type { Body } from '#player'
import acini from '../../../data/parameters/lung.json' with {type:'json'}
import guides from '../../../data/parameters/acini.json' with {type:'json'}
import { bronchioles,type Branch } from '../../src/viewer/chest/branches.ts'
import { inletRing,inletSides,inletTime } from '../../src/viewer/chest/bifurcation.ts'
import type { Airway } from '../../src/viewer/chest/fit.ts'
import { rings,type Surface } from '../../src/viewer/flow/collar.ts'
import { indexed } from '../alignment/solid.ts'
import type { Shell } from './lumen.ts'
import type { Fit } from './archive.ts'

export function stems(body:Body,airways:Airway[],meshes:Fit['meshes']){
  return (['right','left'] as const).flatMap(side=>{
    const data=meshes['lung_'+side[0]].branches
    const branches=bronchioles(airways,data,side,acini[body][side].route,guides.bronchioles.radiusRatio)
    return branches.filter(b=>b.parent<0)
  })
}

function collars(roots:Branch[]){
  const points:Vector3[]=[],index:number[]=[],tips=new Map<string,Vector3>()
  const n=inletSides
  const mm=(v:number)=>Math.fround(Math.fround(v)*1000)
  for(const branch of roots){
    const start=points.length
    const rows=Math.max(5,Math.ceil(branch.a.distanceTo(branch.b)*inletTime*2130))
    for(let i=0;i<=rows;i++){
      const row=inletRing(branch,i===rows?inletTime:inletTime*i/rows)
      const first=points.length
      for(let j=0;j<n;j++){
        const p=row.points[j],a=first+j,b=first+(j+1)%n
        if(i>0)index.push(a-n,b-n,a,a,b-n,b)
        points.push(p)
        if(i===rows)tips.set(p.toArray().map(mm).join('/'),p)
      }
    }
    const end=points.length-n
    for(let j=1;j<n-1;j++)index.push(start,start+j+1,start+j,end,end+j,end+j+1)
  }
  const positions=Float32Array.from(points.flatMap(p=>p.toArray().map(mm)))
  return {tips,shape:indexed(positions,Uint32Array.from(index))}
}

export function bronchi(shell:Shell,roots:Branch[]):Surface{
  const {shape,tips}=collars(roots)
  const primary=indexed(shell.positions,shell.indices)
  const whole=primary.add(shape)
  try{
    if(whole.status()!=='NoError'||whole.genus()!==0)throw Error('Unexpected loop in conducting airways')
    const {vertProperties,triVerts}=whole.getMesh()
    const cap=new Set<number>()
    const points=Array.from({length:vertProperties.length/3},(_,i)=>{
      const p=new Vector3().fromArray(vertProperties,3*i)
      const end=tips.get(p.toArray().join('/'))
      if(!end)return p.multiplyScalar(.001)
      cap.add(i)
      return end
    })
    if(cap.size!==roots.length*inletSides)throw Error('Obstructed bronchiole')
    const index:number[]=[]
    for(let i=0;i<triVerts.length;i+=3){
      const a=triVerts[i],b=triVerts[i+1],c=triVerts[i+2]
      if(!cap.has(a)||!cap.has(b)||!cap.has(c))index.push(a,b,c)
    }
    const rim=rings({points,index})
    if(rim.length!==roots.length||rim.some(r=>r.length!==inletSides||r.some(k=>!cap.has(k))))
      throw Error('Broken bronchiole opening')
    return {points,index}
  }finally{
    whole.delete()
    primary.delete()
    shape.delete()
  }
}
