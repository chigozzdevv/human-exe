import { Group,SphereGeometry,type Vector3 } from 'three'
import type { Scene } from '../../simulation/molecular/library.ts'
import { scatter } from '../flow/particles.ts'
import { patch } from './organelle.ts'
import { point,type Slide } from '../micro/slide.ts'

export function curvature(site:Scene['vicinity']){
  return site==='brush'?500:site==='vesicle'?-2300:0
}

export function midplane(x:number,z:number,radius=0){
  const near=1.3*Math.sin(.074*x+.113*z)+.87*Math.sin(.114*x-.049*z)
  const r=Math.hypot(x,z)
  const bend=124*Math.sin(.00146*x+.00113*z)+74*Math.sin(.0021*x-.00166*z)
    +.046*z+14*Math.cos(x*.0098+z*.007)
  if(radius)return near+Math.sign(radius)*(Math.sqrt(Math.max(1,radius*radius-r*r))-Math.abs(radius))
  return near+bend*r*r/(r*r+460**2)
}

export function bilayerSurface(s:Slide,group:Group,core:number,tint:number,radius=0){
  const clip='if(dot(P.xz,P.xz)<'+(core*core).toFixed(1)+')discard;'+(radius?'if(dot(P.xz,P.xz)>'+((.81*radius)**2).toFixed(1)+')discard;':'')
  const surface=s.membrane(tint,.142,1,.013,{
    fragment:clip,
    color:`
      float micro=1.-smoothstep(.42,1.2,fwidth(P.x)*.117);
      vec2 v=P.xz*vec2(.131,.15);
      v.x+=mod(floor(v.y),2.)*.5;
      float lipid=1.-smoothstep(.15,.53,length(fract(v)-.5));
      color*=.71+.24*light+.24*fleck(.087*P)+micro*.48*lipid;
      color+=vec3(.11,.032,.014)*rim+.062*light;
    `,
  })
  const rim=s.membrane(0xaf5539,.174,1,.046,{
    common:'varying vec2 section;',
    vertex:'section=uv;',
    fragment:clip,
    color:`
      float d=abs(section.y-.5);
      float u=P.x*.131+.047*sin(P.x*.06)+.124*sin(18.*d);
      float head=1.-smoothstep(.29,.51,length(vec2(fract(u)-.5,5.74*(d-.43))));
      float detail=1.-smoothstep(.19,.65,fwidth(u));
      color*=.56+.11*detail*sin(12.567*u)+.52*smoothstep(.33,.48,d);
      color+=vec3(.53,.23,.07)*mix(smoothstep(.31,.56,d),head,detail)+.12*rim;
    `,
  })
  const width=(x:number)=>radius?Math.abs(radius)*x*(.41+.48*x*x):x*(710+16490*x*x)
  const edge=(x:number)=>-7+.16*Math.min(470,Math.abs(x))
  for(const sign of [-1,1]){
    group.add(s.put(patch(160,42,(u,v)=>{
      const x=width(2*u-1),z=edge(x)-width(v)
      return point(x,midplane(x,z,radius)+20.8*sign,z)
    }),surface))
  }
  group.add(s.put(patch(160,4,(u,v)=>{
    const x=width(2*u-1),z=edge(x)
    return point(x,midplane(x,z,radius)+(v-.5)*41.6,z)
  }),rim))
}

export function leafletField(s:Slide,trace:Vector3[],offset:number,radius=0,parent:Group|typeof s.scene=s.scene){
  const group=new Group()
  group.position.y=offset
  parent.add(group)
  const clock={value:0}
  const motion={
    common:'uniform float clock;',
    vertex:`
      vec3 rest=instanceMatrix[3].xyz;
      float pulse=sin(.082*rest.x+.061*rest.z+clock*2.2);
      p.xyz+=vec3(.29*pulse,.41*sin(.093*rest.z+clock*1.56),.19*pulse);
    `,
  }
  const tint=s.membrane(0xffffff,.126,1,.22,{
    ...motion,
    color:'color+=vec3(.095,.036,.011)*b+.045*rim;',
  })
  tint.uniforms.clock=clock
  const heads=s.group(2600,tint,new SphereGeometry(1,9,6))
  const inner=s.membrane(0xa55b43,.24,1,.41,motion)
  inner.uniforms.clock=clock
  const tails=s.group(5200,inner,new SphereGeometry(1,6,4))
  group.add(heads.mesh,tails.mesh)
  const immersed=trace.filter(p=>Math.abs(p.y-offset)<25)
  const cutoff=Math.max(0,...immersed.map(p=>p.z))
  const grid=new Map<number,Vector3[]>()
  const hash=(a:number,b:number)=>a*512+b
  for(const p of immersed){
    const x=Math.round(p.x/10),z=Math.round(p.z/10)
    for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
      const k=hash(x+i,z+j)
      if(!grid.has(k))grid.set(k,[])
      grid.get(k)!.push(p)
    }
  }
  const core=153
  for(let i=-22;i<=22;i++)for(let j=-24;j<=4;j++){
    const k=(i+22)*29+j+24
    const x=7.66*(i+(j%2)*.5)+.98*scatter(k+612)
    const z=6.65*j+1.24*scatter(k)
    if(x*x+z*z>(core+4)**2||z>Math.min(cutoff,Math.abs(x)*.16-8))continue
    const near=grid.get(hash(Math.round(x/10),Math.round(z/10)))
    if(near?.some(p=>(p.x-x)**2+(p.z-z)**2<54))continue
    for(const face of [-1,1]){
      const wobble=scatter(k+271)*.17-.086
      const y=midplane(x,z,radius)+face*(18.7+wobble*8)
      const color=face>0?0xf3b17b:0xcd7f60
      heads.add(x,y,z,3.59,3.22,3.53,.16,k,wobble,color)
      for(const side of [-1,1])tails.add(x+side*1.78,y-face*10.07,z,1.72,8.81,1.76,wobble,.06,.064*side)
    }
  }
  bilayerSurface(s,group,core,0xcd7655,radius)
  return (span:number,time:number)=>{
    clock.value=time
    group.visible=span>18||Math.abs(offset)<26
    heads.mesh.visible=tails.mesh.visible=span<6200
  }
}
