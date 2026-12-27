import { Matrix4,Triangle,Vector3 } from 'three'
import shape from '../../../../data/parameters/gland.json' with {type:'json'}
import type { Digestive } from '../gut/trace.ts'
import { expansion } from '../gut/storage.ts'
import type { TissueFrame } from '../micro/window.ts'
import type { Bed } from './vessels.ts'

export const micron=1e-6
const scale=new Vector3(micron,micron,micron)

export function corpus(tract:Digestive){
  const {axis,groups,positions}=tract
  const face=Array.from(groups[1].slice(3*shape.innerFace,3*shape.innerFace+3))
  const ids=face.map(i=>tract.shape!.ids.indexOf(i))
  if(ids.length!==3||ids.some(i=>i<0)||face.some(i=>axis.getW(i)<25||axis.getW(i)>28))
    throw Error('Missing gastric corpus surface')
  const world=new Matrix4(),local=new Matrix4(),center=new Vector3()
  const outward=new Vector3(),x=new Vector3(),y=new Vector3(),z=new Vector3()
  const triangle=new Triangle(),vertices=[triangle.a,triangle.b,triangle.c]
  const q=new Vector3(),r=new Vector3()
  const {steps,delta}=tract.shape!
  const stride=3*tract.shape!.ids.length
  function update(ml:number){
    const t=expansion(ml)*(steps-1),k=Math.min(steps-2,Math.floor(t))
    for(let j=0;j<3;j++){
      const p=vertices[j].fromBufferAttribute(positions,face[j])
      const at=stride*k+3*ids[j]
      if(k)q.fromArray(delta,at-stride)
      else q.setScalar(0)
      p.addScaledVector(q.lerp(r.fromArray(delta,at),t-k),.00001)
    }
    triangle.getMidpoint(center)
    triangle.getNormal(outward)
    y.copy(outward).negate()
    x.crossVectors(y,z.set(0,0,1)).normalize()
    z.crossVectors(x,y)
    world.makeBasis(x,y,z).scale(scale).setPosition(center)
    local.copy(world).invert()
  }
  update(0)
  return {world,local,center,update,face,outward}
}
export type Corpus=ReturnType<typeof corpus>

export function channel(y:number,out=new Vector3()) {
  const d=y+shape.depthUm
  return out.set(2.52*(1-Math.cos(d*.028)),y,2.2*(1-Math.cos(d*.022)))
}

export function lining(body:Corpus,bed:Bed){
  const world=new Matrix4(),local=new Matrix4(),center=new Vector3()
  const base=new Matrix4().makeRotationZ(Math.PI*.5).setPosition(channel(-shape.depthUm))
  const inverse=base.clone().invert()
  const lining=Array.from({length:33},(_,i)=>channel(-shape.depthUm+(i-16)*8).applyMatrix4(inverse))
  const blood=Array.from({length:65},(_,i)=>bed.near(-shape.depthUm+(i-32)*4).applyMatrix4(inverse))
  const site:TissueFrame={world,local,center,lining,blood,direction:1,distance:shape.depthUm/shape.baseUm}
  function update(ml:number){
    body.update(ml)
    world.multiplyMatrices(body.world,base)
    local.copy(world).invert()
    center.setFromMatrixPosition(world)
  }
  update(0)
  return {site,update}
}
