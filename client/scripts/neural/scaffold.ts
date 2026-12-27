import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { Vector3 } from 'three'

const digest='248b2da5638bbd684894d6ba8a175b1ee6454fc3dfc7b921bc5af2721e5b5b19'

export function scaffold(file:string){
  const bytes=readFileSync(file)
  if(createHash('sha256').update(bytes).digest('hex')!==digest)throw Error('Expected SPARC dataset 307 v8 nervesWithVagus.exf')
  const data=bytes.toString().replaceAll('\r','')
  const points=new Map<number,Vector3>(),pairs=new Map<string,number>()
  for(const [,id,x,y,z]of data.matchAll(/^Node: (\d+)\s+(\S+)\s+(\S+)\s+(\S+)/gm))points.set(+id,new Vector3(+x,+z,-y))
  if(!points.get(1488)!.equals(points.get(229)!))throw Error('Unexpected right S2 split')
  for(const [,id,a,b]of data.matchAll(/^Element: (\d+)\s+Nodes:\s+(\d+)\s+(\d+)/gm)) {
    const src=+a===1488?229:+a
    pairs.set(src+'-'+b,+id)
  }
  function trace(ids:number[]){
    const elements=ids.slice(1).map((b,i)=>{
      const id=pairs.get(ids[i]+'-'+b)
      if(id===undefined)throw Error('Missing source edge '+ids[i]+'–'+b)
      return id
    })
    const pointsInOrder=ids.map(id=>points.get(id)!)
    const cumulative=[0]
    for(let i=1;i<pointsInOrder.length;i++)cumulative.push(cumulative[i-1]+pointsInOrder[i-1].distanceTo(pointsInOrder[i]))
    const first=pointsInOrder[0],last=pointsInOrder.at(-1)!
    const length=cumulative.at(-1)!
    const residual=pointsInOrder.map((p,i)=>{
      const t=length?cumulative[i]/length:i/(pointsInOrder.length-1)
      const delta=p.clone().sub(first.clone().lerp(last,t))
      return {t,delta}
    })
    return {elements,residual,length}
  }
  return {digest,trace}
}
export type Scaffold=ReturnType<typeof scaffold>
