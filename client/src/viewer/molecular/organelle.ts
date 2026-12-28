import { BufferGeometry,Float32BufferAttribute,Group,IcosahedronGeometry,type Vector3 } from 'three'
import { point,type Slide } from '../micro/slide.ts'
import { scatter } from '../flow/particles.ts'

type Surface=(u:number,v:number)=>Vector3

export function patch(horizontal:number,vertical:number,sample:Surface){
  const xyz:number[]=[],triangles:number[]=[]
  for(let i=0;i<=horizontal;i++)for(let j=0;j<=vertical;j++){
    const p=sample(i/horizontal,j/vertical)
    xyz.push(p.x,p.y,p.z)
    if(i&&j){
      const d=i*(vertical+1)+j,a=d-vertical-2,b=d-1,c=a+1
      triangles.push(a,b,c,c,b,d)
    }
  }
  const geometry=new BufferGeometry()
  geometry.setAttribute('position',new Float32BufferAttribute(xyz,3))
  geometry.setIndex(triangles)
  geometry.computeVertexNormals()
  return geometry
}

function lamella(s:Slide,group:Group,path:Surface,width:number,depth:number,tint:number,thickness:number){
  const face=s.membrane(tint,.28,1,.018,{
    color:`
      float grain=fleck(P*.081);
      float head=1.-smoothstep(.024,.49,length(fract(P.xy*.122)-.5));
      color*=.76+.19*b+.35*light+.25*grain+.18*head*(1.-smoothstep(110.,306.,range));
      color+=vec3(.24,.14,.09)*rim*(.61+.46*gleam);
    `,
  })
  const edge=s.membrane(0xf3aa73,.125,1,.053,{
    common:'varying vec2 section;',
    attributes:'attribute vec2 shell;',
    vertex:'section=shell;',
    color:`
      float u=section.x*.1235+.047*sin(section.x*.136);
      float k=abs(section.y-.5);
      float head=length(vec2(fract(u)-.5,5.*(k-.406)));
      float bead=1.-smoothstep(.286,.52,head);
      float stem=sin((u*2.+.229*sin(19.*k))*6.283185);
      float coverage=1.-smoothstep(.1,.695,fwidth(u));
      color*=.86+.32*rim;
      color+=vec3(.15,.065,.023)*a;
      vec3 coat=color*(.55+.3*stem+.17*g);
      coat=mix(coat,color*(1.26+.53*(.5-head)),bead);
      color=mix(color,coat,coverage);
    `,
  })
  const shell=patch(width,depth,path)
  group.add(s.put(shell,face))
  const {position,normal}=shell.attributes
  const offset=(i:number,k:number)=>point().fromBufferAttribute(position,i)
    .addScaledVector(point().fromBufferAttribute(normal,i),thickness*k)
  const reverse=patch(width,depth,(u,v)=>offset(Math.round(u*width)*(depth+1)+Math.round(v*depth),1))
  group.add(s.put(reverse,face))
  for(const j of [0,depth]){
    const cap=patch(width,3,(t,k)=>offset(Math.round(t*width)*(depth+1)+j,k))
    const section:number[]=[]
    let length=0
    for(let i=0;i<=width;i++){
      const n=i*(depth+1)+j
      if(i)length+=offset(n,0).distanceTo(offset(n-depth-1,0))
      for(let k=0;k<=3;k++)section.push(length,k/3)
    }
    cap.setAttribute('shell',new Float32BufferAttribute(section,2))
    group.add(s.put(cap,edge))
  }
}

