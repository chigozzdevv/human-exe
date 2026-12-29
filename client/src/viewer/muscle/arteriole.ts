import { BufferGeometry,Object3D,SphereGeometry,Vector3,type WebGLRenderer,type WebGLRenderTarget } from 'three'
import { splitLimb } from '../../simulation/limb.ts'
import type { Medicine } from '../../simulation/medicine/index.ts'
import type { Vitals } from '../../simulation/vitals.ts'
import { ease } from '../atlas/journey.ts'
import { redCells } from '../flow/cells.ts'
import { density,particles,scatter,seed,suspension } from '../flow/particles.ts'
import { mixture } from '../flow/markers.ts'
import { localCamera,type Mount } from '../micro/registration.ts'
import { slide,type Slide } from '../micro/slide.ts'
import { muscleScale,resistanceRadius,resistanceSpan } from './connection.ts'
import { adventitia,layers,localBed } from './layers.ts'
import type { Resistance } from './resistance.ts'
import { traffic } from './transit.ts'

function surround(s:Slide){
  const coat=s.membrane(0x832f39,.38,1,.152,{
    color:`
      float phase=P.x*2.64+2.*a+.11*P.y;
      float striation=sin(phase)*(1.-smoothstep(1.25,3.1,fwidth(phase)));
      float fiber=fleck(P*vec3(.038,.92,.77));
      float strand=fleck(P*vec3(.007,.063,.052));
      float seam=smoothstep(.74,.97,abs(N.y));
      color*=.29+.34*fiber+.097*striation+.34*strand;
      color+=vec3(.089,.041,.047)*seam*strand;
      color*=.53+.47*smoothstep(26.,102.,abs(P.y)+19.*strand);
    `,
  })
  const rows=179
  const tissue=s.group(2*rows,coat,new SphereGeometry(1,16,12))
  for(let j=0;j<rows*2;j++){
    const row=j%rows-(rows-1)/2
    const group=Math.floor(row/9)
    const y=row*43+13*seed(j)+12*Math.sin(group*2)
    const z=-87-52*Math.floor(j/rows)-19*scatter(group+708)-11*scatter(j)
    const thickness=23+6*seed(6*j)
    const tilt=.008*Math.sin(group)+.003*(scatter(j)-.5)
    tissue.add(186*scatter(j+11),y,z,6720,thickness,23,0,.006*(seed(j)-.5),tilt)
  }
  const mural=s.membrane(0xa34f4d,.48,1,.62,{
    common:'varying float phase;',
    attributes:'attribute float flowPhase;attribute vec3 coat;',
    vertex:'phase=flowPhase;p.xyz+=coat;',
    color:adventitia+`
      color*=mix(vec3(1.),vec3(.48,.81,1.56),smoothstep(.32,.68,phase));
    `,
  })
  const bed=s.put(new BufferGeometry(),mural,true)
  bed.visible=false
  return {
    set(field:Resistance){
      bed.geometry.dispose()
      bed.geometry=localBed(field.source,field.supply)
    },
    show(span:number){bed.visible=span>151},
    dispose(){bed.geometry.dispose()},
  }
}

export function wallTransit(supply:Resistance['supply']){
  const travel=traffic(supply)
  const frame=supply.afferent.segment.local.clone().multiply(supply.frame)
  const tangent=new Vector3()
  const slots=Array.from({length:1200},()=>({p:new Vector3(),index:0,priority:0,show:true}))
  const row:typeof slots=[]
  function population(at:number,delta:number){
    row.length=0
    for(let i=0;i<travel.cells.length;i++){
      const t=travel.position(i,at)
      if(t>=0||t<-.56)continue
      const cell=slots[row.length]
      if(!cell)throw Error('Overfull arteriole')
      if(!travel.local(i,t,cell.p,tangent))continue
      cell.p.applyMatrix4(frame)
      if(Math.abs(cell.p.x)>resistanceSpan*.5)continue
      cell.index=i
      cell.priority=seed(i)
      cell.show=true
      row.push(cell)
    }
    row.sort((a,b)=>a.p.x-b.p.x)
    // A fixed priority keeps representative cells separated without changing the flow clock on replay.
    for(let j=0;j<row.length;j++){
      const a=row[j]
      for(let k=j+1;k<row.length&&row[k].p.x-a.p.x<8.76;k++){
        const b=row[k]
        if(a.p.distanceToSquared(b.p)<8.76**2)(a.priority<b.priority?b:a).show=false
      }
      const x=Math.abs(a.p.x),local=delta*(1-ease(x,129,321))
      const scale=Math.sqrt(1+local/(resistanceRadius**2))
      a.p.y*=scale
      a.p.z*=scale
    }
    return row
  }
  return {supply,travel,population}
}

export function arteriole(){
  const s=slide(0x1a0913,true,.64)
  const lens=localCamera(muscleScale,true)
  const shape=layers(s)
  const context=surround(s)
  const cells=redCells(1200,true),dye=suspension(1200)
  const accent=particles(1,false)
  const cursor=new Object3D(),p=new Vector3()
  s.scene.add(cells.mesh,dye.points,accent.points)
  accent.points.renderOrder=14
  let channel:ReturnType<typeof wallTransit>|undefined
  function draw(renderer:WebGLRenderer,out:WebGLRenderTarget|null,mount:Mount,
    field:Resistance,m:Medicine,vital:Vitals){
    const {segment,delta,supply,opening}=field
    const {camera,distance,span}=lens.align(mount.camera,segment,mount.motion)
    shape(delta,opening,span)
    if(channel?.supply!==supply){
      context.set(field)
      channel=wallTransit(supply)
    }
    context.show(Math.max(camera.right-camera.left,span))
    const {travel,population}=channel
    const state=splitLimb(supply,vital)
    const at=travel.clock(state)
    const signal=mixture(m,supply.supply.branch.index,supply.supply.t)
    cells.mesh.count=0
    dye.begin(renderer.domElement.height,renderer.getPixelRatio(),0,23)
    for(const {index:i,p:position,show} of population(at,delta)){
      p.copy(position)
      if(show){
        const t=travel.position(i,at)
        const j=cells.mesh.count++
        cursor.position.copy(p)
        cursor.rotation.set(3*seed(i)+.21*t,i*.449+t,2*scatter(i)+1.6*t)
        cursor.updateMatrix()
        cells.mesh.setMatrixAt(j,cursor.matrix)
        cells.set(j,resistanceRadius,0,1)
      }
      p.x+=4.21
      const a=6.28*seed(i)
      p.y+=1.67*Math.sin(a)
      p.z+=1.67*Math.cos(a)
      dye.add(p,3.63,density(signal.strength,i),Number(scatter(i+571)<signal.fraction))
    }
    cells.upload()
    dye.end()
    accent.begin(renderer.domElement.height,renderer.getPixelRatio(),7.5,38)
    if(field.marker)accent.add(field.marker,.048*span,field.strength)
    accent.end()
    const fieldDepth=Math.max(9,span)
    s.mounted(renderer,out,camera,distance-.38*fieldDepth,fieldDepth)
  }
  return {scene:s.scene,camera:s.camera,draw,dispose(){
    dye.dispose()
    accent.dispose()
    cells.mesh.material.dispose()
    cells.mesh.geometry.dispose()
    context.dispose()
    channel=undefined
    s.dispose()
  }}
}
