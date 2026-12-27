import { Matrix4,Ray,Triangle,Vector3 } from 'three'
import { envelope } from './cell.ts'
import { contour } from './contour.ts'
import type { Segment } from './sheet.ts'
import type { TissueFrame } from './window.ts'

export const angstrom=1e-10

export function membrane(site:TissueFrame|undefined,kind:Segment) {
  const ray=new Ray(new Vector3(),new Vector3(0,-1,0))
  const {surface,bend}=contour(kind,site)
  const {points,index}=envelope()
  const panels=Array.from({length:7},(_,i)=>points.map(p=>surface(i-3,0,p)))
  const triangle=new Triangle(),p=new Vector3()
  return (x=.068,d=.472)=>{
    bend(ray.origin.set(x,0,d))
    const normal=new Vector3(),center=new Vector3()
    let y=-Infinity
    for(const row of panels)for(let k=0;k<index.length;k+=3){
      triangle.set(row[index[k]],row[index[k+1]],row[index[k+2]])
      if(!ray.intersectTriangle(triangle.a,triangle.b,triangle.c,false,p)||p.y<=y)continue
      y=p.y
      center.copy(p)
      triangle.getNormal(normal)
    }
    if(!Number.isFinite(y))throw Error('Missing apical membrane')
    if(normal.y<0)normal.negate()
    return {center,normal}
  }
}

export const brushHeight=1.23
export function contact(site:TissueFrame,kind:Segment){
  const {center,normal}=membrane(site,kind)()
  if(kind==='glucose')center.addScaledVector(normal,brushHeight)
  const x=new Vector3().crossVectors(normal,new Vector3(0,0,1)).normalize()
  const z=new Vector3().crossVectors(x,normal)
  const basis=new Matrix4().makeBasis(x,normal,z).scale(new Vector3().setScalar(.0001)).setPosition(center)
  return {center,normal,basis}
}
