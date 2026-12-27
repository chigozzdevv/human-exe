import { CatmullRomCurve3,Color,Group,Mesh,SphereGeometry,Vector3,type BufferGeometry } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { membrane } from '../micro/membrane.ts'
import { ease } from '../atlas/journey.ts'
import { bend } from './lumen.ts'
import { scatter } from './particles.ts'
import { taper } from './taper.ts'

const foot=(x:number,r:number,a:number)=>new Vector3(x,bend(x)+r*Math.cos(a),r*Math.sin(a))
const shift=(i:number)=>scatter(i)*2-1

function cell(bodies:BufferGeometry[],cores:BufferGeometry[],i:number,x:number,theta:number){
  const radius=76+37*scatter(i+871)
  const center=foot(x,radius,theta)
  const body=new SphereGeometry(1,14,9)
  body.scale(6.8+2.3*shift(i),6.2,6.81).translate(...center.toArray())
  bodies.push(body)
  cores.push(new SphereGeometry(4.6,9,7).translate(...center.toArray()))
  function process(v:Vector3[],r:number,steps:number){
    const path=new CatmullRomCurve3(v)
    path.arcLengthDivisions=steps*2
    bodies.push(taper(path,u=>r*(.43+.41*Math.exp(-6*u)+.29*u**5+.127*Math.cos(i+24*u)),steps,7))
    return path
  }
  for(let j=0;j<3;j++){
    const key=i*346+j
    const start=x+(j-1)*14+3*shift(key+17)
    const angle=theta+.22*shift(key)
    const tissue=new SphereGeometry(1,13,8)
    const positions=tissue.attributes.position
    const q=new Vector3()
    for(let k=0;k<positions.count;k++){
      q.fromBufferAttribute(positions,k)
      const phi=angle+.209*q.y+.022*Math.sin(5*q.x)
      const d=51.8+1.57*q.z+.25*Math.sin(11*q.y+4*q.x)
      q.copy(foot(start+8.3*q.x+.84*Math.cos(4*q.y),d,phi))
      positions.setXYZ(k,q.x,q.y,q.z)
    }
    tissue.computeVertexNormals()
    bodies.push(tissue)
    const path=process([center,
      foot(x+5*shift(key+18),radius*.77+11,theta+.08*shift(key+114)),
      foot(start+4*shift(key+22),radius*.28+37,angle+.16*shift(key+68)),
      foot(start,52.1,angle)],2.6,17)
    for(let k=1;k<4;k++){
      const anchor=path.getPoint(k*.204)
      const dir=shift(key*47+k)
      process([anchor,anchor.clone().add(new Vector3(4*dir,3*shift(key+k+29),3*dir)),
        foot(start+14*dir,61+11*k,theta+.4*dir)],.73,8)
    }
  }
  for(let j=0;j<6;j++){
    const sign=j%2===0?1:-1,key=33*i+j
    const d=16+11*scatter(key+47)
    const h=theta+.21*shift(key+4)
    const a=foot(x+sign*.68*d,radius+7*shift(key+1),h)
    const b=foot(x+sign*d,radius+17*shift(key+2),h+.11*shift(key+45))
    process([center,a,b,foot(x+sign*1.26*d,radius+19*shift(key+41),h+.28*shift(key+11))],1.7,13)
    process([a,a.clone().add(new Vector3(3,2,4)),foot(x+sign*d,radius+14*shift(key+9),h+.24*shift(key+2))],1,7)
  }
}

// These representative perivascular processes follow the outside of the arteriolar wall.
export function perivascular(){
  const bodies:BufferGeometry[]=[],cores:BufferGeometry[]=[]
  const group=new Group()
  const near={value:0},range={value:150}
  const base=new Color(0x101422)
  for(let i=0;i<19;i++)for(let j=0;j<3;j++){
    const k=3*i+j
    const x=(i-9)*41+shift(k+88)*6
    const a=3.36+1.36*j+.12*shift(31*k)
    cell(bodies,cores,k,x,a)
  }
  function bundle(pieces:BufferGeometry[],tint:number){
    for(const piece of pieces)piece.deleteAttribute('uv')
    const geometry=mergeGeometries(pieces)
    for(const piece of pieces)piece.dispose()
    const material=membrane(base,near,range,tint,.42,.44,.78,{
      color:`
        float fiber=fleck(1.52*P+.24*b);
        color*=.52+.34*fiber+.28*g;
        color+=vec3(.073,.13,.15)*rim;
      `,
      opacity:'opacity*smoothstep(.16,.52,(dz-near)/range)',
    })
    const mesh=new Mesh(geometry,material)
    mesh.renderOrder=-2
    group.add(mesh)
    return material
  }
  const body=bundle(bodies,0x43717e),nucleus=bundle(cores,0x9a627c)
  function update(distance:number,depth:number,window:number){
    near.value=distance-.39*depth
    range.value=depth
    const amount=window*ease(depth,65,149)
    group.visible=amount>.006
    body.uniforms.opacity.value=.19*amount
    nucleus.uniforms.opacity.value=.36*amount
  }
  return {group,update}
}
