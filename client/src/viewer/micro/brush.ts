import { Euler,LatheGeometry,Quaternion,Vector2,Vector3 } from 'three'
import { scatter } from '../flow/particles.ts'
import { brushHeight,membrane } from './apical.ts'
import { contour } from './contour.ts'
import type { TissueFrame } from './window.ts'
import type { Slide } from './slide.ts'

function shaft(detail:boolean) {
  const profile=[new Vector2(.91,-.21),new Vector2(1,.21),new Vector2(.94,.94)]
  const n=detail?6:2
  for(let i=1;i<=n;i++){
    const t=i*Math.PI/(2*n)
    profile.push(new Vector2(.94*Math.cos(t),.94+.06*Math.sin(t)))
  }
  return new LatheGeometry(profile,detail?17:6)
}

export function brush(s:Slide,field:TissueFrame|undefined,short:boolean) {
  const kind=short?'diuresis':'glucose'
  const {wall,n,half,lining}=contour(kind,field)
  const tip=membrane(field,kind)()
  const material=s.membrane(0xffb87d,.102,1,4.18,{
    common:'varying vec3 column;',
    vertex:'column=position;',
    color:`
      float web=smoothstep(-.05,.69,column.y+.18*b);
      float coat=smoothstep(.68,1.,column.y);
      float stria=sin(14.*column.x+4.*column.z+column.y*3.+a);
      color*=.59+.32*web+.09*stria+.13*coat;
      color+=vec3(.19,.078,.016)*coat*(.29+.71*g);
      color+=vec3(.24,.196,.14)*gleam*web;
    `,
  })
  const dense=s.group(short?16:1396,material,shaft(true))
  const fieldGroup=s.group(short?2000:23800,material,shaft(false))
  const up=new Vector3(0,1,0),direction=new Vector3()
  const q=new Quaternion(),angles=new Euler()
  function place(p:Vector3,d:Vector3,length:number,radius:number,close:boolean) {
    angles.setFromQuaternion(q.setFromUnitVectors(up,d),'ZXY')
    const group=close?dense:fieldGroup
    group.add(p.x,p.y,p.z,radius,length,radius,angles.x,angles.y,angles.z)
  }
  if(!short)place(tip.center,tip.normal,brushHeight,.067,true)
  for(let i=-half;i<=half;i++)for(let j=0;j<=n;j++){
    const rows=short?2:j===0&&Math.abs(i)<=2?32:Math.abs(i)<=4?9:5
    const count=short?5:Math.ceil(rows*1.48)
    for(let row=0;row<rows;row++)for(let k=0;k<count;k++){
      const u=((i+half)*(n+1)+j)*1600+row*count+k
      const xi=i+(k+.5+.21*(row%2)+.33*(scatter(u)-.5))/count-.5
      const zi=j+(row+.5+.45*(scatter(u+370)-.5))/rows-.5
      const {x,r,angle}=wall(xi,zi,-1)
      const p=lining(x,r,angle)
      if((j===0||j===n)&&p.z>0)p.z*=.64
      const distance=p.distanceTo(tip.center)
      if(distance<.164||p.z>tip.center.z+.10&&j===0)continue
      const cluster=Math.sin(3.1*p.x-1.86*p.z)
      const variation=scatter(u+101)
      const height=(short?.251:brushHeight)*(.876+.06*cluster+.192*variation)
      const radius=(short?.073:rows>20?.062:.14)*(.856+.234*scatter(u+745))
      direction.set(.046*cluster,Math.cos(angle),-Math.sin(angle))
      direction.lerp(tip.normal,Math.max(0,1-distance*.35)).normalize()
      place(p,direction,height,radius,!short&&distance<2.23)
    }
  }
  return {dense:dense.mesh,field:fieldGroup.mesh}
}
