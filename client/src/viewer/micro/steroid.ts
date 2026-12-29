import { SphereGeometry, type WebGLRenderer, type WebGLRenderTarget } from 'three'
import type { Frame } from '#player'
import { passed } from '../../simulation/perfusion.ts'
import type { Vitals } from '../../simulation/vitals.ts'
import type { Axis } from '../../simulation/rhythm.ts'
import type { anchor } from '../pelvis/axis.ts'
import { ease } from '../atlas/journey.ts'
import { discPaint,erythrocyte } from '../flow/erythrocyte.ts'
import { fraction, suspension, scatter, seed } from '../flow/particles.ts'
import { cellular } from './tissue.ts'
import { liningMesh } from './lining.ts'
import { slide, point, type Slide } from './slide.ts'

type Tissue = 'leydig' | 'luteal' | 'follicle'
const bend=(x:number)=>1.76*Math.sin(x*.102)+.82*Math.sin(.19*x+.4)
const depth=(x:number)=>1.2*Math.sin(x*.164)
const basement=(x:number,z:number)=>-23+1.4*Math.sin(.15*x+.19*z)+.83*Math.cos(.11*x)+.0012*x*x

function stroma(s:Slide,kind:Tissue) {
  const follicle=kind==='follicle'
  const cells=cellular(s,110,kind==='luteal'?0xf2b776:0xbe6a55,.52,5)
  const matrix=cellular(s,110,0x512739,.93,2)
  const connective=s.membrane(0xda7d73,.56,.24,2.7)
  const cores=s.group(110,s.membrane(0x724275,.25,1,1.03,{
    color:'color+=vec3(.19,.04,.14)*pow(fleck(2.15*P),4.);',
  }))
  const nucleoli=s.group(110,s.membrane(0xed859a,.33))
  const drops=s.group(2500,s.membrane(0xf9ca72,.21,.9,1.01),new SphereGeometry(1,10,7))
  const mitochondria=s.group(2200,s.membrane(0xba5950,.33,1,1.17,{
    color:'color*=.89+.24*sin(28.*P.z+3.*b);',
  }),new SphereGeometry(1,10,7))
  const spacing=kind==='luteal'?20:16.2
  let i=0
  for(let j=-3;j<=3;j++)for(let k=-6;k<=6;k++){
    const x=(k+.45*(j%2))*spacing+1.42*Math.sin(79*i)
    const y=j*spacing+bend(x)+2.1*(scatter(i+301)-.5)
    if(follicle&&y<-20||kind==='leydig'&&y>20)continue
    const z=(j===0?-15:-.76)+3.09*Math.sin(k*2.41+j)
    const r=spacing*(.484+.048*scatter(122+i))
    const n=x+r*(.54*scatter(i+143)-.31)
    const offset=r*(.42*seed(i)-.21)
    const off=r*.28*(scatter(312+i)-.5)
    cells.add(x,y,z,r,j===0?r*.97:r*.91,r,.17*scatter(201+i),.29,.37*Math.sin(i))
    matrix.add(x-2,y-1,z-17,r*1.4,r*1.42,r*1.15,.33,.17,.29)
    cores.add(n,y+offset,z+off,3.32,3.79,3.5,i*.14,.2*i,i*.96)
    nucleoli.add(n-1,y+offset+.86,z+off+3.14,.63,.83,.68)
    for(let m=0;m<36;m++){
      const id=i*41+m
      const h=2*seed(id)-1
      const l=r*(.61+.193*scatter(504+id))
      const t=Math.sqrt(1-h*h)*l
      const a=2.4*id+2.3*scatter(id+4)
      const u=x+t*Math.cos(a),v=y+t*Math.sin(a),w=z+l*h
      if(Math.hypot(n-u,y+offset-v,z+off-w)<4.58)continue
      if(m%3===0){
        mitochondria.add(u,v,w,.34,.43,1.23,a,m,1.8*i)
      }else{
        const q=.26+.92*scatter(3084+id)**2
        drops.add(u,v,w,q,q,q,0,0,0,m%4?0xfffcce:0xf8c78f)
      }
    }
    i++
  }
  for(let i=0;i<21;i++){
    const j=i%2===0?1:-1
    const x=149*(scatter(i)-.5),y=(spacing*.51+2.7*seed(i))*j
    const fiber=Array.from({length:14},(_,k)=>{
      const u=x+(k-7)*4.12
      return point(u,y+bend(u)+1.1*Math.cos(i*.5+.79*k),4.73+1.33*Math.sin(1.41*i+.91*k))
    })
    s.line(fiber,.088+.13*seed(i+12),connective,36,6)
  }
  if(kind==='luteal')return
  const sign=follicle?1:-1
  const boundary=liningMesh(86,21,(u,v,p)=>{
    const x=224*(u-.5),z=40*v-25
    p.set(x,sign*basement(x,z),z)
  })
  const m=s.membrane(0xf3b392,.39,.89,1.31)
  s.put(boundary,m)
  const layer=cellular(s,310,follicle?0xbd7796:0x88749d,.53,3)
  const nuclei=s.group(310,s.membrane(0x5f315a,.4,.96,.71))
  let j=0
  for(let row=0;row<5;row++)for(let column=-13;column<=13;column++)for(let k=0;k<=1;k++){
    const x=8.62*column+2.99*(row%2)+1.47*(scatter(j+5)-.5)
    const z=1.6-9.3*k+3*scatter(83+j)
    const y=sign*(basement(x,z)-6-10.1*row)
    layer.add(x,y,z,4.12,4.73,4.4,0,0,.14*Math.sin(j))
    nuclei.add(x+1.26*Math.cos(j),y+2*(seed(j)-.5),z+1.1,2.3,2.9,2.41,j*.703,j*.6,.48*Math.sin(j*5))
    j++
  }
}

