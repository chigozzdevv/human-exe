import { SphereGeometry,type Vector3,type WebGLRenderer,type WebGLRenderTarget } from 'three'
import type { Frame } from '#player'
import { ease } from '../atlas/journey.ts'
import { erythrocyte } from '../flow/erythrocyte.ts'
import { fraction,scatter } from '../flow/particles.ts'
import type { VascularModel } from '../flow/routes.ts'
import { liverUnit } from '../liver/lobule.ts'
import { plates } from '../liver/plates.ts'
import type { Medium } from '../molecular/sampling.ts'
import type { TissueFrame } from './window.ts'
import { airSac,lining } from './mucosa.ts'
import { epithelialSheet } from './sheet.ts'
import { renalSampleWindow } from './contour.ts'
import { point,slide,type Slide } from './slide.ts'

type LocalMedium=Exclude<Medium,'leukocyte'|'muscle'|'cortical'>
type Field={
  origin:Vector3,target:Vector3,span:number,pitch?:number,yaw?:number,
  animate?:(renderer:WebGLRenderer,clock:number,weight:number)=>void,dispose?:()=>void
}

function renal(s:Slide,lumen:boolean,wall?:TissueFrame):Field{
  const field=renalSampleWindow(lumen,wall)
  const {blood}=epithelialSheet(s,field.segment,wall)
  return {...field,animate:(_,time)=>blood(time)}
}

function parenchyma(s:Slide,net:VascularModel):Field{
  const unit=liverUnit(net)
  const {focus,opening}=plates(s,unit)
  const cells=s.group(unit.rows.length*14,s.membrane(0xc52137,.08,1,1.5),erythrocyte(19))
  const p=point()
  function animate(_:WebGLRenderer,time:number,weight:number){
    cells.reset()
    opening.value=ease(weight,.23,.81)
    for(const [i,row]of unit.rows.entries())for(let j=0;j<14;j++){
      const t=fraction(j/14+time/row.transit+scatter(i+17))
      const r=row.sample(t,p)
      const scale=Math.min(1,r/4)
      cells.add(p.x,p.y,p.z,scale,.93*scale,scale,3*t,i*1.8,j*.39)
    }
  }
  return {origin:point(),target:focus,span:138,pitch:.092,animate}
}

function adipocytes(s:Slide):Field{
  const shell=s.group(98,s.membrane(0xeaa879,.312,.69,.048),new SphereGeometry(1,32,20))
  const oil=s.group(98,s.membrane(0xe29944,.38,1,.053))
  const nuclei=s.group(98,s.membrane(0x773267,.17))
  for(let k=0;k<2;k++)for(let i=-3;i<=3;i++)for(let j=-3;j<=3;j++){
    const x=66*i+33*(j%2),y=59*j+33,z=-53*k
    const r=31+1.4*scatter(shell.mesh.count+65)
    shell.add(x,y,z,r,r,r)
    oil.add(x,y+.75,z-.51,r-1.88,r-1.78,r-2.16)
    nuclei.add(x+1,y-.75*r,z+.57*r,6.45,1.84,2.8,-.75)
  }
  return {origin:point(),target:point(-9,0,0),span:159,pitch:.063}
}

function surrounding(s:Slide,medium:LocalMedium,net:VascularModel,wall?:TissueFrame):Field{
  switch(medium){
    case 'tubule':case 'interstitium':return renal(s,medium==='tubule',wall)
    case 'csf':case 'mouth':case 'bronchus':return lining(s,medium)
    case 'alveolus':return airSac(s)
    case 'adipose':return adipocytes(s)
    case 'hepatic':return parenchyma(s,net)
  }
}

export function compartmentView(medium:LocalMedium,net:VascularModel,wall?:TissueFrame){
  const s=slide(0x2c1822,true,.864)
  const field=surrounding(s,medium,net,wall)
  const center=point()
  function draw(renderer:WebGLRenderer,out:WebGLRenderTarget|null,frame:Frame,time:number,weight:number,span:number){
    const {origin,target,yaw=0,pitch=0}=field
    const amount=ease(weight,0,medium==='alveolus'?.77:.254)
    center.copy(origin).lerp(target,amount)
    const aspect=renderer.domElement.clientWidth/renderer.domElement.clientHeight
    const width=span/Math.min(1,aspect**.36)
    const view=field.span*(width/field.span)**weight
    field.animate?.(renderer,time,weight)
    s.render(renderer,out,frame,center,view,yaw,pitch*(1-amount))
  }
  return {medium,net,wall,draw,dispose(){field.dispose?.();s.dispose()}}
}
