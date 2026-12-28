import { CapsuleGeometry,Group,SphereGeometry } from 'three'
import { scatter } from '../flow/particles.ts'
import { point,type Slide } from '../micro/slide.ts'
import { bilayerSurface,midplane } from './boundary.ts'

export function brush(s:Slide,root:Group,embedded:boolean,radius:number){
  const envelope=s.membrane(0xb7584a,.17,1,.0075,{
    common:'varying vec3 local;',
    vertex:'local=position;',
    fragment:embedded?'if(P.z>0.||length(P.xz)<405.&&P.y>-240.)discard;':'',
    color:`
      float cell=fleck(P*.006);
      float highlight=.5+.5*cos(atan(local.z,local.x)*26.+.61*b);
      color*=.67+.31*cell+.08*highlight;
      color+=vec3(.063,.023,.012)*rim;
    `,
  })
  const geometry=new CapsuleGeometry(500,8750,12,26)
  const projections=s.group(171,envelope,geometry)
  const filaments=s.group(9,s.membrane(0x689a92,.135,1,.029),new CapsuleGeometry(33,9110,5,8))
  root.add(projections.mesh,filaments.mesh)
  for(let j=0;j<9;j++)for(let i=-9;i<=9;i++){
    const k=19*j+i+9
    const x=(i+(j%2)*.5)*1250
    const z=-1120*j
    const edge=embedded?0:-radius-14
    const y=edge+(i||j?287*(scatter(k+92)-.5):0)
    projections.add(x,y-4875,z,1,1,1,0,0,0,k%3?0xffdfd0:0xffb6a7)
    if(!i&&!j&&embedded)for(let n=-4;n<=4;n++){
      filaments.add(n*66,-4800,-69-27*Math.cos(n),1)
    }
  }
}

export function junction(s:Slide,root:Group,motor:boolean,embedded:boolean,presynaptic=false){
  if(presynaptic)root.rotation.z=Math.PI
  const lower=embedded?0:-304
  const upper=lower+(motor?608:268)
  function membrane(y:number,color:number){
    const sheet=new Group()
    sheet.position.y=y
    root.add(sheet)
    bilayerSurface(s,sheet,0,color)
  }
  if(!embedded)membrane(lower,0xc26a43)
  membrane(upper,0x7a919b)
  const vesicles=s.group(204,s.membrane(0xb59362,.094,.82,.013,{
    color:'color*=.56+.24*light+.54*rim;',
    opacity:'opacity*(.36+.64*rim)',
  }),new SphereGeometry(1,15,12))
  const filling=s.group(204*12,s.membrane(0xf4b782,.08,1,.026),new SphereGeometry(1,7,5))
  root.add(vesicles.mesh,filling.mesh)
  for(let i=0;i<204;i++){
    const x=573*(i%17-8)+83*(scatter(i)-.5)
    const z=-268-587*(Math.floor(i/17)%4)
    const r=177+41*scatter(i+98)
    const y=upper+midplane(x,z)+r+48+655*Math.floor(i/68)+126*scatter(i+411)
    vesicles.add(x,y,z,r,r,r)
    for(let j=0;j<12;j++){
      const k=12*i+j
      const p=point().setFromSphericalCoords(.74*r*Math.cbrt(scatter(k+991)),Math.acos(2*scatter(k+461)-1),k*2.39996)
      filling.add(x+p.x,y+p.y,z+p.z,12+7*scatter(k+41))
    }
  }
}

export function contractile(s:Slide,root:Group){
  const myosin=s.membrane(0x9e595b,.19,1,.036,{
    color:'color*=.67+.21*cos(.042*P.x+.4*b)+.28*rim;',
  })
  const actin=s.membrane(0xc49675,.14,1,.033,{
    color:'color*=.71+.19*sin(.22*P.x)+.19*rim;',
  })
  const arms=s.group(21*69,s.membrane(0x86809b,.17,1,.021),new SphereGeometry(1,8,6))
  root.add(arms.mesh)
  for(let i=-10;i<=10;i++){
    const y=i*462
    const z=-389-51*Math.sin(i*3)
    for(const [radius,level,material]of [[75,y,myosin],[32,y+225,actin]] as const){
      const strand=Array.from({length:9},(_,j)=>point((j-4)*2200,level+29*Math.sin(.41*j+i),z+18*Math.cos(.4*j)))
      root.add(s.line(strand,radius,material,22,10).mesh)
    }
    for(let j=-34;j<=34;j++){
      const k=69*(i+10)+j+34
      const sign=j%2?1:-1
      const x=j*143
      arms.add(x,y+sign*114+29*Math.sin(.41*(x/2200+4)+i),z,29,85,33,.085,0,.33+.23*scatter(k+43))
    }
  }
  root.rotation.z=-.192
}

export function organelle(s:Slide,root:Group){
  const surface=s.membrane(0x547d80,.19,1,.006,{
    color:'color*=.63+.36*b+.17*rim;',
  })
  for(let i=0;i<8;i++){
    const path=Array.from({length:29},(_,j)=>{
      const x=(j-14)*590
      return point(x,1290+791*i+213*Math.cos(i+x*.002),-635+217*Math.sin(x*.0014+2.14*i))
    })
    root.add(s.line(path,288+47*scatter(i),surface,78,12).mesh)
  }
}
