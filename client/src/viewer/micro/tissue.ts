import { IcosahedronGeometry,Vector3 } from 'three'
import type { Slide } from './slide.ts'

export function cellular(s:Slide,count:number,tint:number,alpha=.58,detail=6,cut?:{origin:Vector3,amount:{value:number}}){
  const volume=new IcosahedronGeometry(1,detail)
  const position=volume.attributes.position
  const p=new Vector3()
  for(let i=0;i<position.count;i++){
    p.fromBufferAttribute(position,i)
    const r=(Math.abs(p.x)**3.46+Math.abs(p.y)**3.46+Math.abs(p.z)**3.46)**(-1/3.46)
    p.multiplyScalar(r)
    position.setXYZ(i,p.x,p.y,p.z)
  }
  volume.computeVertexNormals()
  const material=s.membrane(tint,.73,alpha,1.46,{
    common:'varying vec3 localEye;'+(cut?'uniform vec3 origin;uniform float opening;':''),
    fragment:cut?'float window=opening*(1.-smoothstep(3.22,5.89,distance(P.xy,origin.xy)))*smoothstep(-1.,0.,P.z-origin.z);':'',
    vertex:`
      p.xyz+=vec3(
        .61*sin(p.y*.65+p.z*.31)+1.05*cos(p.x*.2+p.y*.31),
        1.06*sin(.224*p.x+.239*p.z)+.61*cos(.31*p.z+.46*p.y),
        .48*sin(.675*p.y+.554*p.x)+.69*cos(p.z*.47+p.x*.23));
      localEye=(modelViewMatrix*p).xyz;`,
    normal:'normalize(mix(normalize(N),normalize(cross(dFdx(localEye),dFdy(localEye)))*(gl_FrontFacing?1.:-1.),.53))',
    opacity:'min(1.,opacity*(.57+.65*rim+.61*g*g))'+(cut?'*(1.-window)':''),
  })
  if(cut){
    material.uniforms.origin={value:cut.origin}
    material.uniforms.opening=cut.amount
  }
  return s.group(count,material,volume)
}
