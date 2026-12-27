import { Euler, Quaternion, SphereGeometry, Vector3 } from 'three'
import { scatter } from '../flow/particles.ts'
import type { Slide } from './slide.ts'

const segments=[[8,32],[43,66],[78,100],[121,143],[174,198],[235,258],[267,290]]

export function receptorFrame(backbone:number[][],align:Quaternion) {
  const positions=new Map(backbone.map(([i,...xyz])=>[i,new Vector3(...xyz).applyQuaternion(align)]))
  const outside=new Vector3(),inside=new Vector3()
  for(const [i,[a,b]] of segments.entries()) {
    const first=positions.get(i%2?b:a),last=positions.get(i%2?a:b)
    if(!first||!last)throw Error('Incomplete A₂A helix')
    outside.add(first)
    inside.add(last)
  }
  outside.divideScalar(segments.length)
  inside.divideScalar(segments.length)
  const y=outside.clone().sub(inside).normalize()
  const x=new Vector3(y.y,-y.x,0).normalize()
  const z=new Vector3().crossVectors(x,y)
  const center=outside.clone().lerp(inside,.5)
  return {positions,center,x,y,z,outside,inside}
}

export function leaflet(s:Slide,backbone:number[][],align:Quaternion) {
  const {center,x,y,z}=receptorFrame(backbone,align)
  const eye=new Vector3(),expose={value:0},clock={value:0}
  const coating=s.membrane(0xffffff,.09,1,.49,{
    common:`uniform vec3 eye; uniform float expose,clock; varying float occlusion;`,
    vertex:`
      vec3 rest=instanceMatrix[3].xyz;
      float lateral=dot(eye,rest);
      p.xyz+=vec3(.14,.17,.12)*sin(1.64*clock+.27*rest.y+.071*rest.x+.16*rest.z);
      occlusion=lateral-(7.5-9.*expose);
    `,
    fragment:`if(occlusion>0.)discard;`,
    color:`
      float flake=fleck(.21*P);
      color*=.74+.42*flake;
      color+=hue*(.16*rim+.094*light);
    `,
  })
  coating.uniforms.eye={value:eye}
  coating.uniforms.expose=expose
  coating.uniforms.clock=clock
  const heads=s.group(2800,coating,new SphereGeometry(1,13,9))
  const phosphate=s.group(2800,coating,new SphereGeometry(1,9,7))
  const tails=s.group(11200,coating,new SphereGeometry(1,7,5))
  const turn=new Euler(),q=new Quaternion()
  const p=new Vector3(),d=new Vector3(),up=new Vector3(0,1,0)
  function chain(a:Vector3,b:Vector3,tint:number) {
    d.subVectors(b,a)
    const height=d.length()/2+.73
    turn.setFromQuaternion(q.setFromUnitVectors(up,d.normalize()),'ZXY')
    d.lerpVectors(a,b,.5)
    tails.add(d.x,d.y,d.z,1.15,height,1.17,turn.x,turn.y,turn.z,tint)
  }
  for(const sign of [-1,1]){
    for(let row=-13;row<=13;row++)for(let col=-25;col<=25;col++){
      const k=(row+22)*55+col+sign*1931
      const u=(col+(row&1)*.5)*5.77+1.18*(scatter(k)-.5)
      const v=row*5+1.13*(scatter(k*56)-.5)
      const r=Math.hypot(u,v)
      if(r<19.9||r>137)continue
      const h=sign*(16.18+.68*scatter(k+27)+.4*Math.sin(.41*u+.38*v))
        +1.23*Math.cos(u*.091+v*.064)+1.79*Math.cos(.049*u-v*.113)
      p.copy(center).addScaledVector(x,u).addScaledVector(z,v).addScaledVector(y,h)
      const light=scatter(k+17)
      const tint=light<.24?0x934252:light>.73?0xcb766b:0xaa5452
      const head=p.clone().addScaledVector(y,sign*1.73).addScaledVector(x,.71)
      heads.add(head.x,head.y,head.z,2.48,2.14,2.45,k,.36*k,1.73*k,tint)
      phosphate.add(p.x,p.y,p.z,1.95,1.71,2.01,k,2.71*k,.43*k,0xe49868)
      for(const offset of [-1,1]){
        const a=p.clone().addScaledVector(x,1.16*offset).addScaledVector(y,-sign*1.06)
        const b=a.clone().addScaledVector(y,-sign*6.47).addScaledVector(z,(scatter(k*17+offset)-.5)*1.26)
        const end=b.clone().addScaledVector(y,-sign*6.94).addScaledVector(z,offset*1.24)
        chain(a,b,offset>0?0xb06b51:0x8d5946)
        chain(b,end,offset>0?0x8a4c36:0x764433)
      }
    }
  }
  function update(view:Vector3,cut:number,t:number){
    eye.copy(view)
    expose.value=cut
    clock.value=t
    heads.mesh.visible=phosphate.mesh.visible=tails.mesh.visible=cut<.96
  }
  return {update}
}
