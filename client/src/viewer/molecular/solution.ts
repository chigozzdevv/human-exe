import { BackSide,Box3,CylinderGeometry,InstancedMesh,Matrix4,Quaternion,SphereGeometry,type Vector3,type WebGLRenderTarget,type WebGLRenderer } from 'three'
import type { Frame } from '#player'
import type { Compound } from '../../simulation/molecular/library.ts'
import { scatter } from '../flow/particles.ts'
import { point,slide,type Slide } from '../micro/slide.ts'
import { ease } from '../atlas/journey.ts'
import { orbitBetween } from './scale.ts'
import { atoms,coordinates,orientation } from './atoms.ts'
import { releaseCamera,type Projection } from './isolation.ts'
import { shell } from './hydration.ts'
import { solvent } from './solvent.ts'

const capacity=96
const centers=[point()]
const axes:Vector3[]=[]

function distribute(){
  if(axes.length)return
  for(let i=0;i<capacity;i++){
    axes.push(point().setFromSphericalCoords(1,Math.acos(2*scatter(i+167)-1),i*2.4))
    if(!i)continue
    let best=0,target=point()
    for(let j=0;j<360;j++){
      const n=i*360+j
      const p=point().setFromSphericalCoords(35*Math.cbrt(scatter(n+3221)),Math.acos(2*scatter(n+91)-1),n*2.4)
      if(p.x*p.x+p.y*p.y<62&&p.z>0)continue
      const gap=centers.reduce((d,q)=>Math.min(d,p.distanceToSquared(q)),Infinity)
      const score=Math.min(gap,252)*(.83+.17*scatter(n))
      if(score>best){best=score;target=p}
    }
    centers.push(target)
  }
}

const packing=4.13
const normal=point(0,0,1)
const faceAt=(time:number)=>new Quaternion().setFromAxisAngle(normal,-.24+.061*Math.sin(time*.5))
const singleSpan=11.1
const cloudSpan=85

export function specimenFocus(volume:Frame,solute:Frame,progress:number){
  if(!volume.volume?.count||volume.volume.model!==solute.solute?.model)return
  const t=ease(progress)
  const pose=orbitBetween(volume.pose,solute.pose,t)
  const span=cloudSpan*(singleSpan/cloudSpan)**t
  return {span,pose,focus:ease(progress,.25,.967)}
}

type Focus=ReturnType<typeof specimenFocus>

export function specimenLayout(count:number,time:number,place:(index:number,p:Vector3,q:Quaternion)=>void,focus=0) {
  distribute()
  if(!Number.isInteger(count)||count<0||count>capacity)throw RangeError('Invalid sample count')
  const rotation=new Quaternion(),p=point()
  const face=focus&&faceAt(time)
  for(let i=0;i<count;i++){
    const t=time*(.39+.34*scatter(i+201))+5.3*i
    p.copy(centers[i])
    if(i)p.addScaledVector(axes[i],.64*Math.sin(t*1.8))
    rotation.setFromAxisAngle(axes[i],t*.61+.12*Math.sin(1.56*t))
    if(!i&&face)rotation.slerp(face,focus)
    place(i,p,rotation)
  }
}

function solute(model:Compound){
  const positions=coordinates(model)
  if(!model.hydration)return {shape:model,positions}
  const {structure,waters,at}=shell(model)
  const atoms=model.atoms.slice(),bonds=model.bonds.slice()
  const water=coordinates(structure)
  for(let i=0;i<waters.length;i++){
    const {center,turn}=at(i,0)
    const base=positions.length
    positions.push(...water.map(p=>p.clone().sub(water[0]).applyQuaternion(turn).add(center)))
    atoms.push(...structure.atoms)
    for(const [a,b,n]of structure.bonds)bonds.push([a+base,b+base,n])
  }
  return {shape:{...model,atoms,bonds},positions}
}

export function specimenBasis(model:Compound){
  const {shape,positions}=solute(model)
  const heavy=positions.filter((_,i)=>shape.atoms[i][0]!=='H')
  const projection=orientation(heavy.length>1?heavy:positions)
  for(const p of positions)p.applyQuaternion(projection)
  const mid=new Box3().setFromPoints(positions).getCenter(point())
  const radius=Math.max(...positions.map(p=>p.sub(mid).length()))+(positions.length===1?1.38:.65)
  const size=point(1,1,1).multiplyScalar(packing/radius)
  function rawFromSpecimen(time:number){
    return new Matrix4().makeRotationFromQuaternion(projection).setPosition(mid.clone().negate())
      .premultiply(new Matrix4().compose(point(),faceAt(time),size)).invert()
  }
  return {shape,positions,size,rawFromSpecimen}
}

