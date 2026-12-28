import { BackSide,Color,FrontSide,Group,InstancedMesh,Matrix4,Mesh,Object3D,Vector3,type PerspectiveCamera,type WebGLRenderer } from 'three'
import type { Transport } from '../../simulation/transport.ts'
import { ease } from '../atlas/journey.ts'
import { membrane } from '../micro/membrane.ts'
import { corpuscles } from '../micro/corpuscle.ts'
import type { Specimen } from '../micro/specimen.ts'
import { slide } from '../micro/slide.ts'
import { erythrocyte,cellPaint } from './erythrocyte.ts'
import type { cerebral } from './cerebral.ts'
import type { Descent } from './descent.ts'
import { signals,barrierFlow } from './exchange.ts'
import { field } from './scan.ts'
import { soluteIndex,soluteFade,soluteDepth } from './transit.ts'
import { suspension,seed,sampleSolute } from './particles.ts'

type Head=ReturnType<typeof cerebral>
type Focus=Pick<Descent,'center'|'span'|'detail'|'opening'>

export function bed(head:Head,neuron?:Specimen){
  const {sampled,route,stem}=head
  if(!sampled||!route.projection)throw Error('Missing capillary registration')
  const channel=sampled,projection=route.projection
  const series=slide(0x190f1b),blood=corpuscles(series,sampled)
  const root=new Group(),close=new Group()
  const tissue=neuron?.volume&&field(neuron.volume,projection)
  if(tissue)root.add(tissue.mesh)
  const context:Mesh[]=[]
  if(neuron){
    for(const [base,tint]of [[neuron.full,0xc58163],[neuron.layers.get('astrocytes')!,0x40868f],
      [neuron.layers.get('axons')!,0x486978],[neuron.layers.get('dendrites')!,0x886f91]] as const){
      const opacity=base===neuron.full?.68:.51
      const tissue=series.membrane(tint,.44,opacity,2.65,{
        fragment:'float depth=(dz-near)/range; if(depth<.41)discard;',
        opacity:'opacity*smoothstep(.41,.56,depth)',
      })
      context.push(series.put(base,tissue,true))
    }
  }
  close.add(...series.scene.children)
  close.matrixAutoUpdate=false
  close.matrix.copy(projection)
  close.matrixWorldNeedsUpdate=true
  const {near,range}=series
  const base=new Color(0x100f1b)
  const local=route.world.clone().invert().multiply(new Matrix4().makeScale(1e-6,1e-6,1e-6))
  const coat={value:0},section={value:0}
  function wall(front:boolean) {
    const material=membrane(base,near,range,front?0xcc5261:0x7f2534,.32,front?.52:1,.32,{
      common:'varying vec2 tintBed; uniform float coat,section;',
      attributes:'attribute vec4 blood; uniform mat4 local;',
      vertex:'tintBed=blood.zy; p=local*p; n=mat3(local)*n;',
      fragment:`
        if(P.x<390. && coat<.001)discard;
        float weight=mix(1.,smoothstep(-.53,.01,(dz-near)/range),section);
        if(weight<.013)discard;
      `,
      color:`
        float grain=fleck(P*1.3);
        float strand=.5+.5*cos(.53*P.x+1.41*P.y+4.*a);
        float wall=1.-smoothstep(.012,.083,abs(a-.519));
        color=mix(color*vec3(.38,.78,1.46)+vec3(.028,.058,.21),color,tintBed.x);
        float edge=pow(1.-abs(normalize(N).z),1.53);
        float cell=fleck(.053*P+.25*b);
        float depth=1.-smoothstep(.17,.91,abs(dz-near-.23*range)/range);
        color*=(.38+.24*grain+.19*strand+.22*wall+.21*cell)*(.67+.33*depth);
        color+=vec3(.051,.019,.02)*(1.-edge)+vec3(.19,.093,.091)*edge;
        color+=vec3(.37,.18,.13)*highlight(normalize(N))*depth;
      `,
      opacity:front?'weight*(.123+.61*rim+.135*wall)*(1.-.13*tintBed.y)*mix(coat,1.,smoothstep(355.,399.,P.x))':'weight',
    })
    material.transparent=true
    material.side=front?FrontSide:BackSide
    material.uniforms.local={value:local}
    material.uniforms.coat=coat
    material.uniforms.section=section
    const mesh=new Mesh(head.micro.geometry,material)
    mesh.frustumCulled=false
    return mesh
  }
  const front=wall(true),back=wall(false)
  const dust=suspension(stem.transit.capacity('plasma',4)+128)
  const cell=erythrocyte(21)
  const paint=cellPaint(new Color(0x49131b),near,range)
  const fleet=new InstancedMesh(cell,paint,stem.transit.capacity('cell',1))
  fleet.frustumCulled=false
  fleet.setColorAt(0,new Color())
  const o=new Object3D(),pigment=new Color()
  const up=new Vector3(0,1,0),p=new Vector3(),q=new Vector3()
  front.renderOrder=1
  back.renderOrder=-1
  root.add(back,front,fleet,close,dust.points)
  function refresh(renderer:WebGLRenderer,camera:PerspectiveCamera,pose:Focus,clock:number,input?:Transport){
    const {center:focus,opening,detail,span}=pose
    const distance=camera.position.distanceTo(focus)
    const inverse=camera.quaternion.clone().invert()
    near.value=distance-.23*span
    range.value=span
    coat.value=opening
    section.value=detail
    tissue?.align(focus,span,1)
    front.visible=back.visible=opening>0
    close.visible=opening>0&&focus.distanceToSquared(route.capillary[40].v)<16*span**2
    for(const mesh of context)mesh.visible=span<540
    const reach=span*Math.max(3.6,camera.aspect*2)
    function sectioned(pos:Vector3){
      if(opening===0&&Math.abs(pos.x)>386)return true
      return detail>.2&&q.copy(focus).sub(pos).applyQuaternion(inverse).z<-(.54+1-detail)*span
    }
    let n=0
    stem.transit.each('cell',clock,(v,axis,r,i,measured)=>{
      if(measured||sectioned(v))return
      const ratio=Math.min(1,r*.193)
      const tilt=ease(r,3,10)
      const width=ratio*(.936+.089*seed(27*i))
      const angle=9.03*i+clock*.49
      const wobble=.045*tilt*Math.sin(1.08*clock+i*17.5)
      o.position.copy(v)
      o.quaternion.setFromUnitVectors(up,axis)
      o.rotateX(tilt*Math.sin(angle)*1.62)
      o.rotateY(1.51*i+clock*.31)
      o.rotateZ(tilt*(i*1.76+clock*.29))
      o.scale.set(width*(1+wobble),1.45-.49*tilt,width*(1-wobble))
      o.updateMatrix()
      fleet.setMatrixAt(n,o.matrix)
      fleet.setColorAt(n++,pigment.setHex(0xfff4ea).multiplyScalar(.74+.37*seed(5*i)))
    },1,focus,reach)
    fleet.boundingSphere=null
    fleet.count=n
    fleet.instanceMatrix.needsUpdate=true
    if(fleet.instanceColor)fleet.instanceColor.needsUpdate=true
    if(close.visible)blood.update(clock)
    const reveal=1-ease(span,28,68)
    dust.begin(renderer.domElement.height,renderer.getPixelRatio(),0,24)
    if(input){
      const signal=signals(input)
      stem.transit.each('plasma',clock,(v,_,r,i,measured,index,__,opacity)=>{
        if(sectioned(v))return
        const {weight:strength,violet}=sampleSolute(signal.strength,signal.product,soluteIndex(i,index))
        const thin=Math.floor(i/2)%4===0
        const density=thin?1:measured?reveal:0
        const local=measured?soluteFade(soluteDepth(index,clock)):.65+.35*seed(i)
        const weight=density*local*opacity
        const diameter=measured?.23*.784:Math.min(3.42,.49*r)
        dust.add(v,diameter,strength*weight,Number(violet))
      },reveal>0?1:4,focus,reach)
      if(reveal>0)barrierFlow(channel,clock,signal,(v,d,a,k)=>{
        p.copy(v).applyMatrix4(projection)
        dust.add(p,.23*d,a*reveal,k)
      })
    }
    dust.end()
  }
  function dispose(){
    root.removeFromParent()
    for(const m of [front,back])m.material.dispose()
    paint.dispose()
    series.dispose()
    fleet.dispose()
    cell.dispose()
    dust.dispose()
    tissue?.dispose()
  }
  return {head,root,refresh,dispose,fleet}
}
