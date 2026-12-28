import { Matrix4,Quaternion,type Vector3 } from 'three'
import { compound,type Protein } from '../../simulation/molecular/library.ts'
import { ease } from '../atlas/journey.ts'
import { point,type Slide } from '../micro/slide.ts'
import { atoms,coordinates } from './atoms.ts'
import type { proteinSpace } from './fold.ts'

type Space=ReturnType<typeof proteinSpace>
const spacing=3.08

function rotation(y:Vector3,z:Vector3) {
  const x=point().crossVectors(y,z).normalize()
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x,y,point().crossVectors(x,y)))
}

export function solventPath(model:Protein,space:Space) {
  const channel=model.pore
  if(!channel)throw Error('Missing solvent path')
  const path=channel.points.map(p=>point(...p).applyQuaternion(space.rotate))
  const mid=(path.length-1)/2
  const length=[0]
  for(let i=1;i<path.length;i++)length.push(length[i-1]+path[i].distanceTo(path[i-1]))
  const total=length.at(-1)!
  const at=(name:string)=>space.positions[model.names.indexOf(name)]
  const side=at(channel.npa[0]).clone().lerp(at(channel.npa[1]),.5)
  const center=path[mid].clone()
  const normal=center.clone().sub(side).setY(0).normalize()
  const molecule=compound('water')
  const [o,h,k]=coordinates(molecule)
  const basis=rotation(h.clone().sub(k).normalize(),h.clone().add(k).addScaledVector(o,-2)).invert()
  const offsets=[o,h,k].map(p=>p.clone().sub(o).applyQuaternion(basis))
  const local=path.map((p,i)=>{
    const axis=path[Math.min(i+2,path.length-1)].clone().sub(path[Math.max(i-2,0)]).normalize()
    const rotationToPore=rotation(axis,normal)
    const tilt=-.65*Math.tanh((length[i]-length[mid])/2.6)
    return rotationToPore.multiply(new Quaternion().setFromAxisAngle(point(1),tilt))
  })
  function sample(s:number,p:Vector3,q:Quaternion){
    const j=Math.max(1,length.findIndex(d=>d>=s))
    const t=(s-length[j-1])/(length[j]-length[j-1])
    p.copy(path[j-1]).lerp(path[j],t)
    q.copy(local[j-1]).slerp(local[j],t)
  }
  return {sample,molecule,offsets,total,center,normal,path,spacing}
}

export function waterColumn(s:Slide,model:Protein,space:Space,flow:'inward'|'outward'){
  const {sample,molecule,offsets,total,center,normal}=solventPath(model,space)
  const count=Math.ceil(total/spacing)
  const drops=Array.from({length:count},()=>atoms(s,molecule,offsets,0,0,3,{
    color:'color+=.085*vec3(.67,.86,1.)+.27*rim*vec3(.12,.69,1.);',
  }).root)
  const target=Math.atan2(normal.x,normal.z)
  const follow=new Quaternion()
  const angle=Math.abs(target)<Math.PI*.58?target:target-Math.sign(target)*Math.PI
  function move(phase:number){
    const amount=ease(phase,.412,.528)*(1-ease(phase,.817,.937))
    const sign=flow==='inward'?-1:1
    const slide=sign*(phase-.5)*12
    sample(total*.5+sign*(phase-.67)*13,center,follow)
    for(const [i,root] of drops.entries()){
      const d=(i+slide-Math.floor(slide))*spacing
      root.visible=amount>0&&d<total
      if(!root.visible)continue
      sample(d,root.position,root.quaternion)
      root.scale.setScalar(amount*ease(Math.min(d,total-d),0,1.2))
    }
    return amount
  }
  return {center,angle,move}
}
