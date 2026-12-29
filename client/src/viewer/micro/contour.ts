import { Vector3 } from 'three'
import { point } from './slide.ts'
import type { Segment } from './sheet.ts'
import type { TissueFrame } from './window.ts'

export function contour(kind:Segment,frame?:TissueFrame){
  const gland=kind==='gastric'
  const cavity=gland?9.5:12.78
  const height=gland?13.36:11.952
  const width=gland?12.8:9.89
  const n=gland?5:6
  const sector=Math.PI/n
  const half=gland?8:10
  const site=frame?.lining
  function bend(p:Vector3){
    if(!site)return p
    const u=Math.min(32,Math.max(0,p.x/8+16)),i=Math.min(31,Math.floor(u))
    p.y+=site[i].y+(site[i+1].y-site[i].y)*(u-i)
    p.z+=site[i].z+(site[i+1].z-site[i].z)*(u-i)
    return p
  }
  const lining=(x:number,r:number,a:number)=>bend(point(x,-r*Math.cos(a),r*Math.sin(a)))
  function wall(i:number,j:number,k:number){
    const x=i*width+width*(.125*Math.sin(2.84*j+i*1.45)+.052*Math.sin(1.93*i-j*2.1)+.036*k)
    const angle=-sector*(j+.105*Math.sin(1.62*i+j*1.4)+.029*Math.cos(2*j+1.23*i))
    const texture=.37*Math.sin(.568*x-1.4*j)+.41*Math.cos(2.34*i+2.82*j)
    const surface=gland?1.44*Math.exp(-Math.pow(Math.cos(3.14159*i)*1.65,2)-Math.pow(Math.sin(2.98*j)*1.5,2)):0
    const r=cavity+height*(.5+.5*k)+texture+surface*(1-k)*.5
    return {p:lining(x,r,angle),x,r,angle}
  }
  function surface(i:number,j:number,v:Vector3){
    const {p}=wall(i+.5*v.x,j+.5*v.z,v.y)
    if((j===0||j===n)&&p.z>0)p.z*=.64
    return p
  }
  return {n,half,cavity,height,width,wall,lining,bend,surface}
}

export function renalSampleWindow(lumen:boolean,wall?:TissueFrame){
  const segment=lumen?'diuresis':'proximal'
  const {cavity,height}=contour(segment)
  const capillary=wall?.blood[Math.floor(wall.blood.length/2)]??point(0,-cavity-height-9.4,0)
  const target=lumen?point(0,-.68*cavity,1):point(0,-cavity-height,0).lerp(capillary,.21)
  return {segment,origin:point(0,lumen?-7:-14,0),target,span:61,pitch:.125} as const
}
