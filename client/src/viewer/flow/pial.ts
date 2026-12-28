import { BufferGeometry, Float32BufferAttribute, Group, Mesh, ShaderMaterial, Vector3 } from 'three'
import { feeder, inlet, treePair, type Pattern } from './tree.ts'
import { passed } from '../../simulation/perfusion.ts'
import type { Vitals } from '../../simulation/vitals.ts'
import type { Anatomy } from '../atlas/assets.ts'
import type { cerebralRoute } from './cerebral.ts'
import { attenuation,density } from './particles.ts'
import { mixture,type Concentrations } from './markers.ts'
import { sampleLumen,type parcelField } from './volume.ts'
import { fraction, seed, type particles } from './particles.ts'
import { ease } from '../atlas/journey.ts'
import type { VascularModel } from './routes.ts'

type Network={inlet:number[][],tree:{supply:Pattern,drain:Pattern}}
type Route=ReturnType<typeof cerebralRoute>
type Emitter=ReturnType<typeof particles>['add']

export function territory(network:VascularModel,cortex:Mesh,route:Route,left:boolean) {
  const side=left?1:-1
  const surface:BufferGeometry=cortex.geometry.userData.trees.get(side)
  const meta:Network=surface.userData.pial
  const bed=network.branches.find(b=>b.from===(left?'lBrain':'rBrain'))!
  function at(x:number) {
    const p=new Vector3()
    bed.sample(x,p)
    return route.transform.toBrain(p)
  }
  const feeds=[false,true].map(venous=>{
    const {time}=inlet(side,venous)
    const tangent=at(time+.01).sub(at(time-.01)).normalize()
    return feeder(side,venous,at(time),tangent)
  })
  const {supply,drain,links}=treePair(cortex,meta.tree,side,feeds)
  function sample(k:number,t:number,p:Vector3) {
    const {i,j,a,b,duration}=links[k]
    let u=t*(a.elapsed+duration+b.elapsed)
    if(u>=a.elapsed&&u<a.elapsed+duration) {
      const x=(u-a.elapsed)/duration
      links[k].path.getPoint(x,p)
      return a.radius+(b.radius-a.radius)*x
    }
    const arterial=u<a.elapsed
    let index=arterial?i:j
    const {nodes,curves}=arterial?supply:drain
    if(!arterial)u=a.elapsed+duration+b.elapsed-u
    let edge=nodes[index]
    while(edge.prev>=0&&u<nodes[edge.prev].elapsed) {
      index=edge.prev
      edge=nodes[index]
    }
    curves[index].getPoint(Math.max(0,Math.min(1,1+(u-edge.elapsed)/edge.duration)),p)
    return edge.radius
  }
  const average=links.reduce((s,v)=>s+v.a.elapsed+v.duration+v.b.elapsed,0)/links.length
  const volumes=links.map(v=>(v.a.elapsed+v.duration+v.b.elapsed)*bed.ml*.52/average)
  return {bed,supply,drain,links,sample,volumes,surface,inlet:meta.inlet}
}

export type Area=ReturnType<typeof territory>

export function neck(area:Area,venous:boolean){
  const port=area.inlet[Number(venous)]
  const {curves,nodes}=venous?area.drain:area.supply
  const path=curves[0]
  const radius=nodes[0].radius*1e6
  const positions:number[]=[],faces:number[]=[],values:number[]=[]
  const n=port.length,steps=venous?22:13
  const axis=new Vector3(),v=new Vector3()
  const end=path.v3.clone().multiplyScalar(1e6)
  const up=new Vector3().fromBufferAttribute(area.surface.attributes.position,port[0]).sub(end).normalize()
  for(let i=steps;i>=0;i--){
    const t=i/steps
    const center=path.getPoint(t).multiplyScalar(1e6)
    path.getTangent(t,axis)
    v.crossVectors(axis,up).normalize()
    up.crossVectors(v,axis)
    const start=positions.length/3
    for(let k=0;k<n;k++){
      const a=k*2*Math.PI/n
      const p=i===steps?new Vector3().fromBufferAttribute(area.surface.attributes.position,port[k]):
        center.clone().addScaledVector(up,radius*Math.cos(a)).addScaledVector(v,radius*Math.sin(a))
      positions.push(p.x,p.y,p.z)
      values.push(Number(!venous),radius/800,1-ease(t,.54,1))
      if(i===steps)continue
      const j=start+k,l=start+(k+1)%n
      faces.push(j,l,l-n,j,l-n,j-n)
    }
  }
  const g=new BufferGeometry()
  g.setIndex(faces)
  g.setAttribute('position',new Float32BufferAttribute(positions,3))
  g.setAttribute('_territory',new Float32BufferAttribute(values,3))
  return g
}

