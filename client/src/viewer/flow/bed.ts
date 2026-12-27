import { BackSide,Color,FrontSide,Group,InstancedMesh,Matrix4,Mesh,Object3D,Vector3,type PerspectiveCamera,type WebGLRenderer } from 'three'
import type { Transport } from '../../simulation/transport.ts'
import { ease } from '../atlas/journey.ts'
import { membrane } from '../micro/membrane.ts'
import { corpuscles } from '../micro/corpuscle.ts'
import type { Specimen } from '../micro/specimen.ts'
import { slide } from '../micro/slide.ts'
import { erythrocyte } from './erythrocyte.ts'
import type { cerebral } from './cerebral.ts'
import type { Descent } from './descent.ts'
import { signals,corticalFlow } from './exchange.ts'
import { fraction,particles,scatter,seed } from './particles.ts'

type Head=ReturnType<typeof cerebral>
const red=0xa62736

export function bed(head:Head,neuron?:Specimen){
  const {sampled,route,stem}=head
  if(!sampled||!route.projection)throw Error('Missing capillary registration')
  const channel=sampled,projection=route.projection
  const series=slide(0x190f1b),blood=corpuscles(series,sampled)
  const root=new Group(),close=new Group()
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
      opacity:front?'weight*(.123+.61*rim+.135*wall)*(1.-.13*tintBed.y)*(P.x<390.?coat:1.)':'weight',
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
  const particlesInBed=particles(700,false)
  const cell=erythrocyte(13)
  const paint=membrane(base,near,range,red,.175,1,1.49,{local:true})
  const streams=stem.lines.map((line,i)=>{
    const count=Math.ceil(11+line.duration*Math.sqrt(line.fraction)*8)
    return {line,count,start:scatter(i+48)}
  })
  const fleet=new InstancedMesh(cell,paint,streams.reduce((sum,s)=>sum+s.count,0))
  fleet.frustumCulled=false
  fleet.setColorAt(0,new Color())
  const o=new Object3D(),pigment=new Color(),axis=new Vector3()
  const up=new Vector3(0,1,0),p=new Vector3(),q=new Vector3()
  const micro=route.capillary[40].v
  front.renderOrder=1
  back.renderOrder=-1
  root.add(back,front,fleet,close,particlesInBed.points)
  function refresh(renderer:WebGLRenderer,camera:PerspectiveCamera,pose:Descent,clock:number,input:Transport){
    const focus=pose.center
    const distance=camera.position.distanceTo(focus)
    const inverse=camera.quaternion.clone().invert()
    near.value=distance-.23*pose.span
    range.value=pose.span
    coat.value=pose.opening
    section.value=pose.detail
    for(const mesh of context)mesh.visible=pose.span<540
    const signal=signals(input)
    const dust=particlesInBed
    dust.begin(renderer.domElement.height,renderer.getPixelRatio(),4.1,21)
    let n=0
    for(const [j,{line,count,start}] of streams.entries()){
      for(let k=0;k<count;k++){
        const i=800*j+k
        const t=fraction((k+start+.45*seed(41*i))/count+clock/line.duration)
        const r=line.sample(t,p)
        if(p.x<389||p.distanceToSquared(focus)>16*pose.span**2)continue
        if(pose.detail>.2&&q.copy(focus).sub(p).applyQuaternion(inverse).z<-(.54+1-pose.detail)*pose.span)continue
        const d=p.distanceToSquared(micro)
        if(d<420)continue
        const ratio=Math.min(.94,r*.197)
        const width=ratio*(.9+.11*seed(27*i))
        const tilt=ease(r,3,10)
        const delta=r>6?Math.sqrt(scatter(i+5))*(r-5.2)*.68:0
        const angle=9.03*i+clock*.49
        line.sample(Math.max(0,t-.0001),q)
        line.sample(Math.min(1,t+.0001),axis)
        axis.sub(q).normalize()
        q.set(0,Math.cos(angle),Math.sin(angle))
        q.addScaledVector(axis,-q.dot(axis))
        p.addScaledVector(q,delta)
        if((k+j)%3===1){
          const violet=i%4===0
          const strength=violet?signal.product:signal.strength
          dust.add(p,Math.min(4.7,1.54*r),strength*(.64+.34*seed(i)),Number(violet))
        }
        o.position.copy(p)
        o.quaternion.setFromUnitVectors(up,axis)
        o.rotateX(tilt*Math.sin(angle)*1.62)
        o.rotateY(1.51*i+clock*.31)
        o.scale.set(width,1.29-.48*tilt,width)
        o.updateMatrix()
        fleet.setMatrixAt(n,o.matrix)
        fleet.setColorAt(n++,pigment.setHex(0xfff4ea).multiplyScalar(.71+.43*seed(5*i)))
      }
    }
    fleet.count=n
    fleet.instanceMatrix.needsUpdate=true
    if(fleet.instanceColor)fleet.instanceColor.needsUpdate=true
    blood.update(clock)
    const reveal=ease(68-pose.span,0,40)
    corticalFlow(channel,clock,signal,(v,d,a,k)=>{
      p.copy(v).applyMatrix4(projection)
      dust.add(p,.25*d,a*reveal,k)
    })
    dust.end()
  }
  function dispose(){
    root.removeFromParent()
    for(const m of [front,back])m.material.dispose()
    paint.dispose()
    series.dispose()
    fleet.dispose()
    cell.dispose()
    particlesInBed.dispose()
  }
  return {head,root,refresh,dispose}
}
