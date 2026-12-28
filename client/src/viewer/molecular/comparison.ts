import { Box3,Group,type Vector3 } from 'three'
import { compound,correspondence,type Scene } from '../../simulation/molecular/library.ts'
import { ease } from '../atlas/journey.ts'
import { point,type Slide } from '../micro/slide.ts'
import { atoms,coordinates,orientation } from './atoms.ts'
import { register } from './align.ts'
import { hydrate } from './hydration.ts'

export function specimens(s:Slide,script:Pick<Scene,'compounds'|'orient'|'mode'>,z:number) {
  const row=new Group()
  s.scene.add(row)
  const keys=script.compounds??[]
  const paired=script.mode==='conversion'
  const layouts:Vector3[][]=[]
  const samples=keys.map((key,i)=>{
    const model=compound(key)
    const positions=coordinates(model)
    if(paired&&i)register(layouts[i-1],positions,correspondence(keys[i-1],key))
    else {
      const center=positions.reduce((v,p)=>v.add(p),point()).divideScalar(positions.length)
      for(const p of positions)p.sub(center)
      const rotation=orientation(positions,script.orient?.[i])
      for(const p of positions)p.applyQuaternion(rotation)
    }
    layouts.push(positions)
    const center=new Box3().setFromPoints(positions).getCenter(point())
    const radius=model.hydration?model.hydration.distance+1.53:Math.max(1.48,...positions.map(p=>p.distanceTo(center)+.52))
    const span=radius*2.29
    const {root,material}=atoms(s,model,positions,paired||!i?0xeeb25f:0x9e8fde,0,positions.length,paired?{
      common:'uniform vec2 reveal;',
      fragment:`
        float sampleId=fract(52.982*fract(dot(floor(gl_FragCoord.xy),vec2(.06711,.00584))));
        if(sampleId<reveal.x||sampleId>=reveal.y)discard;
      `,
    }:{})
    const reveal={value:[0,1]}
    if(paired)material.uniforms.reveal=reveal
    const liquid=model.hydration?hydrate(s,model,root):undefined
    row.add(root)
    return {root,reveal,span,liquid,center}
  })
  const stride=paired?0:samples.reduce((r,p)=>Math.max(r,p.span*1.18),0)
  const front=z+Math.max(0,...samples.map(p=>p.span*.45))
  for(const [i,p] of samples.entries())p.root.position.set((i-(samples.length-1)*.5)*stride,0,front)
  return (phase:number,center:Vector3,span:number,clock:number,aspect:number)=>{
    const depth=ease(phase,.407,.538)*(1-ease(phase,.818,.947))
    row.visible=!!samples.length&&depth>0
    if(!row.visible)return span
    const cursor=Math.max(0,Math.min(samples.length-1,(phase-.491)/.354*samples.length-.5))
    const index=Math.floor(cursor)
    const t=paired?ease(cursor-index,.31,.69):ease(cursor-index,.097,.903)
    const a=samples[index],b=samples[index+1]??a
    const roll=.145*Math.sin(phase*6.9-.9)
    for(const [i,item] of samples.entries()){
      if(paired){
        item.root.visible=i===index||i===index+1&&t>0
        item.reveal.value=i===index?[t,1]:[0,t]
      }
      item.root.rotation.set(-.13+.104*Math.sin(phase*14),-.09+.21*Math.sin(phase*6),aspect<.75?roll+.29:roll)
      item.liquid?.(clock)
    }
    const focus=(item:typeof a)=>item.center.clone().applyQuaternion(item.root.quaternion).add(item.root.position)
    const target=focus(a).lerp(focus(b),t)
    const goal=(1-t)*a.span+t*b.span+4*t*(1-t)*stride*.74
    const extra=4*depth*(1-depth)*center.distanceTo(target)*.61
    center.lerp(target,depth)
    return span*(1-depth)+goal*depth+extra
  }
}
