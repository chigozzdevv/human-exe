import { Box3,Group,type Vector3 } from 'three'
import { compound,correspondence,type Scene } from '../../simulation/molecular/library.ts'
import { difference } from '../../simulation/molecular/changes.ts'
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
  const changes=paired?keys.slice(1).map((name,i)=>difference(keys[i],name)):[]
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
    const into=changes[i-1]?.second,out=changes[i]?.first
    const focus=(set?:Set<number>)=>set?[...set].reduce((p,k)=>p.add(positions[k]),point()).divideScalar(set.size):center
    const {root,material}=atoms(s,model,positions,paired||!i?0xeeb25f:0x9e8fde,0,positions.length,paired?{
      common:'uniform vec2 reveal,emphasis;varying float touched;',
      attributes:'attribute vec2 delta;',
      vertex:'touched=dot(delta,emphasis);',
      color:`
        color*=1.-.52*(emphasis.x+emphasis.y)*(1.-touched);
        float halo=smoothstep(.0,.37,1.-abs(n.z));
        color+=vec3(.036,.84,.66)*touched*(.056+halo*.31);
        color=mix(color,vec3(.22,1.,.79),touched*smoothstep(.27,.81,1.-abs(n.z)));
      `,
      fragment:`
        float sampleId=fract(52.982*fract(dot(floor(gl_FragCoord.xy),vec2(.06711,.00584))));
        if(sampleId<reveal.x||sampleId>=reveal.y)discard;
      `,
    }:{},undefined,paired?{into,out}:undefined)
    const reveal={value:[0,1]},emphasis={value:[0,0]}
    if(paired)Object.assign(material.uniforms,{reveal,emphasis})
    const liquid=model.hydration?hydrate(s,model,root):undefined
    row.add(root)
    return {root,reveal,span,liquid,center,emphasis,arrival:focus(into),departure:focus(out)}
  })
  const stride=paired?0:samples.reduce((r,p)=>Math.max(r,p.span*1.18),0)
  const front=z+Math.max(0,...samples.map(p=>p.span*.45))
  for(const [i,p] of samples.entries())p.root.position.set((i-(samples.length-1)*.5)*stride,0,front)
  return (phase:number,center:Vector3,span:number,clock:number,aspect:number,pair?:number)=>{
    const depth=ease(phase,.407,.538)*(1-ease(phase,.818,.947))
    row.visible=!!samples.length&&depth>0
    if(!row.visible)return span
    const cursor=Math.max(0,Math.min(samples.length-1,(phase-.491)/.354*samples.length-.5))
    const index=pair??Math.floor(cursor)
    const t=paired?ease(cursor-index,.29,.71):ease(cursor-index,.097,.903)
    const a=samples[index],b=samples[index+1]??a
    const roll=.145*Math.sin(phase*6.9-.9)
    const highlight=pair!=null?1:paired?ease(cursor-index,.02,.34)*(1-ease(cursor-index,.66,.98)):0
    for(const [i,item] of samples.entries()){
      if(paired){
        item.root.visible=i===index||i===index+1&&(t>0||pair!=null)
        item.reveal.value=pair!=null?[0,1]:i===index?[t,1]:[0,t]
        item.emphasis.value=i===index?[0,highlight]:[highlight,0]
        item.root.position.set(0,0,front)
      }
      item.root.rotation.set(-.13+.104*Math.sin(phase*14),-.09+.21*Math.sin(phase*6),aspect<.75?roll+.29:roll)
      item.liquid?.(clock)
    }
    const transformed=(item:typeof a,position:Vector3)=>position.clone().applyQuaternion(item.root.quaternion)
    if(pair!=null){
      const gap=(a.span+b.span)*.54
      const axis=aspect>1.18?point(1):point(0,-1)
      for(const item of [a,b]){
        item.root.position.sub(transformed(item,item.center)).addScaledVector(axis,item===a?-gap*.5:gap*.5)
      }
      center.set(0,0,front)
      const widest=Math.max(a.span,b.span)
      const portrait=aspect<=1.18
      return Math.max(widest,portrait?(gap+widest)*Math.min(1,aspect):(gap+widest)/aspect)
    }
    const focus=(item:typeof a,site:Vector3)=>transformed(item,item.center.clone().lerp(site,highlight*.65)).add(item.root.position)
    const target=focus(a,a.departure).lerp(focus(b,b.arrival),t)
    const goal=((1-t)*a.span+t*b.span+4*t*(1-t)*stride*.74)*(1-.257*highlight)
    const extra=4*depth*(1-depth)*center.distanceTo(target)*.61
    center.lerp(target,depth)
    return span*(1-depth)+goal*depth+extra
  }
}
