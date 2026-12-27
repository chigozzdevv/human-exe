import { BufferGeometry,Float32BufferAttribute,SphereGeometry,type OrthographicCamera } from 'three'
import layout from '../../../../data/parameters/gland.json' with {type:'json'}
import { ease } from '../atlas/journey.ts'
import { scatter,seed } from '../flow/particles.ts'
import type { Slide } from '../micro/slide.ts'
import { stroma } from './stroma.ts'
import { channel } from './site.ts'

const tau=2*Math.PI
const base=layout.baseUm
const mouth=(y:number)=>8*ease(y,-layout.pitUm-40,-layout.pitUm+28)+5*ease(y,-94,0)

function column(sides:number,rows:number){
  const vertices:number[]=[],index:number[]=[],grid:number[]=[]
  function ring(y:number,r:number,face:number){
    const p=channel(y)
    const row=vertices.length/3
    for(let i=0;i<=sides;i++){
      const a=i*tau/sides
      const t=(y+layout.depthUm)/12.8
      const h=t+.116*Math.cos(a*3+t*1.2)
      const z=10*i/sides+.152*Math.sin(t*.92+2*a)
      const ripple=.69*Math.sin(a*3+y*.124)+.32*Math.sin(a*5+y*.27)
      const edge=(.47+.53*Math.cos(tau*h))*(.48+.52*Math.cos(tau*z))
      const d=r+Math.min(1,.38*r)*(ripple+edge*.69*face)
      vertices.push(p.x+d*Math.cos(a),y,p.z+d*Math.sin(a))
      grid.push(h,z,face)
      if(row&&i){
        const id=row+i,prev=id-sides-1
        index.push(prev-1,id-1,id,id,prev,prev-1)
      }
    }
  }
  for(let i=0;i<8;i++) {
    const t=Math.PI*.5*i/8
    ring(-base+22*(1-Math.cos(t)),22.86*Math.sin(t),1)
  }
  for(let i=0;i<=rows;i++){
    const y=22-base+(base-34)*i/rows
    ring(y,22.86+mouth(y),1)
  }
  for(let j=1;j<13;j++){
    const angle=Math.PI*j/12
    ring(-12+9*Math.sin(angle),16.18+mouth(-12)+6.68*Math.cos(angle),Math.cos(angle))
  }
  for(let i=1;i<=rows;i++){
    const y=-12-(base-34)*i/rows
    ring(y,9.5+mouth(y),-1)
  }
  for(let i=1;i<=8;i++){
    const t=Math.PI*.5*i/8
    ring(22-base-9.2*Math.sin(t),9.5*Math.cos(t),-1)
  }
  const g=new BufferGeometry()
  g.setAttribute('position',new Float32BufferAttribute(vertices,3))
  g.setAttribute('cell',new Float32BufferAttribute(grid,3))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}

const texture={
  common:'varying vec3 band;uniform float opening;',
  attributes:'attribute vec3 cell;',
  vertex:'band=cell;',
  fragment:`
    vec2 at=fract(band.xy+.5)-.5;
    float seal=smoothstep(.303,.51,max(abs(at.x),abs(at.y)));
    float granular=.5+.5*cos(5.*band.x+sin(7.1*band.y)+5.*floor(band.y+.5));
    float open=opening*smoothstep(-6.,13.,P.z);
    float neck=smoothstep(-258.,-121.,P.y);
  `,
  color:`
    color*=.86+.32*granular-.29*seal;
    color+=vec3(.16,.049,.013)*max(0.,-band.z);
    color+=vec3(.08,.098,.065)*neck;
    color+=vec3(.042,.066,.065)*seal*(.39+.91*g);
    float nucleus=1.-smoothstep(.11,.269,length(at-vec2(-.014,.053)));
    color=mix(color,vec3(.17,.018,.057)*(.59+b),nucleus*.47);
  `,
}

export function fundus(s:Slide){
  const shell=s.membrane(0xd57661,.44,.89,.58,{
    ...texture,opacity:'opacity*(1.-open*.98)*(.83+.17*rim)',
  })
  const center=s.put(column(60,286),shell)
  center.renderOrder=-2
  const neighbors=s.membrane(0x9e504d,.47,.86,.39,{
    ...texture,opacity:'opacity*(1.-smoothstep(365.,740.,length(P.xz)))*(.88+.31*rim)',
  })
  const opening={value:0}
  neighbors.uniforms.opening=shell.uniforms.opening=opening
  const start=column(24,92)
  const background:typeof center[]=[]
  for(let x=-8;x<=8;x++)for(let j=0;j<3;j++){
    if(j===0&&x===0)continue
    const k=(x+8)*4+j
    const adjacent=s.put(start,neighbors)
    adjacent.position.set((x+.37*(j%2))*93+9*seed(k),10*(.5-scatter(k)),-(j*79+59+16*scatter(k+31)))
    adjacent.scale.set(.84+scatter(k+64)*.24,.91+scatter(k+51)*.17,.82+.21*scatter(k+48))
    adjacent.rotation.y=seed(k+5)*6.28
    adjacent.renderOrder=-4-j
    background.push(adjacent)
  }
  const core=s.group(550,s.membrane(0x762038,.38,1,.88),new SphereGeometry(1,10,8))
  for(let j=-26;j<24;j++){
    const y=12.8*j-layout.depthUm
    if(y<23-base)continue
    for(let i=0;i<10;i++){
      const k=10*(j+26)+i
      const p=channel(y)
      const a=i*tau/10+.074*Math.sin(j*.94)
      const r=17.5+mouth(y)
      core.add(p.x+r*Math.cos(a),y,p.z+r*Math.sin(a),2.63,3.25,3.14,.18*seed(k),-a,.28*scatter(k))
    }
  }
  const surround=stroma(s)
  return (span:number,camera:OrthographicCamera,distance:number)=>{
    center.visible=span<16800
    opening.value=1-ease(span,82,378)
    core.mesh.visible=span<1540&&span>126
    for(const obj of background)obj.visible=span>69&&span<8090
    shell.uniforms.opacity.value=.94*(1-ease(span,3200,16100))
    neighbors.uniforms.opacity.value=.91*ease(span,70,154)*(1-ease(span,2400,8000))
    surround(span,camera,distance)
  }
}
