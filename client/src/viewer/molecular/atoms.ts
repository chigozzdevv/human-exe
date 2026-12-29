import { type BufferGeometry, Color, CylinderGeometry, Euler, Group, InstancedBufferAttribute, Quaternion, SphereGeometry, Vector3 } from 'three'
import type { Structure } from '../../simulation/molecular/library.ts'
import { point,type Slide } from '../micro/slide.ts'
import type { SurfaceDetail } from '../micro/membrane.ts'

const pigment:Record<string,number>={
  H:0xf2f2ea,N:0x759dfd,O:0xe23c3b,CL:0x7cca7e,S:0xe9c85d,F:0x87d391,FE:0xd5603e,
  P:0xec8350,ZN:0xb2c7ed,MG:0x8bd89c,NA:0xa885ec,K:0xcb81dc,CA:0x93d4ad,I:0x967aca,BR:0xa94835,
}
const radii:Record<string,number>={C:.437,H:.249,O:.389,N:.431,F:.498,S:.742,P:.718,FE:.958,CL:.694,ZN:.935,MG:.93,NA:.94,K:1.05,CA:.978}
const up=point(0,1),forward=point(0,0,1)

export const coordinates=(model:Structure)=>model.atoms.map(([,x,y,z])=>point(+x,+y,+z))

export function atoms(s:Slide,model:Structure,positions:Vector3[],carbon:number,from=0,to=positions.length,
  detail:SurfaceDetail={},focus?:{accent:boolean[],bonded:Set<number>},changes?:{into?:Set<number>,out?:Set<number>}) {
  const root=new Group()
  s.scene.add(root)
  const landmarks=focus?.accent
  const accent=from===0
  const bright=(i:number)=>accent||landmarks?.[i]
  const palette=positions.map((_,i)=>{
    const el=String(model.atoms[i][0])
    const color=new Color(pigment[el]??(!accent&&landmarks?.[i]?0x79efca:carbon))
    if(!bright(i))color.lerp(new Color(carbon),.61)
    return color
  })
  const material=s.membrane(0xffffff,accent?.015:.091,1,.59,{
    ...detail,
    color:`
      vec3 fill=vec3(.07,.15,.24)*pow(max(0.,dot(normalize(vec3(.48,-.55,.6)),n)),4.);
      color*=.45+.87*light;
      color+=fill+.089*hue+(.55*gleam+.139*rim)*vec3(.76,.89,.96);
      ${detail.color??''}
    `,
  })
  const balls=s.group(to-from,material,new SphereGeometry(1,accent?28:landmarks?19:12,accent?20:landmarks?14:8))
  function mask(count:number,geometry:BufferGeometry) {
    if(focus){
      const {accent:main,bonded}=focus
      const flags=new InstancedBufferAttribute(new Float32Array(count*2),2)
      geometry.setAttribute('focal',flags)
      return (k:number,i:number,j=i)=>flags.setXY(k,main[i]&&main[j]?1:0,bonded.has(i)&&bonded.has(j)?1:0)
    }
    if(changes){
      const flags=new InstancedBufferAttribute(new Float32Array(2*count),2)
      geometry.setAttribute('delta',flags)
      const weight=(set:Set<number>|undefined,i:number,j:number)=>set?.has(i)&&set.has(j)?1:0
      return (k:number,i:number,j=i)=>flags.setXY(k,weight(changes.into,i,j),weight(changes.out,i,j))
    }
  }
  const atomsMask=mask(to-from,balls.mesh.geometry)
  root.add(balls.mesh)
  for(let i=from;i<to;i++){
    const p=positions[i],el=String(model.atoms[i][0])
    atomsMask?.(i-from,i)
    const r=bright(i)?radii[el]??.58:.464+.417*Math.min(1,p.length()*.069)
    balls.add(p.x,p.y,p.z,r,r,r,0,0,0,palette[i].getHex())
  }
  const edges=model.bonds.filter(([i,j])=>i>=from&&j>=from&&i<to&&j<to)
  const sticks=s.group(6*edges.length,material,new CylinderGeometry(1,1,1,accent?12:7))
  const bondsMask=mask(6*edges.length,sticks.mesh.geometry)
  root.add(sticks.mesh)
  const orientation=new Quaternion(),euler=new Euler(0,0,0,'ZXY')
  for(const [i,j,order] of edges){
    const a=positions[i],b=positions[j]
    const direction=b.clone().sub(a),length=direction.length()
    const main=bright(i)&&bright(j)
    const n=main?order:1
    direction.normalize()
    const side=forward.clone().cross(direction)
    if(side.lengthSq()<.012)side.crossVectors(up,direction)
    side.normalize()
    euler.setFromQuaternion(orientation.setFromUnitVectors(up,direction),'ZXY')
    const hydrogen=model.atoms[i][0]==='H'||model.atoms[j][0]==='H'
    const r=main?n===1?hydrogen?.09:.134:.066:.179
    for(let k=0;k<n;k++)for(const t of [.25,.75]){
      const p=a.clone().lerp(b,t).addScaledVector(side,(k-(n-1)/2)*.351)
      const color=palette[t<.5?i:j].clone().multiplyScalar(.79)
      bondsMask?.(sticks.mesh.count,i,j)
      sticks.add(p.x,p.y,p.z,r,length/2+.001,r,euler.x,euler.y,euler.z,color.getHex())
    }
  }
  return {root,material,balls:balls.mesh}
}

export function orientation(positions:Vector3[],landmarks?:number[]) {
  if(positions.length<2)return new Quaternion()
  let a=0,b=1
  for(let i=0;i<positions.length;i++)for(let j=0;j<i;j++)
    if(positions[i].distanceToSquared(positions[j])>positions[a].distanceToSquared(positions[b])){a=j;b=i}
  if(landmarks)[a,b]=landmarks
  const x=positions[b].clone().sub(positions[a]).normalize()
  const roll=new Quaternion().setFromUnitVectors(x,point(1))
  const projected=positions.map(p=>p.clone().sub(positions[a]).applyQuaternion(roll))
  const fixed=landmarks?.[2]!=null?projected[landmarks[2]]:undefined
  const mean=projected.reduce((p,q)=>p.add(q),point()).divideScalar(projected.length)
  let yz=0,gap=0
  for(const p of projected){
    const y=p.y-mean.y,z=p.z-mean.z
    yz+=y*z
    gap+=y*y-z*z
  }
  // Maximise the projected spread around the long axis unless the structure specifies an orientation.
  const angle=fixed?Math.atan2(fixed.z,fixed.y):.5*Math.atan2(2*yz,gap)
  return roll.premultiply(new Quaternion().setFromAxisAngle(point(1),-angle))
}
