import { IcosahedronGeometry,PlaneGeometry,SphereGeometry } from 'three'
import { ease } from '../atlas/journey.ts'
import { scatter,seed } from '../flow/particles.ts'
import type { Vector3 } from 'three'
import type { Slide } from './slide.ts'

type Protein={ids:number[],points:{p:Vector3}[],occupied:(x:number,z:number)=>boolean}

export function bilayer(s:Slide,molecule:Protein){
  const pigment=s.membrane(0xffffff,.17,1,.32,{
    color:`
      color+=vec3(.048,.027,.014)*b;
      color*=.78+.19*smoothstep(-10.,21.,abs(P.y));
    `,
  })
  const count=2600
  const heads=s.group(count,pigment,new SphereGeometry(1,9,7))
  const tails=s.group(4*count,s.membrane(0xb46042,.33,1,.61),new SphereGeometry(1,7,5))
  for(let i=-24;i<=24;i++)for(let j=-16;j<=11;j++){
    const k=(i+24)*28+j+16
    const x=7.53*(i+(j%2)*.5)+.87*seed(k)
    const z=6.54*j+1.03*scatter(k+527)
    if(z>Math.min(40,.27*Math.abs(x))-4||molecule.occupied(x,z))continue
    const dy=1.36*Math.sin(.08*x+.12*z)+1.45*Math.sin(.14*x-.067*z)
    for(const sign of [-1,1]){
      const t=sign*scatter(k+312)
      const y=sign*(18.8+.74*t)+dy
      heads.add(x,y,z,3.53,3.24,3.53,.12,t,.27,sign>0?0xf3a576:0xd98659)
      for(const offset of [-1.77,1.77]){
        const u=offset*.18*Math.sin(k)
        tails.add(x+offset,y-sign*6.24,z,1.72,5.63,1.54,.08,t*.06,-.16*u)
        tails.add(x+offset+.36,y-sign*14.04,z+1.08*u,1.65,4.39,1.44,u*.54,.12,sign*.154)
      }
    }
  }
  const side=`opacity*(1.-smoothstep(330.,586.,abs(P.x)))`
  const outer=s.group(4608,s.membrane(0xf19b6c,.21,.96,.36,{opacity:side}),new IcosahedronGeometry(1,0))
  const lipids=s.group(4608,s.membrane(0xb16147,.31,.96,.64,{opacity:side}),new SphereGeometry(1,5,4))
  for(let i=-78;i<=78;i++)if(Math.abs(i)>24)for(let j=-12;j<=6;j++){
    const k=i*139+j
    const x=7.53*(i+(j%2)*.5)+.87*seed(k)
    const z=6.54*j+1.03*scatter(k+527)
    if(Math.abs(x-147*Math.round(x/147))<28&&Math.abs(z+23)<24)continue
    const dy=1.36*Math.sin(.08*x+.12*z)+1.45*Math.sin(.14*x-.067*z)
    for(const sign of [-1,1]){
      const t=sign*scatter(k+312)
      const y=sign*(18.8+.74*t)+dy
      outer.add(x,y,z,4.13,3.72,4.03,.12,t,.27)
      lipids.add(x,y-sign*10.31,z,3.29,10.64,2.91,.088,.33*seed(k),-.083*t)
    }
  }
  const horizon=s.membrane(0x994034,.36,1,.021,{
    color:`
      float distant=smoothstep(140.,439.,abs(P.x));
      float fold=fleck(vec3(P.x*.002,P.y*.00031,3.87));
      float y=P.y+2.11*sin(P.x*.061)+a*4.+distant*62.*(fold-.55);
      float rimY=abs(y);
      float mesh=fleck(.0051*P+vec3(.57*g,1.16*b,.4*a));
      float bubble=smoothstep(.14,.72,abs(mesh*2.-1.));
      float filament=abs(sin(.05*P.y+.012*P.x+9.*b+3.*fold));
      vec3 cytoplasm=vec3(.237,.048,.031)*(.41+.39*g+.55*mesh+.14*filament);
      vec3 lumen=vec3(.045,.012,.029)*(.59+.51*g+.48*bubble);
      float depth=1.-smoothstep(21.,29.,rimY);
      float line=.5+.5*cos(P.x*.86+g+a*4.);
      float head=1.-smoothstep(1.,4.5,abs(rimY-18.7)+.7*line);
      color*=.64+.36*g-.17*line;
      color+=vec3(.36,.204,.088)*head*(.47+.83*line);
      color=mix(mix(cytoplasm,lumen,smoothstep(-8.,8.,y)),color,depth);
    `,
  })
  const background=s.put(new PlaneGeometry(172000,172000),horizon)
  background.position.z=-110
  const profiles=s.group(12*molecule.ids.length,s.membrane(0xc7735e,.64,1,.15),new SphereGeometry(1,7,5))
  for(const j of [-6,-5,-4,-3,-2,-1,1,2,3,4,5,6])for(const i of molecule.ids){
    if(Math.abs(j)>2&&i%2)continue
    const {p}=molecule.points[i]
    const depth=18*Math.cos(j)-24
    const shade=scatter(i+j*1422)
    const w=Math.abs(j)>2?4.8:3.74
    profiles.add(p.x*Math.sign(j)+147*j,p.y+2.4*Math.sin(j*2),p.z+depth,w,w,w,.42*shade,.154*shade,0,j===1?0x9e9191:0xb99094)
  }
  const liquid=s.group(1870,s.membrane(0xd26752,.4,.119,.16),new IcosahedronGeometry(1,1))
  for(let i=0;i<1870;i++){
    const size=i<1070?1:4.74
    const x=size*594*(scatter(i+4131)-.5)
    const z=68*seed(i+129)-62
    const y=size*467*(scatter(i+541)-.52)
    if(Math.abs(y)<35||Math.hypot(x,y*.6)<63)continue
    const r=(1.4+scatter(i+993)*3)*Math.sqrt(size)
    liquid.add(x,y,z,r,r*.72,r*.89,seed(i),.23*i)
  }
  return (span:number)=>{
    outer.mesh.visible=lipids.mesh.visible=span>95&&span<2210
    profiles.mesh.visible=span>87
    liquid.mesh.visible=span>126
    background.visible=span>49
    heads.mesh.visible=tails.mesh.visible=span<2010
    liquid.mesh.material.uniforms.opacity.value=.24*ease(span,139,320)
  }
}
