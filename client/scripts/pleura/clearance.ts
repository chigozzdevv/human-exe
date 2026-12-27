import { Vector3 } from 'three'
import type { registerChest } from '../alignment/airways.ts'
import { lumen } from './lumen.ts'

export function clearance(body:string,source:Awaited<ReturnType<typeof registerChest>>){
  if(body!=='female'&&body!=='male')throw Error('Unknown airway reference')
  const {wall}=lumen(body,source)
  const cache=new Map<string,number>()
  const p=new Vector3(),nearest=new Vector3(),normal=new Vector3()
  return source.airways.map(({markers})=>markers.map((b,i)=>{
    const a=markers[Math.max(0,i-1)]
    const key=a.toArray().concat(b.toArray()).join('/')
    if(cache.has(key))return cache.get(key)!
    const length=a.distanceTo(b)*1000,steps=Math.max(1,Math.ceil(length/.18))
    let gap=Infinity
    for(let k=0;k<=steps;k++){
      p.lerpVectors(a,b,k/steps).multiplyScalar(1000)
      gap=Math.min(gap,wall.nearest(p,nearest,normal,gap))
    }
    // Subtract the maximum gap to a sample to bound the entire segment, including bends.
    const width=Math.floor(1000*(gap-.5*length/steps))
    if(width<100)throw Error('Narrow airway at '+key)
    cache.set(key,width)
    return width
  }))
}
