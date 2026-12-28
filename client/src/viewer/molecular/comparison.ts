import { Box3,Group,type Vector3 } from 'three'
import { compound,correspondence,type Scene } from '../../simulation/molecular/library.ts'
import { difference,firstMolecule,fragments,presentation,sequenceSpan,splitPhase } from '../../simulation/molecular/changes.ts'
import { ease } from '../atlas/journey.ts'
import { point,type Slide } from '../micro/slide.ts'
import { atoms,coordinates,orientation } from './atoms.ts'
import { faceChanges,register } from './align.ts'
import { hydrate } from './hydration.ts'

export function specimens(s:Slide,script:Pick<Scene,'compounds'|'orient'|'mode'>,z:number) {
  const row=new Group()
  s.scene.add(row)
  const keys=script.compounds??[]
  const paired=script.mode==='conversion'&&keys.length>1
  const split=script.mode==='cleavage'?fragments(keys):undefined
  const changes=paired?keys.slice(1).map((name,i)=>difference(keys[i],name)):[]
  const layouts:Vector3[][]=[]
  const models=keys.map(compound)
  for(const [i,model]of models.entries()){
    const key=keys[i]
    const positions=coordinates(model)
    if(split&&i)register(layouts[0],positions,split.links[i-1])
    else if(paired&&i)register(layouts[i-1],positions,correspondence(keys[i-1],key))
    else {
      const center=positions.reduce((v,p)=>v.add(p),point()).divideScalar(positions.length)
      for(const p of positions)p.sub(center)
      const centers=split?.links.map(group=>group.reduce((v,[j])=>v.add(positions[j]),point()).divideScalar(group.length))
      const rotation=centers?orientation([...centers,...positions],[0,1]):orientation(positions,script.orient?.[i])
      for(const p of positions)p.applyQuaternion(rotation)
    }
    layouts.push(positions)
  }
  if(paired)faceChanges(models,layouts,changes)
  const samples=models.map((model,i)=>{
    const positions=layouts[i]
    const center=new Box3().setFromPoints(positions).getCenter(point())
    const radius=model.hydration?model.hydration.distance+1.53:Math.max(1.48,...positions.map(p=>p.distanceTo(center)+.52))
    const span=radius*2.29
    const into=split?.marked[i]??changes[i-1]?.second,out=changes[i]?.first
    const {root,material}=atoms(s,model,positions,paired||split||!i?0xeeb25f:0x9e8fde,0,positions.length,paired||split?{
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
    }:{},undefined,paired||split?{into,out}:undefined)
    const reveal={value:[0,1]},emphasis={value:[0,0]}
    if(paired||split)Object.assign(material.uniforms,{reveal,emphasis})
    const liquid=model.hydration?hydrate(s,model,root):undefined
    row.add(root)
    return {root,reveal,span,liquid,center,emphasis}
  })
  const stride=paired||split?0:samples.reduce((r,p)=>Math.max(r,p.span*1.18),0)
  const front=z+Math.max(0,...samples.map(p=>p.span*.45))
  for(const [i,p] of samples.entries())p.root.position.set((i-(samples.length-1)*.5)*stride,0,front)
  return (phase:number,center:Vector3,span:number,clock:number,aspect:number)=>{
    const depth=ease(phase,.407,.538)*(1-ease(phase,.818,.947))
    row.visible=!!samples.length&&depth>0
    if(!row.visible)return span
    const roll=.145*Math.sin(phase*6.9-.9)
    const portrait=aspect<=1.18
    for(const item of samples){
      const tilt=paired||split?.31:1
      const spin=split&&portrait?roll-Math.PI/2:aspect<.75?roll+.29:roll
      item.root.rotation.set(tilt*(-.13+.104*Math.sin(phase*14)),tilt*(-.09+.21*Math.sin(phase*6)),spin)
      item.liquid?.(clock)
    }
    const offset=(item:typeof samples[number])=>item.center.clone().applyQuaternion(item.root.quaternion)
    const aim=(target:Vector3,goal:number)=>{
      const extra=4*depth*(1-depth)*center.distanceTo(target)*.61
      center.lerp(target,depth)
      return span*(1-depth)+goal*depth+extra
    }
    if(split){
      const [parent,a,b]=samples
      const x=splitPhase(phase)
      const release=ease(x,.85,1.13)
      const separate=ease(x,.98,1.48)
      const focus=ease(x,1.75,2.39)
      const move=ease(x,2.63,3.38)
      const hold=focus*(1-4*move*(1-move))
      const gap=(a.span+b.span)*.526
      const axis=portrait?point(0,-1):point(1)
      const start=point(0,0,front).sub(offset(parent))
      parent.root.position.copy(start)
      for(const [i,item]of samples.entries()){
        const visibility=release*(1-hold*ease(i===1?move:1-move,.38,.88))
        item.root.visible=i?visibility>0:release<1
        item.reveal.value=i?[0,visibility]:[release,1]
        item.emphasis.value=[ease(x,.45,.79)*(1-focus),0]
        if(i)item.root.position.set(0,0,front).addScaledVector(axis,(i-1.5)*gap).sub(offset(item)).lerp(start,1-separate)
      }
      const wide=Math.max(a.span,b.span)
      const both=Math.max(wide,portrait?(gap+wide)*Math.min(1,aspect):(gap+wide)/aspect)
      const width=parent.span*(1-separate)+both*separate
      const single=(1-move)*a.span+move*b.span
      return aim(point(0,0,front).addScaledVector(axis,gap*(move-.5)*focus),single*hold+width*(1-hold))
    }
    if(paired){
      const {index,shift,enter,leave,emphasis}=presentation(phase,samples.length)
      const a=samples[index],b=samples[index+1]
      const gap=(a.span+b.span)*.54
      const axis=portrait?point(0,-1):point(1)
      for(const [i,item] of samples.entries()){
        const visibility=i===index?leave:i===index+1?enter:0
        item.root.visible=visibility>0
        if(!item.root.visible)continue
        item.reveal.value=[0,Math.min(1,visibility*2)]
        item.emphasis.value=i===index?[0,emphasis]:[emphasis,0]
        item.root.position.set(0,0,front).sub(offset(item)).addScaledVector(axis,gap*(i-index-shift))
      }
      const single=a.span+(b.span-a.span)*shift
      const wide=Math.max(a.span,b.span)
      const both=Math.max(wide,portrait?(gap+wide)*Math.min(1,aspect):(gap+wide)/aspect)
      return aim(point(0,0,front),single+(both-single)*emphasis)
    }
    const cursor=Math.max(0,Math.min(samples.length-1,(phase-firstMolecule)/sequenceSpan*samples.length-.5))
    const index=Math.floor(cursor)
    const t=ease(cursor-index,.097,.903)
    const a=samples[index],b=samples[index+1]??a
    const focus=(item:typeof a)=>offset(item).add(item.root.position)
    return aim(focus(a).lerp(focus(b),t),(1-t)*a.span+t*b.span+4*t*(1-t)*stride*.74)
  }
}
