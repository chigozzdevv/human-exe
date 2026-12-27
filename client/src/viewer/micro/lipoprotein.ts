import { SphereGeometry,type WebGLRenderer,type WebGLRenderTarget } from 'three'
import type { Frame } from '#player'
import backbone from '../../../../data/parameters/lipoprotein.json' with {type:'json'}
import { scatter } from '../flow/particles.ts'
import { point,slide } from './slide.ts'
import { ease } from '../atlas/journey.ts'

export function lipoprotein(){
  const s=slide(0x090e1c)
  const surface=s.membrane(0x3489a7,.49,1,.47)
  const path=backbone.trace.map(p=>point(...p))
  s.line(path,2.45,surface,path.length,9)
  const region=()=>s.membrane(0xffffff,.23,1,.23,{
    common:'uniform vec3 facing;uniform float angle;',
    fragment:'if(dot(P,facing)>angle && P.x>0. && P.y>-.13*P.x)discard;',
  })
  const coat=region(),cargo=region()
  const limit={value:226},facing={value:point()}
  for(const m of [coat,cargo]){
    m.uniforms.facing=facing
    m.uniforms.angle=limit
  }
  const size=backbone.radius-10.8
  const count=1720
  const heads=s.group(count,coat,new SphereGeometry(1,9,7))
  const bases=s.group(count,cargo,new SphereGeometry(1,8,5))
  const core=s.group(1540,cargo,new SphereGeometry(1,8,6))
  const p=point()
  function polar(i:number,count:number,scale:number){
    const change=.63*Math.sin(i*.31)+.23*Math.cos(i*.43)
    return p.setFromSphericalCoords(scale+change,Math.acos(1-2*(i+.5)/count),2.399963*i)
  }
  for(let i=0;i<count;i++) {
    polar(i,count,size)
    const x=scatter(i)
    heads.add(p.x,p.y,p.z,3.72,4.02,3.98,0,0,0,x<.162?0xa55d55:x<.52?0xf7c36e:0xe39052)
    p.multiplyScalar(.911)
    bases.add(p.x,p.y,p.z,4.26,5.1,4.4,0,0,0,0xbb5d40)
  }
  for(let i=0;i<1500;i++){
    const j=1+Math.floor(7*Math.cbrt(i/1500))
    const r=j*8.79
    p.setFromSphericalCoords(r,Math.acos(2*scatter(i+2)-1),2.3999*i)
    core.add(p.x,p.y,p.z,5.36,7.17,4.8,i*.73,i*.27,i*.14,scatter(i)<.6?0xffd577:0xd89934)
  }
  function draw(renderer:WebGLRenderer,out:WebGLRenderTarget|null,frame:Frame,phase:number) {
    const close=ease(phase,.1,.52)*(1-ease(phase,.71,1))
    const yaw=(phase-.5)*1.31,pitch=.19-.26*phase
    facing.value.setFromSphericalCoords(1,Math.PI/2-pitch-frame.pose.pitch,yaw+frame.pose.yaw)
    limit.value=133-179*close
    s.render(renderer,out,frame,p.set(24*close,14*close,0),346-134*close,yaw,pitch)
  }
  return {draw,dispose:s.dispose}
}