// A cut passes through both mitochondrial membranes and follows the inner sheet into each crista.
export function mitochondrion(s:Slide,pivot:Vector3){
  const group=new Group()
  group.position.copy(pivot)
  group.rotation.z=.24
  s.scene.add(group)
  function shape(inner:boolean):Surface {
    return (u,v)=>{
      const a=(u-.5)*Math.PI
      const angle=Math.PI*(v-.041*(1-2*v))
      const x=(inner?2910:3090)*Math.sin(a)
      const edge=(inner?1260:1440)*Math.cos(a)
      const t=x/493+.093*Math.sin(x*.004)+.19*Math.sin(v*4.4)+.055*Math.sin(x*.007+v*4)
      const i=Math.floor(t)+6
      const depth=.366+.46*scatter(i+(v<.5?13:501))
      const ridge=.5+.148*Math.sin(i*5+v*4)+.023*Math.sin(v*13)
      const d=Math.abs(t-Math.floor(t)-ridge)
      const width=.145+.052*scatter(i+53)
      const gap=Math.min(t-Math.floor(t),1-(t-Math.floor(t)))
      const taper=Math.min(1,Math.max(0,gap*8))
      const fold=inner?Math.abs(Math.cos(angle))**2.3*depth*taper*taper*(3-2*taper)/(1+(d/width)**6):0
      const wobble=1+.034*Math.sin(a*7-3*v)+.021*Math.cos(v*19+.006*x)
      const y=Math.cos(angle)*edge*(1-fold)*wobble+13*Math.sin(angle*11+u*53)*Math.cos(a)
      const z=-Math.sin(angle)*edge*.85*wobble
      return point(x,y+92*Math.sin(x*.0011),z+75*Math.cos(.0021*x))
    }
  }
  lamella(s,group,shape(false),114,48,0xb25142,39)
  lamella(s,group,shape(true),424,44,0xce694a,35)
  const beads=s.group(1580,s.membrane(0xc98654,.14,1,.05,{
    color:'color*=.61+.34*rim;',
  }),new IcosahedronGeometry(1,1))
  group.add(beads.mesh)
  for(let i=0;i<1580;i++){
    const x=(scatter(i+113)-.5)*4900
    const y=(scatter(i+7193)-.5)*1710
    const z=-22-769*scatter(i+940)
    if(x*x/2900**2+y*y/1010**2+z*z/890**2>.94||x*x+y*y+z*z<311**2)continue
    const r=8+18*scatter(i+13)
    beads.add(x,y,z,r,r*.82,r*1.08,i,i*.54,i*.01)
  }
  const ambient=s.membrane(0x387477,.24,1,.006,{color:'color*=.76+.27*b;'})
  for(const side of [-1,1]){
    for(let n=0;n<6;n++){
      const curve=Array.from({length:26},(_,i)=>{
        const x=(i-12)*543,y=side*(2050+632*n)+282*Math.cos(i*.62+1.49*n)
        return point(x,y,-840-707*scatter(n+448)+123*Math.sin(i*.73))
      })
      group.add(s.line(curve,243+22*scatter(n+225),ambient,88,18).mesh)
    }
  }
  const surroundings=s.group(1870,s.membrane(0xbb7654,.32,1,.023),new IcosahedronGeometry(1,0))
  group.add(surroundings.mesh)
  for(let i=0;i<1870;i++){
    const x=(scatter(i+776)-.5)*12215
    const y=(scatter(i+211)-.5)*6200
    if(x*x/3410**2+y*y/1775**2<1)continue
    const r=11+22*scatter(i+31)
    surroundings.add(x,y,-90-1465*scatter(i+421),r*.77,r*.93,r,i*.8,i*.44,i)
  }
  return (span:number,aspect:number)=>{
    group.rotation.z=aspect<1?1.24:.24
    group.visible=span>115
  }
}

export function reticularMembrane(s:Slide,pivot:Vector3,radius:number,lumen:boolean){
  const group=new Group()
  s.scene.add(group)
  const edge=Math.max(34,radius+9)
  group.position.copy(pivot)
  group.rotation.z=-.145
  const span=303
  function ridge(x:number,j:number){
    const y=84*Math.sin(x*.0038+2*j)+31*Math.sin(x*.009-j)+29*Math.cos(x*.013+j)-29
    return j?y:y*x*x/(x*x+190**2)
  }
  const shift=lumen?span-edge:-span-edge-46
  const tube:Surface=(u,v)=>{
    const x=3500*(u-.5),theta=v*Math.PI
    const r=span+20*Math.sin(.011*x+v*14)*Math.min(1,Math.abs(x)*.005)
    return point(x,shift+ridge(x,0)+r*Math.cos(theta),-r*Math.sin(theta))
  }
  lamella(s,group,tube,124,42,0x357d77,39)
  const lining=s.membrane(0x29635e,.27,1,.013,{
    color:'color+=vec3(.024,.094,.108)*rim;',
  })
  for(const j of [-2,-1,1,2]){
    const strand=Array.from({length:29},(_,i)=>{
      const x=127*(i-14)
      return point(x,shift+655*j+ridge(x,j),-414-128*Math.cos(.002*x+j))
    })
    group.add(s.line(strand,242+28*scatter(j+4),lining,92,24).mesh)
  }
  return (span:number)=>{group.visible=span>23}
}
