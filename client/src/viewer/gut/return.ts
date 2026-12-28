import {
  BufferGeometry,Float32BufferAttribute,Mesh,ShaderMaterial,Vector3,
  type Scene,
} from 'three'
import { ease } from '../atlas/journey.ts'
import { density,fraction,scatter,seed } from '../flow/particles.ts'
import type { VascularModel } from '../flow/routes.ts'
import { joinWalls } from '../flow/seam.ts'
import { taper } from '../flow/taper.ts'
import { collection } from '../lymph/entry.ts'
import { noise } from '../texture.ts'
import type { Transport } from '../../simulation/transport.ts'
import { front,type Digestive } from './trace.ts'
import type { registerVillus } from './site.ts'

type Port=ReturnType<typeof registerVillus>

export function mesentery(model:VascularModel,tap:Port){
  const g=model.fluid.geometry
  const v=g.attributes.position,index=g.index!
  const points:number[]=[],faces:number[]=[]
  const ids=new Map<number,number>()
  const center=tap.vein.stations[0].p
  const p=new Vector3()
  for(const [i,branch]of model.labels.entries()){
    if(branch!==tap.vein.index&&branch!==tap.supply.index)continue
    const j=i*3
    if(p.fromBufferAttribute(v,index.getX(j)).distanceToSquared(center)>.016**2)continue
    for(let k=j;k<j+3;k++){
      const old=index.getX(k)
      let n=ids.get(old)
      if(n==null){
        n=ids.size
        ids.set(old,n)
        p.fromBufferAttribute(v,old).applyMatrix4(tap.local).toArray(points,n*3)
      }
      faces.push(n)
    }
  }
  const result=new BufferGeometry()
  result.setAttribute('position',new Float32BufferAttribute(points,3))
  result.setIndex(faces)
  result.computeVertexNormals()
  return result
}

export function vesselWall(scene:Scene,surface:BufferGeometry,attachment:import('../micro/registration.ts').Attachment){
  const strength={value:0},tracer={value:0}
  const shell=new ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{strength,tracer,...attachment.uniforms},
    vertexShader:`
      ${attachment.common}
      varying vec3 N,P;
      void main(){
        P=position;
        N=normalMatrix*normal;
        vec4 p=vec4(P,1.);
        ${attachment.vertex}
        gl_Position=projectionMatrix*modelViewMatrix*p;
      }`,
    fragmentShader:noise+`
      varying vec3 N,P;
      uniform float strength,tracer;
      void main(){
        vec3 n=normalize(N);
        float a=fleck(P*.0034),f=fleck(P*.044);
        float wall=abs(fleck(P*.0096+.44*a)-.5);
        float seam=1.-smoothstep(.01,.049,wall);
        n=gradient(n,f*.21+.15*seam);
        float rim=pow(1.-abs(n.z),1.53);
        float key=.63+.49*dot(n,normalize(vec3(-.52,.76,.59)));
        vec3 dye=mix(vec3(.42,.07,.124),vec3(.83,.303,.091),tracer);
        vec3 color=dye*key*(.63+.41*a+.21*f-.11*seam);
        color+=.33*highlight(n)+vec3(.25,.095,.042)*rim;
        gl_FragColor=linearToOutputTexel(sRGBTransferEOTF(vec4(color,strength*(.61+.36*rim))));
      }`,
  })
  const trunk=new Mesh(surface,shell)
  trunk.renderOrder=3
  scene.add(trunk)
  return (phase:number,signal:number)=>{
    strength.value=ease(phase,.568,.665)
    tracer.value=signal
    trunk.visible=strength.value>.001
  }
}

function connect(tap:Port){
  const into=taper(tap.inlet,u=>tap.feeder(1-u),122,17,2)
  const out=taper(tap.outlet,tap.drain,140,19,-1.63)
  const duct=collection(tap)
  const artery=joinWalls(mesentery(tap.vessels,tap),into,true)
  const vein=joinWalls(artery.wall,out,false)
  return {into:artery.tube,out:vein.tube,wall:vein.wall,duct}
}

const attached=new WeakMap<Port,ReturnType<typeof connect>>()

export function connections(tap:Port){
  if(!attached.has(tap))attached.set(tap,connect(tap))
  const {into,out,wall,duct}=attached.get(tap)!
  return {into:into.clone(),out:out.clone(),wall:wall.clone(),duct:duct.clone()}
}

type Mark=(p:Vector3,size:number,alpha:number)=>void

export function uptake(tract:Digestive,s:Transport){
  if(!s.balance)return s.portal
  return front(tract,s)>=(tract.villus.station-36)/240?1-Math.exp(-1.47*s.balance.uptake):0
}

export const effluxCount=280

export function returnFlow(tap:Port,clock:number,strength:number,put:Mark) {
  efflux(tap,clock,strength,(p,d,w)=>put(p.applyMatrix4(tap.world),d*1e-6,w))
}

export function efflux(tap:Port,clock:number,strength:number,put:Mark){
  if(strength<=.001)return
  const p=new Vector3(),d=new Vector3(),u=new Vector3(),v=new Vector3()
  const fractionInVein=.064
  for(let i=0;i<effluxCount;i++){
    const t=fraction(seed(i)+clock*.317)
    const q=Math.max(0,(t-.37)/.31)
    let radius=5.65
    if(t<.37){
      const s=tap.apex+(1-tap.apex)*t/.37
      tap.capillary.getPointAt(s,p)
      tap.capillary.getTangentAt(s,d)
    }else if(q<1){
      tap.outlet.getPointAt(q,p)
      tap.outlet.getTangentAt(q,d)
      radius=tap.drain(q)
    }else{
      const s=(t-.68)/.32*fractionInVein
      radius=tap.vein.sample(s,p)*1e6
      tap.vein.sample(s+.00007,d)
      d.sub(p).normalize().transformDirection(tap.local)
      p.applyMatrix4(tap.local)
      radius=Math.min(radius,tap.drain(1)+.44*p.distanceTo(tap.outlet.points.at(-1)!))
    }
    u.set(1,0,0)
    if(Math.abs(d.x)>.87)u.set(0,0,1)
    u.addScaledVector(d,-u.dot(d)).normalize()
    v.crossVectors(d,u)
    const turn=i*2.46+clock
    const lateral=(radius-2.7)*Math.sqrt(scatter(i*181))*.72
    p.addScaledVector(u,lateral*Math.sin(turn)).addScaledVector(v,lateral*Math.cos(turn))
    const diameter=Math.min(49,radius*.41,1.25+radius*.17)
    put(p,diameter,density(strength,i+13)*(1-ease(t,.96,1)))
  }
}
