import { BufferGeometry,Float32BufferAttribute,SphereGeometry,Vector3 } from 'three'
import { discPaint,erythrocyte } from '../flow/erythrocyte.ts'
import { fraction,scatter,seed } from '../flow/particles.ts'
import type { TissueFrame } from './window.ts'
import { brush as brushBorder } from './brush.ts'
import { contour } from './contour.ts'
import { envelope } from './cell.ts'
import { point,type Slide } from './slide.ts'

export type Segment='proximal'|'recovery'|'gastric'|'diuresis'|'glucose'|'conversion'

export function epithelialSheet(s:Slide,kind:Segment,frame?:TissueFrame){
  const gland=kind==='gastric',ascending=kind==='diuresis'
  const {n,half,cavity,height,width,wall,lining,bend,surface}=contour(kind,frame)
  const count=(2*half+1)*(n+1)
  const brush=gland?17:0
  if(!gland)brushBorder(s,frame,ascending)
  const nuclei=s.group(count,s.membrane(0x772d4b,.34,1,1.23,{
    color:`color*=.84+.13*fleck(P*4.)+.19*fleck(P*8.);
      color+=vec3(.31,.041,.036)*pow(1.-abs(n.z),1.8);`,
  }))
  const cores=s.group(count*2,s.membrane(0x4b1531,.48),new SphereGeometry(1,10,7))
  const folds=brush?s.group(brush*count,s.membrane(0xfcac74,.187,.98,2.11),new SphereGeometry(1,7,6)):undefined
  const mitochondria=s.group(17*count,s.membrane(0xcd5132,.38,1,1.4,{
    color:'color*=.78+.32*cos(dot(P,vec3(3.,19.,7.))+b*6.4);',
  }),new SphereGeometry(1,10,8))
  const basal=s.group(10*count,s.membrane(0x8a3942,.29,1,1.45),new SphereGeometry(1,7,6))
  const coat=s.membrane(gland?0xda7057:0xca795d,.34,1,1.7,{
    common:'varying vec4 layer;',
    attributes:'attribute vec4 polar;',
    vertex:'layer=polar;',
    color:`
      float wall=smoothstep(.78,1.,max(abs(layer.x),abs(layer.z)));
      float shaft=sin(P.x*7.7+.9*P.y+6.*a+3.*g);
      color*=1.-.27*wall;
      color*=.81+.23*layer.w+.25*g;
      color+=vec3(.185,.097,.03)*smoothstep(.5,.98,-layer.y);
      color*=1.+.128*shaft*smoothstep(-.25,.88,layer.y);
      color+=vec3(.065,.02,.003)*smoothstep(.49,.71,a+b*.25)*(.45+.81*gleam);
    `,
  })
  const cells=new BufferGeometry()
  const {points,index}=envelope()
  const vertices:number[]=[],faces:number[]=[],polar:number[]=[]
  for(let i=-half;i<=half;i++)for(let j=0;j<=n;j++){
    const ordinal=(i+half)*(n+1)+j
    const offset=vertices.length/3
    for(const id of index)faces.push(offset+id)
    const tint=scatter(ordinal+204)
    const edge=j===0||j===n
    const top=j===n?-1:1
    for(const v of points){
      const p=surface(i,j,v)
      vertices.push(p.x,p.y,p.z)
      polar.push(v.x,v.y,v.z,tint)
    }
    const {p,angle,r,x}=wall(i,j,.14+.18*tint)
    const h=gland?3.12:2.78
    const ox=x+.48*Math.sin(i+j)
    const z=p.z+(edge?2.82:1.21)
    nuclei.add(ox,p.y,z,h*(.82+.25*tint),h,edge?1.23:1.67,-angle,.13*i,.48*Math.cos(ordinal))
    if(edge){
      for(let l=0;l<2;l++)
        cores.add(ox+(l-.5)*1.57,p.y+.76*top*Math.cos(ordinal+l),z+1.06,.47,.396,.204,0,.23,.42*l)
      for(let l=0;l<10;l++){
        const u=l*47+ordinal
        const a=lining(x+(seed(u)-.5)*width*.9,r+1.87+2.23*scatter(u+19),angle)
        basal.add(a.x,a.y,a.z+3.65,.118,1.02+scatter(u),.178,0,.2,.22*Math.sin(l))
      }
      for(let l=0;l<(gland?17:11);l++){
        const u=ordinal*37+l
        const dy=10.24*(scatter(u+112)-.5)
        const dx=Math.sign(seed(u)-.5)*(Math.abs(dy)>3.5?.48+3.13*scatter(u):2.93+.976*scatter(u))
        const a=lining(x+dx,r+dy,angle)
        mitochondria.add(a.x,a.y,a.z+3.89,.29+.11*tint,.63+.62*scatter(u+11),.297,.21,.13,.84*Math.sin(u))
      }
    }
    if(folds)for(let k=0;k<brush;k++){
      const u=ordinal*brush+k
      const a=wall(i+.95*(seed(u)-.5),j+.96*(scatter(u+39)-.5),-1)
      const size=.74*(.82+.68*scatter(u+5))
      const v=lining(a.x,a.r-.63*size,a.angle)
      folds.add(v.x,v.y,v.z,.126+.083*scatter(u),size,.17,-a.angle+.17*Math.sin(u*3),.11,.25*Math.cos(u*8.4))
    }
  }
  cells.setIndex(faces)
  cells.setAttribute('position',new Float32BufferAttribute(vertices,3))
  cells.setAttribute('polar',new Float32BufferAttribute(polar,4))
  cells.computeVertexNormals()
  s.put(cells,coat)
  const stroma=s.group(710,s.membrane(gland?0x82273f:0x7d3341,.61,1,.44),new SphereGeometry(1,10,8))
  for(let layer=0;layer<3;layer++)for(let i=0;i<25;i++)for(let j=0;j<9;j++){
    const id=stroma.mesh.count
    const v=lining((i-12)*11+scatter(id)*3.5,cavity+height+10.13+layer*13+4*scatter(id+49),
      -(j+.37*scatter(id+9))*Math.PI/8.3)
    stroma.add(v.x,v.y,v.z,6.1+scatter(id+152)*2,7.62+2*scatter(id+31),9.8,seed(id),scatter(id),scatter(id+19))
  }
  const origin=frame?.blood.length?frame.blood:Array.from({length:35},(_,i)=>point(
    (i-17)*7,-cavity-height-9.4+.91*Math.cos(i*.36),1.48*Math.sin(i*.47)))
  const vein=s.line(origin,5.68,s.membrane(0x973642,.23,.38,.77),128,22)
  const red=s.group(49,discPaint(s,0xbe1831),erythrocyte(18))
  const q=new Vector3()
  function blood(clock:number) {
    red.reset()
    for(let i=0;i<36;i++){
      const t=fraction(i/36+clock*.29)
      vein.path.getPointAt(t,q)
      red.add(q.x,q.y,q.z,.925,.885,.942,t*3.55+.2*i,.54*Math.cos(i+clock),.07*Math.sin(i))
    }
  }
  return {cavity,vein,blood,bend,cells}
}
