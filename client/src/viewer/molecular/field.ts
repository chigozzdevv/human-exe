import { Euler,IcosahedronGeometry,SphereGeometry,type Vector3 } from 'three'
import { scatter } from '../flow/particles.ts'
import { point,type Slide } from '../micro/slide.ts'
import { compound,type Scene } from '../../simulation/molecular/library.ts'
import { mitochondrion,reticularMembrane } from './organelle.ts'
import { compartment,type CellFrame } from './compartment.ts'
import { envelope } from './envelope.ts'
import { coordinates } from './atoms.ts'
import type { proteinSpace } from './fold.ts'

const colors={
  extracellular:[0x42677b,0x276a77,0x84575b],
  cytosol:[0x453d58,0xa15751,0x2f7082],plasma:[0x994038,0xad6855,0x6b3345],
  membrane:[0x8b4d42,0xc27d62,0x35586b],erythrocyte:[0x982837,0xba4a3c,0x5f2431],
  microsome:[0x453d58,0xa15751,0x2f7082],reticulum:[0x3d6272,0x177682,0x3b677b],mitochondrion:[0x773d4b,0x553b6c,0x774f72],nucleus:[0x503b65,0x6b7388,0x8a6291],
}

type Space=ReturnType<typeof proteinSpace>

function medium(s:Slide,environment:Scene['environment'],space:Space,plane?:number){
  const {pivot,radius}=space
  const pigment=colors[environment]
  const clock={value:0}
  const small=environment==='mitochondrion'||environment==='reticulum'||environment==='microsome'
  const far=s.membrane(0xffffff,.29,1,.14,{
    common:'uniform float distanceScale,clock;',
    attributes:'uniform float near;',
    vertex:`
      vec3 c=instanceMatrix[3].xyz;
      float keep=smoothstep(9.,26.,distanceScale)*(1.-smoothstep(${small?'200.,640.':'420.,1700.'},distanceScale));
      vec3 eye=(modelViewMatrix*vec4(c,1.)).xyz;
      float depth=-eye.z;
      float open=smoothstep(.01,.27,(near+.28*distanceScale-depth)/distanceScale);
      keep*=1.-open*(1.-smoothstep(.34,.82,length(eye.xy)/distanceScale));
      float t=.89*clock+dot(c,vec3(.012,.006,.009));
      p.xyz=mix(c,p.xyz,keep)+vec3(sin(t*1.72),cos(.83*t),sin(.94*t))*1.19;
    `,
    color:`
      color*=.23+.36*rim+.17*light;
      color+=.029*vec3(.32,.76,.81);
    `,
  })
  far.uniforms.distanceScale=s.range
  far.uniforms.clock=clock
  const move=(mesh:{visible:boolean})=>(time:number,span:number)=>{
    clock.value=time
    mesh.visible=span>9&&span<(small?800:2100)
  }
  if(environment==='erythrocyte'||environment==='plasma'){
    const red=environment==='erythrocyte'
    const carrier=red?'unloaded':'albumin'
    const reach=red?37:51
    const frames=s.group(96,far,envelope(carrier,true))
    const points:Vector3[]=[]
    for(let i=0;i<450&&points.length<(red?93:26);i++){
      const d=radius+reach+12+(red?174:317)*scatter(i+461)
      const p=point().setFromSphericalCoords(d,Math.acos(2*scatter(i+87)-1),i*2.39996)
      if(p.z>0||points.some(v=>v.distanceToSquared(p)<(reach*2)**2))continue
      points.push(p.clone())
      p.add(pivot)
      frames.add(p.x,p.y,p.z,1,1,1,i*1.02,i*.89,i*.32,pigment[i%3])
    }
    return move(frames.mesh)
  }
  const cloud=s.group(132*14,far,new IcosahedronGeometry(1,1))
  for(let i=0;i<132;i++){
    const v=11+13*scatter(i+48)
    const p=point().setFromSphericalCoords(radius+v+14+182*scatter(i+975),Math.acos(2*scatter(i+711)-1),i*2.39996).add(pivot)
    if(plane!=null&&Math.abs(p.y-plane)<v+29)continue
    if(small&&environment!=='mitochondrion'&&p.y-pivot.y< -radius+v+Math.abs(p.x-pivot.x)*.21)continue
    if(p.z>pivot.z+27)continue
    for(let k=0;k<14;k++){
      const n=i*14+k,r=v*(.24+.21*scatter(n))
      const neighbor=point().setFromSphericalCoords(v*.61,Math.acos((k+.5)/7-1),n*2.39996).add(p)
      cloud.add(neighbor.x,neighbor.y,neighbor.z,r,r*.89,r*1.1,k,i,k*.3,pigment[i%3])
    }
  }
  return move(cloud.mesh)
}

