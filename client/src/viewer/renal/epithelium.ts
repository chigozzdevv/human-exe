import {
  BufferAttribute,BufferGeometry,InstancedBufferAttribute,Vector3,type CatmullRomCurve3,
} from 'three'
import {envelope} from '../micro/cell.ts'
import {ease} from '../atlas/journey.ts'
import {lumen,basal} from './capsule.ts'

export const rows=33
export const columns=10
export const cells=rows*columns

export const cutaway={
  common:'varying float cut;',
  attributes:'attribute vec4 radial;',
  vertex:`
    float facing=(normalMatrix*radial.xyz).z;
    cut=radial.w*smoothstep(.24,.49,facing);
    if(cut>.995){ gl_Position=vec4(2.,2.,2.,1.); return; }
  `,
}

export function section(count:number) {
  const directions=new InstancedBufferAttribute(new Float32Array(4*count),4)
  return {
    bind(geometry:BufferGeometry){geometry.setAttribute('radial',directions)},
    add(i:number,radial:Vector3,weight:number){directions.setXYZW(i,radial.x,radial.y,radial.z,weight)},
  }
}

export function polar(curve:CatmullRomCurve3){
  const center=new Vector3(),direction=new Vector3(),axis=new Vector3(),side=new Vector3(),radial=new Vector3()
  let current=-1
  function row(i:number) {
    const u=Math.max(0,Math.min(1,i/rows))
    if(u===current)return
    current=u
    curve.getPointAt(u,center)
    curve.getTangentAt(u,direction)
    axis.set(-direction.y,direction.x,0).normalize()
    side.crossVectors(direction,axis)
  }
  function turn(i:number,j:number){
    const a=j*Math.PI*2/columns
    const theta=a+.032*Math.cos(i*.91)+.024*Math.sin(2*a-i*.52)+.018*Math.cos(3*a+i*.68)
    return radial.copy(axis).multiplyScalar(Math.cos(theta)).addScaledVector(side,Math.sin(theta))
  }
  function place(i:number,j:number,r:number,out:Vector3){
    row(i)
    return out.copy(center).addScaledVector(turn(i,j),r)
  }
  return {direction,radial,place,row,turn}
}

export function exposure(i:number){
  return ease(i,6,10)*(1-ease(i,27,32))
}

export function epithelium(path:CatmullRomCurve3){
  const {row,turn}=polar(path)
  const {place}=polar(path)
  const origin=new Vector3()
  const {points,index}=envelope()
  const count=points.length*cells
  const coordinates=new BufferAttribute(new Float32Array(count*3),3)
  const normals=new BufferAttribute(new Float32Array(count*4),4)
  const faces:number[]=[]
  const middle=(lumen+basal)*.5,half=(basal-lumen)*.49
  for(let i=0;i<rows;i++){
    row(i+.5)
    for(let j=0;j<columns;j++){
      const offset=(i*columns+j)*points.length
      for(const id of index)faces.push(offset+id)
    }
    // Adjacent cells sample the same curved ring on the inside and outside of a bend.
    for(const [k,v]of points.entries()){
      const t=i+.5+v.x*.5
      const r=middle+half*v.y
      for(let j=0;j<columns;j++){
        const id=(i*columns+j)*points.length+k
        const q=j+.5+v.z*.5
        place(t,q,r,origin)
        coordinates.setXYZ(id,origin.x,origin.y,origin.z)
        const dir=turn(i+.5,j+.5)
        normals.setXYZW(id,dir.x,dir.y,dir.z,exposure(i))
      }
    }
  }
  const geometry=new BufferGeometry()
  geometry.setIndex(faces)
  geometry.setAttribute('position',coordinates)
  geometry.setAttribute('radial',normals)
  geometry.computeVertexNormals()
  return geometry
}
