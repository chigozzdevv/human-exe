import { createHash } from 'node:crypto'
import { Vector3,type Mesh } from 'three'
import { positions } from '../vascular/source.ts'
import { components,patches,pairs } from './regions.ts'
import { identify,type sources } from './source.ts'
import { warp } from './restore.ts'
import { weld } from './refine.ts'

type Model=ReturnType<typeof sources>
type Atlas=Map<string,Mesh>
const sourceIds=new Set([
  2642,2649,2723,2737,3078,3430,3432,3433,3444,3499,1936,1971,1967,1977,2046,
  3558,3559,3561,3575,3596,3631,3632,3635,3636,3452,3121,3544,2122,3529,3428,2562,3594,1928,2025,
].map(n=>'FJ'+n))

const additions=Object.entries({
  coronary_arteries:[2655,2656,2724,2727,2728,2729,2731],
  arteries_abdomen:[3075,3076,3077,3091,3092,3093,3106,3114,3115,3095,3081,3399],
  veins_abdomen:[2415,2416,2404,2405,3073,3074,3083,3086,3111,3112,3113,3124,3125,3126,3127,3128],
  arteries_head:[1664,'1664M',1665,'1665M',1666,'1666M',1668,'1668M',1669,'1669M',1670,'1670M',1673,'1673M',1674,'1674M',1675,'1675M',1698],
  arteries_thorax:[1979],
}).flatMap(([key,ids])=>ids.map(n=>({id:'FJ'+n,key})))

export const inputs=new Set([...sourceIds,...additions.map(v=>v.id)])
const digest='2b7f1836c2c32163de8aa7b6b9a7e9007c844433858d17c417c76052159b3fc6'

const regions=['coronary_arteries','arteries_abdomen','veins_abdomen']
const anchors=regions.concat('arteries_head','aorta','veins_thorax','arteries_thorax','arteries_pelvis','veins_pelvis','vena_cava_inferior')

function mapping(reference:Atlas,fitted:Atlas,base:Atlas) {
  const cell=5
  const landmarks=new Map<string,{ref:Vector3,shift:Vector3,d:number,w:number}>()
  for(const key of anchors){
    const mesh=reference.get(key)!
    const q=positions(fitted.get(key)!),p=positions(mesh)
    const correspond=reference===base?p.map((_,i)=>i):pairs(mesh,base.get(key)!)
    for(const [i,j]of correspond.entries()){
      if(j<0)continue
      const ref=p[j]
      const box=ref.toArray().map(n=>Math.floor(n/cell)).join()
      if(!landmarks.has(box))landmarks.set(box,{ref,shift:q[i].clone().sub(ref),d:0,w:0})
    }
  }
  const bend=warp([...landmarks.values()])
  const grid=new Map<number,Vector3>()
  const step=6
  return (p:Vector3)=>{
    const x=p.x/step,y=p.y/step,z=p.z/step
    const shift=new Vector3()
    for(let i=0;i<8;i++){
      const a=Math.floor(x)+(i&1),b=Math.floor(y)+((i>>1)&1),c=Math.floor(z)+(i>>2)
      const index=(a*1000+b)*1000+c
      let delta=grid.get(index)
      if(!delta){
        const q=new Vector3(a,b,c).multiplyScalar(step)
        delta=bend(q).sub(q)
        grid.set(index,delta)
      }
      shift.addScaledVector(delta,(1-Math.abs(a-x))*(1-Math.abs(b-y))*(1-Math.abs(c-z)))
    }
    return shift.add(p)
  }
}

export function completion(model:Model,reference:Atlas,fitted:Atlas,base:Atlas){
  const hash=createHash('sha256')
  for(const id of inputs)hash.update(model.input(id))
  if(hash.digest('hex')!==digest)throw Error('Unexpected vessel reference files')
  const project=mapping(reference,fitted,base)
  const restored=new Set<string>()
  function replace(key:string,pieces:{indices:number[],id:string}[]){
    if(!regions.includes(key))return
    const original=patches(reference.get(key)!)
    if(pieces.length!==original.length)throw Error('Invalid source pieces for '+key)
    for(const [i,indices]of original.entries()){
      const q=pieces[i]
      const {id}=identify(indices,model.records.get(key)!)
      if(q.indices.length!==indices.length||q.id&&id!==q.id)throw Error('Vessel order changed in '+key)
      if(sourceIds.has(id)||id==='FJ1924')q.id=id
      // The full superior mesenteric artery already includes its separately labeled trunk.
      if(id==='FJ3644')q.id='FJ1928'
    }
  }
  function component(id:string){
    if(!inputs.has(id))return
    if(restored.has(id))return []
    restored.add(id)
    const source=model.points.get(id)!
    const sets=components(source,model.faces(id))
    const points=source.map(project)
    // The first two components of FJ3075 are already represented by FJ1924.
    if(id==='FJ3075')sets.splice(0,2)
    return sets.map(indices=>weld(points,indices)).filter(v=>v.faces.length)
  }
  function check(){
    const absent=inputs.difference(restored)
    if(absent.size)throw Error('Missing restored vessel '+[...absent].join(', '))
  }
  return {replace,component,additions,check}
}
