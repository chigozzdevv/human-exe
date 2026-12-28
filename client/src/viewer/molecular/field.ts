import { Euler,IcosahedronGeometry,SphereGeometry,type Vector3 } from 'three'
import { scatter } from '../flow/particles.ts'
import { point,type Slide } from '../micro/slide.ts'
import { compound,type Scene } from '../../simulation/molecular/library.ts'
import { mitochondrion,reticularMembrane } from './organelle.ts'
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
  const {backbone,pivot,radius}=space
  const pigment=colors[environment]
  const small=environment==='mitochondrion'||environment==='reticulum'||environment==='microsome'
  const far=s.membrane(0xffffff,.29,1,.14,{
    common:small?'uniform float distanceScale;':undefined,
    vertex:small?'p.xyz=mix(instanceMatrix[3].xyz,p.xyz,1.-smoothstep(198.,640.,distanceScale));':undefined,
    color:`
      color*=.23+.36*rim+.17*light;
      color+=.029*vec3(.32,.76,.81);
    `,
  })
  if(small)far.uniforms.distanceScale=s.range
  if(environment==='erythrocyte'){
    const frames=s.group(58*Math.ceil(backbone.length/4),far,new IcosahedronGeometry(1,0))
    for(let i=0;i<58;i++){
      const p=point().setFromSphericalCoords((i<14?74:139)+6*scatter(i+13),Math.acos(2*scatter(i+87)-1),i*2.39996)
      if(p.z>12)continue
      const rotation=new Euler(i*1.53,i*.72,i*.31)
      for(let j=0;j<backbone.length;j+=4){
        const a=backbone[j].clone().sub(pivot).applyEuler(rotation).add(p).add(pivot)
        frames.add(a.x,a.y,a.z,4.84,5.31,4.4,i,j,i+j,pigment[i%3])
      }
    }
    return frames.mesh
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
  return cloud.mesh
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

export function fluid(s:Slide,environment:Scene['environment'],space:Space,plane?:number) {
  const wall=environment==='mitochondrion'?mitochondrion(s,space.pivot):
    environment==='reticulum'||environment==='microsome'?reticularMembrane(s,space.pivot,space.radius,environment==='reticulum'):undefined
  const background=medium(s,environment,space,plane)
  const water=solvent(s,space,plane)
  return (clock:number,look:Vector3,direction:Vector3,span:number,aspect:number)=>{
    wall?.(span,aspect)
    background.visible=span>14
    water(clock,look,direction,span)
  }
}