export function pial(area:Area,route:Route,ends:BufferGeometry[],field:ReturnType<typeof parcelField>,channel:number){
  const u={...field.uniforms,channel:{value:channel},alpha:{value:0},root:{value:0},extent:{value:1},span:{value:1},
    center:{value:route.transform.cortex},tracer:{value:0},product:{value:0}}
  const mesh=new Mesh(area.surface,new ShaderMaterial({
    uniforms:u,transparent:true,depthWrite:true,depthTest:true,
    vertexShader:`
      attribute vec3 _territory;
      uniform vec3 center;
      varying vec3 n,details;
      varying vec2 origin;
      void main(){
        n=normalMatrix*normal;
        details=vec3(_territory.xy,(mat3(viewMatrix)*(position*1e-6-center)).z);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        origin=vec2(_territory.z,gl_Position.z);
      }`,
    fragmentShader:sampleLumen+`
      varying vec3 n,details;
      varying vec2 origin;
      uniform float alpha,root,tracer,product,extent,span,channel;
      void main(){
        float red=details.x;
        float facing=smoothstep(-.018,.046,details.z);
        float weight=details.y;
        vec3 N=normalize(n);
        float light=max(.0,dot(N,normalize(vec3(-.46,.62,.74))));
        float glow=max(.0,N.z);
        vec3 stain=mix(vec3(.17,.38,.71),vec3(.79,.16,.118),red);
        vec3 dye=mix(vec3(.974,.621,.264),vec3(.69,.52,.89),product/max(.00001,tracer+product));
        vec3 blood=mix(stain,dye,.44*glow*min(1.,tracer+product));
        vec2 ink=suspended(extent,channel);
        blood=mix(blood,mix(vec3(.974,.621,.264),vec3(.69,.52,.89),ink.y),.78*ink.x*glow);
        vec3 c=blood*(.58+.49*light)+vec3(.36,.35,.37)*pow(light,17.);
        float focus=1.-smoothstep(.53,2.93,abs(origin.y)*.5*extent/max(.00045,span));
        float local=root*(.71+.23*abs(N.z))*focus;
        float surface=alpha*mix(.16,1.,facing)*(.72+.28*weight);
        float a=mix(surface,local,origin.x);
        if(a<.01)discard;
        gl_FragColor=vec4(c,a);
      }`,
  }))
  const scene=new Group()
  scene.scale.setScalar(1e-6)
  scene.renderOrder=-1
  scene.add(mesh)
  for(const g of ends)scene.add(new Mesh(g,mesh.material))
  const p=new Vector3()
  function update(vital:Vitals,span:number,opacity:number,root:number,extent:number,source:Concentrations|undefined,emit:Emitter) {
    const fade=opacity*ease(span,.0065,.037)
    mesh.visible=fade>.001
    scene.visible=mesh.visible||root>.001
    if(!scene.visible)return
    u.root.value=root
    u.span.value=span
    u.extent.value=extent
    const index=area.bed.index
    const a=attenuation(source?.levels[index]??0)
    const b=attenuation(source?.products?.[index]??0)
    u.alpha.value=fade*(.54+.35*Math.min(1,a+b))
    u.tracer.value=a
    u.product.value=b
    if(!source||a+b<.0001||!mesh.visible)return
    const delivery=passed(area.bed,vital)
    for(let i=0;i<180;i++) {
      const k=(i*167)%area.links.length
      const x=fraction(seed(i*9)+delivery/area.volumes[k])
      const r=area.sample(k,x,p)
      const dye=mixture(source,index,x)
      const strength=fade*density(dye.strength,i)*Math.min(1,23*x,23*(1-x))
      emit(p,r,.8*strength,dye.fraction)
    }
  }
  function dispose(){for(const g of ends)g.dispose();mesh.material.dispose()}
  return {scene,mesh,ends,update,dispose}
}
