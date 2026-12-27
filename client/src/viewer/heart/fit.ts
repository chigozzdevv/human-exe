import { Matrix3, Matrix4, Vector3 } from 'three'
import { attachment, cardiacOrigin, chestPoint, displacement as breathing } from './motion.ts'
import type { Vitals } from '../../simulation/vitals.ts'
import type { VascularModel } from '../flow/routes.ts'
import type { Chamber, Heart, Rim } from './surface.ts'

import { distribute,inlets,port,valves,vesselRim } from './ports.ts'

export { inlets,valves }

export type Fit = ReturnType<typeof fitHeart>
export type Join = Fit['joins'][number]

export function fitHeart(heart:Heart, network:VascularModel) {
  const female=network.body==='female'
  const origin=cardiacOrigin(network)
  const factor=female ? new Vector3(.83,.68,.85) : new Vector3(.86,.83,1.01)
  const base=new Matrix4().makeTranslation(origin.x,origin.y,origin.z)
    .multiply(new Matrix4().makeRotationY(-.075))
    .multiply(new Matrix4().makeRotationX(-Math.PI/2))
    .scale(factor)
    .multiply(new Matrix4().makeTranslation(-.062,-.053,-.046))
  const transforms=new Map<Chamber,Matrix4>()
  const centers=new Map<Chamber,Vector3>()
  for (const [i,center] of heart.centers) {
    transforms.set(i,base.clone())
    centers.set(i,center.clone().applyMatrix4(base))
  }
  function opening(rim:Rim) {
    const points=rim.points.map(p=>p.clone())
    const center=new Vector3()
    const normal=new Vector3()
    const matrix=transforms.get(rim.index)!, normals=new Matrix3()
    function update() {
      for(let i=0;i<points.length;i++) points[i].copy(rim.points[i]).applyMatrix4(matrix)
      center.copy(rim.center).applyMatrix4(matrix)
      normal.copy(rim.normal).applyNormalMatrix(normals.getNormalMatrix(matrix))
    }
    update()
    return {points,center,normal,update}
  }
  function junction(rim:Rim,branch:number,next?:Rim,outlet?:Vector3[]) {
    const a=opening(rim),b=next&&opening(next)
    const source=port(network,branch)
    const cuff=b?undefined:vesselRim(source,origin,outlet)
    const end=cuff?.center??b!.center
    const tangent=cuff?.tangent??a.normal
    const center=new Vector3(),axis=a.normal
    function update(breath:number) {
      a.update()
      b?.update()
      cuff?.move(breath)
      center.copy(a.center)
      if(b)center.lerp(b.center,.5)
    }
    update(0)
    return {index:rim.index,tag:rim.region,branch,join:source.t,a,b,center,axis,end,tangent,
      radius:source.radius,cuff,station:source.index,update}
  }
  const joins=valves.map(v=>junction(heart.get(v.index,v.tag),v.branch,
    v.into==null?undefined:heart.get(v.into,v.tag)))
  const split=new Map<number,Vector3[]>()
  for(const branch of new Set(inlets.map(v=>v.branch))){
    const pair=inlets.filter(v=>v.branch===branch)
    if(pair.length<2)continue
    const where=pair.map(v=>opening(heart.get(v.index,v.tag)).center)
    const arcs=distribute(port(network,branch),where[0],where[1])
    for(const [i,v] of pair.entries())split.set(v.tag,arcs[i])
  }
  const returns=inlets.map(v=>junction(heart.get(v.index,v.tag),v.branch,undefined,split.get(v.tag)))
  const displacement=new Vector3()
  const maximum={0:72,1:136,4:80,5:137}
  const local=new Matrix4()
  let breath=0
  function follow(p:Vector3) {
    return chestPoint(p,origin,breath,p)
  }
  function pose({heart:pulse,lung}:Vitals) {
    breath=lung.breath
    breathing(lung.breath,displacement)
    for(const [i,center] of heart.centers) {
      const ratio=pulse.volume[i]/maximum[i]
      const radial=ratio**.41, height=ratio**.18
      local.makeScale(radial,radial,height)
      local.setPosition(center.x*(1-radial),center.y*(1-radial),center.z*(1-height))
      const matrix=transforms.get(i)!.multiplyMatrices(base,local)
      matrix.elements[13]+=displacement.y
      matrix.elements[14]+=displacement.z
      centers.get(i)!.copy(center).applyMatrix4(matrix)
    }
    for(const j of joins) j.update(lung.breath)
    for(const j of returns) j.update(lung.breath)
  }
  return {origin,base,transforms,centers,joins,returns,pose,follow}
}

export { attachment }