function suspension(s:Slide,model:Compound,copies:number){
  const {shape,positions,size,rawFromSpecimen}=specimenBasis(model)
  const {root,material}=atoms(s,shape,positions,0xf2b671,0,positions.length,{
    color:'color*=.83+.17*smoothstep(-14.,6.,P.z);',
  })
  const pairs=model.deposit?.coordination??model.coordination
  if(pairs?.length){
    const marks=s.group(pairs.length*7,material)
    for(const [i,j]of pairs)for(let k=1;k<=7;k++){
      const p=positions[i].clone().lerp(positions[j],k/8)
      marks.add(p.x,p.y,p.z,.09,.09,.09,0,0,0,0x64c9de)
    }
    root.add(marks.mesh)
  }
  root.visible=false
  const detail=copies===1?24:positions.length>80?10:16
  const batches=root.children.filter(child=>!(child instanceof InstancedMesh)||child.count>0).map(child=>{
    if(!(child instanceof InstancedMesh)||!child.instanceColor)throw Error('Missing solute geometry')
    const geometry=child.geometry instanceof SphereGeometry?new SphereGeometry(1,detail,detail-3):new CylinderGeometry(1,1,1,copies===1?14:7)
    const mesh=s.group(copies*child.count,material,geometry).mesh
    const colors=child.instanceColor.array.subarray(0,child.count*3)
    for(let i=0;i<copies;i++)mesh.instanceColor!.array.set(colors,i*colors.length)
    mesh.instanceColor!.needsUpdate=true
    const transforms=Array.from({length:child.count},(_,i)=>{
      const matrix=new Matrix4()
      child.getMatrixAt(i,matrix)
      return matrix
    })
    return {mesh,transforms}
  })
  const layout=new Matrix4(),atom=new Matrix4()
  function update(count:number,time:number,focus:number){
    for(const {mesh,transforms} of batches){
      mesh.count=count*transforms.length
      mesh.instanceMatrix.needsUpdate=true
    }
    specimenLayout(count,time,(i,p,q)=>{
      layout.compose(p,q,size)
      for(const {mesh,transforms}of batches)for(const [j,m] of transforms.entries()){
        mesh.setMatrixAt(i*transforms.length+j,atom.multiplyMatrices(layout,m))
      }
    },focus)
  }
  return {update,rawFromSpecimen}
}

type Extraction={source:Projection,progress:number}

function solution(model:Compound,individual:boolean){
  const s=slide(0x071926,true,.93)
  const cloud=suspension(s,model,individual?1:capacity)
  const water=individual?undefined:solvent(s)
  const center=point()
  const surface=s.membrane(0x406377,.02,1,1,{
    common:'uniform float film;',
    color:`
      vec3 flow=normalize(P);
      vec3 q=flow*2.+vec3(.02*film,.04*film,0.);
      float lift=.52+.48*dot(flow,normalize(vec3(-.38,.71,-.32)));
      float wave=fleck(1.1*q+.5*fleck(q*3.7));
      float band=abs(.61*wave+.39*fleck(2.3*q+wave)-.46);
      vec3 low=vec3(.002,.006,.015),high=vec3(.026,.083,.133);
      color=mix(low,high,.27+.67*lift)*(.58+wave+.32*exp(-band*18.));
      color+=vec3(.078,.025,.018)*smoothstep(.34,1.,-flow.y+wave*.45);
    `,
  })
  surface.uniforms.near={value:1800}
  surface.side=BackSide
  surface.uniforms.film={value:0}
  const medium=s.put(new SphereGeometry(1,40,28),surface)
  function draw(renderer:WebGLRenderer,frame:Frame,out:WebGLRenderTarget|null,step?:Focus,extract?:Extraction){
    const time=frame.film
    const single=frame.solute
    const count=single?1:frame.volume?.count??0
    cloud.update(count,time,step?.focus??Number(!!single))
    water?.(time,!!frame.volume?.aqueous)
    surface.uniforms.film.value=time
    const aspect=renderer.domElement.clientWidth/renderer.domElement.clientHeight
    const span=(step?.span??(single?singleSpan:cloudSpan))/Math.min(1,aspect**.36)
    medium.scale.setScalar(Math.max(107,span*3.5/Math.min(1,aspect**.64)))
    const turn=extract?ease(extract.progress,.344,1):1
    s.render(renderer,out,step?{...frame,pose:step.pose}:frame,center,span,.138*Math.sin(time*.54),.1*Math.sin(time*.23),0,
      extract&&turn<1?(eye,distance)=>releaseCamera(extract.source,cloud.rawFromSpecimen(time),eye,distance,turn):undefined)
  }
  return {model,individual,draw,dispose:s.dispose}
}

export function sampleLens(){
  const views:ReturnType<typeof solution>[]=[]
  function release(){
    for(const view of views)view.dispose()
    views.length=0
  }
  function show(renderer:WebGLRenderer,frame:Frame,out:WebGLRenderTarget|null=null,step?:Focus,extract?:Extraction){
    const sample=frame.solute??frame.volume
    if(!sample)return
    const index=views.findIndex(view=>view.model===sample.model&&view.individual===!!frame.solute)
    const view=index<0?solution(sample.model,!!frame.solute):views.splice(index,1)[0]
    views.push(view)
    if(views.length>2)views.shift()!.dispose()
    view.draw(renderer,frame,out,step,extract)
  }
  return {show,release}
}
