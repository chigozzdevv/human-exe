import { Group,type Vector3 } from 'three'
import { compound,type Scene } from '../../simulation/molecular/library.ts'
import { ease } from '../atlas/journey.ts'
import { point,type Slide } from '../micro/slide.ts'
import { atoms,coordinates,orientation } from './atoms.ts'

export function specimens(s:Slide,script:Pick<Scene,'compounds'|'orient'>,z:number) {
  const row=new Group()
  s.scene.add(row)
  const samples=(script.compounds??[]).map((key,i)=>{
    const model=compound(key)
    const positions=coordinates(model)
    const center=positions.reduce((v,p)=>v.add(p),point()).divideScalar(positions.length)
    for(const p of positions)p.sub(center)
    const rotation=orientation(positions,script.orient?.[i])
    for(const p of positions)p.applyQuaternion(rotation)
    const diameter=Math.max(2,...positions.map(p=>p.length()*2))
    const span=(diameter+1.28)*1.16
    const {root}=atoms(s,model,positions,i?0x9e8fde:0xeeb25f)
    row.add(root)
    return {root,span}
  })
  const stride=samples.reduce((r,p)=>Math.max(r,p.span*1.26),0)
  for(const [i,p] of samples.entries())p.root.position.set((i-(samples.length-1)*.5)*stride,0,z)
  return (phase:number,center:Vector3,span:number)=>{
    const depth=ease(phase,.411,.545)*(1-ease(phase,.814,.932))
    row.visible=!!samples.length&&depth>0
    if(!row.visible)return span
    const cursor=((phase-.491)/.354)*samples.length-.5
    const index=Math.max(0,Math.min(samples.length-1,Math.floor(cursor)))
    const t=ease(cursor-index,.145,.855)
    const a=samples[index],b=samples[index+1]??a
    const target=point().lerpVectors(a.root.position,b.root.position,t)
    const focus=(1-t)*a.span+t*b.span+4*t*(1-t)*stride*.71
    const distance=center.distanceTo(target)
    const extra=4*depth*(1-depth)*distance*.72
    center.lerp(target,depth)
    for(const [i,item] of samples.entries()){
      const p=cursor-i
      item.root.rotation.set(-.14+.104*Math.sin(phase*18),-.04+.21*Math.sin(p*1.81),-.13+.15*Math.sin(phase*9))
    }
    return span*(1-depth)+focus*depth+extra
  }
}