export function steroidView(kind:Tissue,{bed,link}:ReturnType<typeof anchor>){
  const s=slide(0x220f1d,true)
  stroma(s,kind)
  const inner=4.54
  const wall=liningMesh(146,47,(u,v,p)=>{
    const a=2*Math.PI*v,x=222*(u-.5)
    const r=inner+.16*Math.sin(.71*x+2*a)+.099*Math.cos(.64*x-.6+4*a)
    p.set(x,bend(x)+r*Math.sin(a),depth(x)+r*Math.cos(a))
  })
  const material=s.membrane(0xe68673,.44,.28,1.08,{
    color:`float angle=atan(P.y-1.76*sin(.102*P.x)-.82*sin(.19*P.x+.4),P.z-1.2*sin(.164*P.x));
      float joint=1.-smoothstep(.015,.049,abs(sin(angle*2.+P.x*.035+.23*sin(.37*P.x))));
      color+=joint*vec3(.25,.14,.07);`,
    opacity:'min(1.,opacity*(.46+rim+.72*joint+.4*b))',
  })
  s.put(wall,material)
  const nuclei=s.group(18,s.membrane(0x753f66,.21))
  for(let i=0;i<15;i++){
    const x=14*i-98,side=i%2?1:-1
    nuclei.add(x,bend(x)+side*inner,depth(x),4.25,1.02,1.47,0,-.11,.23*Math.cos(.14*x))
  }
  const reticular=s.membrane(0xf1ba91,.6,.5,1.57)
  for(let j=0;j<25;j++) {
    const side=j%2?1:-1
    const line=Array.from({length:36},(_,i)=>{
      const x=(i-18)*6.4
      return point(x,bend(x)+side*(6.15+scatter(j+88)*1.2+.48*Math.sin(i*2+j)),7*Math.cos(j*.677)+.7*Math.sin(2.14*i+j))
    })
    s.line(line,.067+.097*seed(j),reticular,72,5)
  }
  const red=s.group(22,discPaint(s,0xb91128),erythrocyte(21))
  const solute=suspension(570)
  const center=point(),p=point()
  s.scene.add(solute.points)
  function draw(renderer:WebGLRenderer,out:WebGLRenderTarget|null,frame:Frame,phase:number,vital:Vitals,axis:Axis){
    const clock=vital.seconds
    const volume=passed(bed.branch,vital)/bed.ml
    const transit=(volume-link.arrival)/link.duration
    const offset=transit*.011
    red.reset()
    solute.begin(renderer.domElement.height,renderer.getPixelRatio(),0,13)
    for(let i=0;i<22;i++) {
      const x=211*(fraction((i+seed(i)*.15)/22+offset)-.5)
      red.add(x,bend(x),depth(x),.92,.83,.93,i+.13*clock,.17*Math.cos(i+clock),1.26+.36*Math.sin(1.35*i+clock))
    }
    for(let i=0;i<397;i++){
      const r=Math.sqrt(scatter(i+283))*4.12
      const angle=i*2.4+clock*.281
      const x=213*(fraction(seed(i)+offset*(1.21-.41*(r/inner)**2))-.5)
      p.set(x,bend(x)+r*Math.sin(angle),depth(x)+r*Math.cos(angle))
      solute.add(p,.78,Math.sqrt(axis.level)*.84)
    }
    for(let i=0;i<143;i++){
      const t=fraction(seed(i+4)+clock*.68)
      const u=axis.incoming?t:1-t
      const sign=kind==='leydig'?-1:kind==='follicle'&&!axis.incoming?-1:i%2?1:-1
      const x=(scatter(i+6)-.5)*149+2.7*Math.sin(i+u*2.41)
      const distance=kind==='follicle'&&sign<0&&!axis.incoming&&axis.signal==='0-0'?25:9
      p.set(x,bend(x)+sign*(2.9+u*distance),depth(x)+2.7*Math.cos(i+2.18*t))
      solute.add(p,.73+.17*seed(i+7),.9*Math.sqrt(axis.level)*Math.sin(Math.PI*t))
    }
    solute.end()
    const zoom=ease(phase,0,.36)*(1-ease(phase,.76,1))
    const x=51*(phase-.5)
    center.set(x,bend(x)+(kind==='leydig'?-3:-6)*zoom,1.4)
    s.render(renderer,out,frame,center,112-61*zoom,.33-.62*phase,.18-.3*phase)
  }
  return {kind,draw,dispose(){solute.dispose();s.dispose()}}
}
