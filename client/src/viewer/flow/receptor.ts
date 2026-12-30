import { Quaternion,Vector3,type WebGLRenderer,type WebGLRenderTarget } from 'three'
import type { Frame } from '#player'
import { sectionExit } from '../../player/transit.ts'
import structures from '../../../../data/parameters/receptor.json' with {type:'json'}
import { bindingSite,receptorPose } from '../../simulation/sites.ts'
import { ease } from '../atlas/journey.ts'
import { slide,point } from '../micro/slide.ts'
import { leaflet } from '../micro/lipid.ts'
import { membraneApproach,sectionSpan,pocketSpan } from '../molecular/scale.ts'
import { complex } from '../micro/site.ts'

type Complex = typeof structures.caffeine

export function ringJunction(model:Complex,other:Complex){
  const key=(ref:Complex,[a,b]:number[])=>[ref.atoms[a].name,ref.atoms[b].name].sort().join(':')
  const bonds=new Set(other.bonds.map(pair=>key(other,pair)))
  const common=model.bonds.filter(pair=>bonds.has(key(model,pair)))
  const degree=model.atoms.map(()=>0)
  for(const [a,b] of common){
    degree[a]++
    degree[b]++
  }
  const edge=common.find(([a,b])=>degree[a]>2&&degree[b]>2)
  if(!edge)throw Error('Missing shared ring junction')
  return edge
}

export function demethylation() {
  const source=structures.caffeine
  // In 5MZP, C12 is the methyl carbon attached to N3.
  const index=source.atoms.findIndex(a=>a.name==='C12')
  const atoms=source.atoms.filter((_,i)=>i!==index)
  const bonds=source.bonds.filter(pair=>!pair.includes(index)).map(pair=>pair.map(i=>i>index?i-1:i))
  if (!source.bonds.some(pair=>pair.includes(index)&&pair.some(i=>source.atoms[i].name==='N3')) || bonds.length!==14)
    throw Error('Unexpected caffeine connectivity')
  return {atoms,bonds,ligand:'paraxanthine'}
}

function ringNormal(){
  const [a,b,c]=['N1','C2','C6'].map(name=>new Vector3(...structures.caffeine.atoms.find(q=>q.name===name)!.xyz))
  const n=b.sub(a).cross(c.sub(a)).normalize()
  if(n.z<0) n.negate()
  return n
}

export function freeMolecule(after:boolean) {
  const pose=bindingSite(structures.caffeine.id)!
  const {atoms}=after?demethylation():structures.caffeine
  const index=pose.names.slice(0,pose.count).map(id=>atoms.findIndex(a=>a.name===id.split('.').at(-1)))
  const bonds=pose.bonds.flatMap(([a,b,n])=>index[a]>=0&&index[b]>=0?[[index[a],index[b],n]]:[])
  const points=atoms.map(a=>[a.name[0],...a.xyz])
  const align=new Quaternion().setFromUnitVectors(ringNormal(),point(0,0,1))
  const reference=atoms.map(a=>point(...a.xyz).applyQuaternion(align))
  const methyl=atoms.findIndex(a=>a.name==='C12')
  return {methyl,geometry:{atoms:points,count:atoms.length,trace:[],polar:[],shell:false,metal:[],bonds},reference}
}

export function receptor(renderer:WebGLRenderer) {
  const s=slide(0x07131e,true)
  const align=new Quaternion().setFromUnitVectors(ringNormal(),point(0,0,1))
  function show(ref:Complex,other:Complex,color:number){
    const model=complex(s,bindingSite(ref.id)!,color,ref.atoms.map(a=>point(...a.xyz).applyQuaternion(align)))
    const [a,b]=ringJunction(ref,other)
    return {...model,focus:point().lerpVectors(model.points[a],model.points[b],.5)}
  }
  const adenosine=show(structures.adenosine,structures.caffeine,0x21dcb1)
  const caffeine=show(structures.caffeine,structures.adenosine,0xffaa20)
  const bilayer=leaflet(s,structures.caffeine.backbone,align)
  const center=point(),normal=point()
  function draw(frame:Frame,reduced:boolean,bound:boolean,out:WebGLRenderTarget|null,advance?:number) {
    const {progress:p,pose}=frame
    const {clientWidth:w,clientHeight:h}=renderer.domElement
    const ratio=w/h
    const still=reduced||frame.inspecting
    const approach=advance!=null?1-ease(advance,.115,.723):still?0:1-membraneApproach(p)
    const close=(advance!=null?ease(advance,.606,.971):still?1:ease(p,.249,.367)*(1-ease(p,.635,.759)))*ease(pose.zoom,.4,.94)
    const align=ease(approach,.12,1-membraneApproach(sectionExit))
    const turn=still?0:(.51*(p-.48)-.34*(1-close))*(1-align)+bilayer.yaw*align
    const pitch=still?0:(.094*Math.cos(5.68*p)-.18*(1-close))*(1-align)+(bilayer.pitch+.061)*align
    normal.setFromSphericalCoords(1,Math.PI/2-pitch-pose.pitch,turn+pose.yaw)
    adenosine.group.visible=bound
    caffeine.group.visible=!bound
    const item=bound?adenosine:caffeine
    item.expose.value=.368+.632*close
    item.eye.copy(normal)
    const span=pocketSpan*(16.3/pocketSpan)**close*(sectionSpan/pocketSpan)**approach
    bilayer.update(close,reduced?0:frame.film,span)
    const wide=Math.min(1,ratio**.64)/Math.min(1,ratio**(.84-.22*align))
    center.copy(bilayer.center).lerp(item.focus,close)
    s.render(renderer,out,frame,center,span*wide,turn,pitch,bilayer.roll*align)
  }
  return {draw,structure:(frame:Frame)=>receptorPose(frame)==='adenosine'?structures.adenosine.id:structures.caffeine.id,scene:s.scene,camera:s.camera,dispose(){s.dispose();adenosine.dispose();caffeine.dispose()}}
}