function suspension(s:Slide,environment:Scene['environment'],space:Space,plane?:number){
  const inside=environment==='erythrocyte'
  const blood=inside||environment==='plasma'
  const clock={value:0}
  const tint=s.membrane(0xffffff,.12,1,.051,{
    common:'uniform float clock;',
    attributes:'uniform float range,near;',
    vertex:`
      vec3 c=instanceMatrix[3].xyz;
      vec3 eye=(modelViewMatrix*vec4(c,1.)).xyz;
      float t=dot(c,vec3(.0056,.009,.003))+.84*clock;
      float front=smoothstep(-.04,.22,(near+.28*range+eye.z)/range);
      float radius=length(eye.xy)/range;
      float preserve=smoothstep(109.,322.,range)*(1.-front*(1.-smoothstep(.31,.76,radius)));
      preserve*=1.-smoothstep(.46,1.19,abs(near+.28*range+eye.z)/range);
      p.xyz=mix(c,p.xyz,preserve)+vec3(6.*sin(t),5.*cos(1.27*t),4.1*sin(.92*t));
    `,
    color:`
      float amount=smoothstep(202.,1450.,range);
      color*=.26+.24*rim+.25*amount;
      color+=vec3(.054,.067,.08)*rim;
    `,
  })
  tint.uniforms.clock=clock
  const total=inside?2240:blood?1280:538
  const shape=blood?envelope(inside?'unloaded':'albumin',false):new IcosahedronGeometry(1,1)
  const cloud=s.group(total,tint,shape)
  const palette=colors[environment]
  const accepted:Vector3[]=[]
  const gap=inside?76:106
  for(let i=0;i<total;i++){
    const r=blood?1:9+15*scatter(i+234)
    const reach=space.radius+(inside?291:blood?399:135)
    const distance=reach*(blood?58:28)**((i+.5)/total)
    const p=point().setFromSphericalCoords(distance,Math.acos(2*scatter(i+714)-1),i*2.39996)
    if(inside&&Math.abs(p.z)>4250)continue
    if(plane!=null&&Math.abs(p.y+space.pivot.y-plane)<r+74)continue
    if(environment==='extracellular'&&Math.abs(p.y)>850)continue
    if(blood&&distance<1420){
      if(accepted.some(v=>v.distanceToSquared(p)<gap*gap))continue
      accepted.push(p.clone())
    }
    p.add(space.pivot)
    cloud.add(p.x,p.y,p.z,r,blood?1:r*.62,r,i*.66,i,i*.4,palette[i%3])
  }
  return (time:number,span:number)=>{
    clock.value=time
    cloud.mesh.visible=span>128
  }
}

function solvent(s:Slide,space:Space,plane?:number){
  const motif=coordinates(compound('water'))
  const pool=s.group(3*940,s.membrane(0xffffff,.032,.46,.72,{
    opacity:'opacity*(.7+.3*rim)*(1.-smoothstep(.57,1.65,abs(dz-near)/range))',
    color:'color*=.52;',
  }),new SphereGeometry(1,9,7))
  const atoms=space.positions.concat(space.backbone).filter(p=>p.lengthSq()<53**2)
  const centers=Array.from({length:940},(_,i)=>{
    const radial=i<350?3.22+14.8*scatter(i+104):18+45*scatter(i+945)
    return point().setFromSphericalCoords(radial,Math.acos(2*scatter(i+812)-1),i*2.39996)
  }).filter(p=>(plane==null||Math.abs(p.y-plane)>24)&&!atoms.some(q=>q.distanceToSquared(p)<12))
  const rotation=new Euler(),atom=point()
  return (clock:number,center:Vector3,eye:Vector3,span:number)=>{
    pool.mesh.visible=span<148
    if(!pool.mesh.visible)return
    pool.reset()
    for(const [i,p] of centers.entries()){
      const t=i*3.67+clock*.72
      const vector=atom.copy(p).sub(center)
      const depth=vector.dot(eye)
      if(depth>0&&vector.lengthSq()-depth*depth<(.43*span+1.4)**2)continue
      if(Math.abs(depth)>span*1.45||vector.lengthSq()>span*span*3.52)continue
      const x=p.x+.36*Math.sin(t),y=p.y+.37*Math.cos(t*.7),z=p.z+.25*Math.sin(t*1.41)
      rotation.set(.37*t,t*.58,i+.68*Math.sin(t*.3))
      for(let j=0;j<motif.length;j++){
        atom.copy(motif[j]).applyEuler(rotation)
        const r=j?.25:.54
        pool.add(x+atom.x,y+atom.y,z+atom.z,r,r,r,0,0,0,j?0xbedce7:0xb55459)
      }
    }
  }
}

export function fluid(s:Slide,script:Pick<Scene,'environment'|'vicinity'>,space:Space,plane?:number) {
  const {environment}=script
  const wall=environment==='mitochondrion'?mitochondrion(s,space.pivot):
    environment==='reticulum'||environment==='microsome'&&plane==null?reticularMembrane(s,space.pivot,space.radius,environment==='reticulum'):undefined
  const context=compartment(s,script,space.pivot,{plane,radius:space.radius})
  const particles=suspension(s,environment,space,plane)
  const background=medium(s,environment,space,plane)
  const water=solvent(s,space,plane)
  return (clock:number,look:Vector3,direction:Vector3,span:number,aspect:number,cell?:CellFrame,host?:string)=>{
    wall?.(span,aspect)
    context(clock,span,cell,host)
    particles(clock,span)
    background(clock,span)
    water(clock,look,direction,span)
  }
}
