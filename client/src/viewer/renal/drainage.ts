import {
  Mesh, Scene, ShaderMaterial, Vector3, Color, DoubleSide, FrontSide,
  type BufferGeometry, type WebGLRenderer, type OrthographicCamera, type WebGLRenderTarget,
} from 'three'
import type { Frame } from '#player'
import { clearanceAt } from '../../player/transit.ts'
import type { Field } from '../../simulation/oral.ts'
import type { Filtration } from '../../simulation/nutrition.ts'
import type { Observation } from '../../simulation/activity.ts'
import type { Medicine } from '../../simulation/medicine/index.ts'
import type { Concentrations } from '../flow/markers.ts'
import { local } from '../../simulation/regional.ts'
import { edgeIndex,type Transport } from '../../simulation/transport.ts'
import { ease } from '../atlas/journey.ts'
import type { View } from '../atlas/state.ts'
import { fraction,scatter,seed } from '../flow/particles.ts'
import { parcelField,sampleLumen } from '../flow/volume.ts'
import { projectTissue,type RespiratoryPose } from '../heart/motion.ts'
import { lobules,noise } from '../texture.ts'
import type { Renal } from './fit.ts'
import type { glomerulus,RenalFlow } from './tuft.ts'
import {context,conduit} from './links.ts'
import {parenchyma} from './tissue.ts'
import {reach,unit} from './site.ts'
import {basal} from './capsule.ts'
import {output,urinaryMarkers} from './urine.ts'

export function urinaryPart(key?:string|null) {
  return !!key && (key.startsWith('kidney_') || key.startsWith('ureter_') || key==='bladder' || key==='urinary' || key==='urethra')
}

export function renalView(frame?:Frame) {
  if(!frame) return 0
  if(['kidney','glomerulus','tubule','bladder','ureter'].includes(frame.view)) return 1
  if(frame.inspecting || frame.run.track || !frame.run.field) return 0
  if(frame.view==='liver') return ease(clearanceAt(frame.progress).kidney,.79,.846)
  if(frame.view==='end') return 1-ease(frame.progress,.72,.96)
  return 0
}

type Mass=Pick<Field['renal'][number]['tubule'],'parent'|'product'>
export function amount({parent,product}:Mass,k:number,factor:number){
  const sum=parent+product
  return {weight:1-Math.exp(-factor*sum),violet:Number(sum*scatter(k*13)<product)}
}

const routes={
  l:[edgeIndex('renal','lKidney'),edgeIndex('lHilum','lGonadReturn')],
  r:[edgeIndex('renal','rKidney'),edgeIndex('rHilum','renalReturn')],
}

export function productFlow(side:'l'|'r',blood:Concentrations,removal:number){
  const supply=local(blood,routes[side][0],1).product
  const delivery=Math.min(1,Math.max(0,supply))
  return {conjugate:delivery,elimination:delivery>0?removal:0}
}

export function filtrationFlow(reading?:Observation){
  if(!reading?.colorant)return
  const products=reading.exposure?.products
  const strength:Record<string,number>={}
  if(products)strength.conjugate=productFlow('l',reading.colorant,products.elimination).conjugate
  else if(reading.filtration)strength.filtration=reading.filtration.filtered/170
  else if(!reading.exposure?.spec.areas.includes('glomerulus'))return
  return {...reading.colorant,strength}
}

export function renalTracer(side:'r'|'l',blood:Concentrations,k:number,id:number){
  const [a,v]=routes[side]
  const left=local(blood,a,1),right=local(blood,v,0)
  return amount({parent:left.parent*(1-k)+right.parent*k,product:left.product*(1-k)+right.product*k},id,2.8)
}

const channel={vessel:0,tubule:1,pelvis:2,ureter:3,bladder:8}
function renalLayer(name:string,layer:number){
  if(name.includes('urinary_bladder')||name.startsWith('ureteral_orifice'))return channel.bladder
  const side=name.match(/_([RL])(?:_|$)/)?.[1]
  if(!side)return -1
  const start=side==='L'?4:0
  if(name.startsWith('ureter_'))return start+channel.ureter
  if(name.includes('calyx')||name.startsWith('renal_pelvis'))return start+channel.pelvis
  if(name.startsWith('tubule'))return start+channel.tubule
  return layer===5||layer===6?start+channel.vessel:-1
}

export async function drainage(renal:Renal,pose:RespiratoryPose,scan:ArrayBuffer,pause?:()=>Promise<void>) {
  const scene=new Scene()
  const tissue=parenchyma(scan)
  scene.add(tissue.mesh)
  const volume=parcelField(2*(90+2*116)+2*renal.fluid.length,.058)
  const range={value:1},urine={value:false}
  const posed=new Vector3()
  const opacity={value:0},near={value:0},time={value:0},expansion={value:0}
  let core:ReturnType<typeof context>|undefined
  const surfaces:{mesh:Mesh<BufferGeometry,ShaderMaterial>,side:string,part:string,radius:number}[]=[]
  function add(geometry:BufferGeometry,name:string,layer:number,tint:number,coverage:number){
    const ureter=name.startsWith('ureter_')
    const index=renalLayer(name,layer)
    const material=new ShaderMaterial({
      defines:ureter?{URETER:1}:layer===5?{CONDUIT:1}:layer>5?{CORPUSCLE:1}:{},
      uniforms:{...pose.uniforms,...volume.uniforms,range,urine,channel:{value:index},expansion,tint:{value:new Color(tint)},opacity,near,film:{value:coverage},time,
        phase:{value:name.endsWith('_R')?.23:.66},strength:{value:1}},
      side:layer===3?DoubleSide:FrontSide,transparent:true,depthTest:true,depthWrite:layer<2||layer===5||layer===6,
      vertexShader:`${projectTissue}
        varying vec3 N,P;
        varying float filling;
        #ifdef CONDUIT
          attribute vec3 radial;
          uniform float expansion;
        #endif
        #ifdef URETER
          attribute vec3 radial;
          uniform float time,phase;
        #endif
        void main(){
          N=normalMatrix*normal;P=position;filling=0.;
          #ifdef URETER
            float progress=fract(time+phase)*1.52-.22;
            float delta=uv.x-progress;
            float wave=exp(-330.*delta*delta);
            float compression=exp(-860.*pow(abs(delta+.076),2.));
            float wall=smoothstep(.015,.066,uv.x)*(1.-smoothstep(.91,.98,uv.x));
            P+=radial*wall*(.124*wave-.29*compression);
            filling=wave*wall;
          #endif
          #ifdef CONDUIT
            P+=radial*expansion;
          #endif
          gl_Position=projectTissue(P);
        }`,
      fragmentShader:noise+sampleLumen+(layer===5?lobules:'')+`
        uniform float range,channel;
        uniform bool urine;
        uniform vec3 tint; uniform float opacity,film,near,strength;
        varying float filling;
        varying vec3 N,P;
        void main() {
          vec3 n=normalize(N);
          float coarse=fleck(P*350.);
          float fine=fleck(P*1120.)+.36*fleck(P*4550.);
          float fold=sin(dot(P,vec3(830.,4900.,-2530.))+8.*coarse+3.*fine);
          n=gradient(n,fine*.24+fold*.038);
          #ifdef CONDUIT
            vec3 patchAt=P*94000.;
            float strengthAt=1.-smoothstep(.17,1.24,length(fwidth(patchAt)));
            float membrane=0.,nucleus=0.,grain=0.;
            if(strengthAt>0.){
              vec3 cell=septa(patchAt+.21*fleck(P*34000.));
              membrane=(1.-smoothstep(.03,.119,cell.x))*strengthAt;
              nucleus=(1.-smoothstep(.112,.293,cell.y))*smoothstep(.34,.71,cell.z)*strengthAt;
              grain=(fleck(P*433000.)-.5)*strengthAt;
            }
            n=gradient(n,-.53*membrane+.15*nucleus+.22*grain);
          #endif
          float edge=pow(1.-abs(n.z),2.);
          float key=.48+.52*dot(n,normalize(vec3(-.4,.8,.71)));
          vec3 color=tint*(.25+key*(.84+.32*fine))+vec3(.11,.031,.018)*(1.-key);
          color+=vec3(.58,.86,.98)*(.42*highlight(n)+.15*edge);
          color*=.89+.16*coarse+fold*.041;
          color+=filling*vec3(.84,.61,.21);
          float weight=film;
          if(film<.5)weight=mix(weight,1.,.55*edge)*(1.-near*.71);
          #ifdef CONDUIT
            color*=1.-.21*membrane+.35*grain;
            color=mix(color,vec3(.163,.027,.083),.62*nucleus);
            weight*=.99-strengthAt*(.29-.22*edge-.07*membrane);
          #elif defined(CORPUSCLE)
            weight=film*(.8+.38*edge);
            color+=vec3(.074,.018,.012);
          #else
            if(weight>.78) weight*=1.-near*.53;
          #endif
          if(channel>=0.){
            vec2 ink=suspended(range,channel);
            bool water=urine&&channel!=0.&&channel!=4.;
            vec3 dye=water?vec3(.48,.74,.83):mix(vec3(.95,.38,.06),vec3(.39,.28,.84),ink.y);
            float path=ink.x*smoothstep(.07,.78,abs(n.z));
            color=mix(color,dye,.86*path);
            weight+=path*(1.-weight);
          }
          gl_FragColor=vec4(color,min(.99,weight*(1.+.39*filling))*opacity*strength);
          #include <colorspace_fragment>
        }`,
    })
    const mesh=new Mesh(geometry,material)
    mesh.renderOrder=layer
    const side=name.match(/_([RL])(?:_|$)/)?.[1]??''
    const part=name==='urethra'?'outlet':name.startsWith('vessel_')?'vessel':ureter?'ureter':
      name.startsWith('ureteral_orifice')?'bladder':side?'kidney':'bladder'
    geometry.computeBoundingSphere()
    surfaces.push({mesh,side,part,radius:geometry.boundingSphere!.radius})
    scene.add(mesh)
  }
  for(const [name,part] of renal.map) {
    const g=part.geometry
    if(name.startsWith('kidney_capsule')) add(g,name,4,0xef9780,.13)
    else if(name.startsWith('outer_cortex')) add(g,name,3,0xad463a,.23)
    else if(name.startsWith('renal_column')) add(g,name,2,0xad5547,.25)
    else if(name.startsWith('renal_pyramid')) add(g,name,1,0x924549,.87)
    else if(name.startsWith('renal_papilla')) add(g,name,0,0xffcca1,1)
    else if(name.includes('urinary_bladder')) add(g,name,3,0xd78276,.37)
    else add(g,name,2,0xedaf89,.74)
  }
  add(renal.urethra,'urethra',3,0xd78576,.57)
  for(const s of renal.sides) {
    await pause?.()
    for(const [part,layer,color,film] of [
      ['inlet',6,0xd3443d,.76],['outlet',6,0xb8323f,.78],
      ['capillaries',6,0xb32c35,.86],['podocytes',7,0xd79670,.73],['tubule',8,0xecac79,.35],
    ] as const) {
      const shell=renal.filter.get(part)!.geometry.clone().applyMatrix4(s.world)
      add(shell,part+'_'+s.code,layer,color,film)
    }
    await pause?.()
    add(conduit(s,'inlet'),'vessel_inlet_'+s.code,5,0xc33a36,.94)
    await pause?.()
    add(conduit(s,'outlet'),'vessel_outlet_'+s.code,5,0x9f3443,.89)
    await pause?.()
    add(conduit(s,'tubule'),'tubule_'+s.code,5,0xefbb78,.97)
  }
  const p=new Vector3()
  function draw(renderer:WebGLRenderer,camera:OrthographicCamera,out:WebGLRenderTarget|null,view:View,weight:number,clock:number,s?:Transport,medicine?:Medicine,fluid?:Filtration,highDetail=false,blood?:Concentrations,ratio?:number,removal?:number,side?:'l'|'r') {
    const zoom=1-ease(camera.top-camera.bottom,.017,.11)
    const focus=view.focus
    time.value=clock/(s?.field?.serving.ureterSeconds??12)
    near.value=zoom
    expansion.value=.000173*ease(camera.top-camera.bottom,.003,.09)
    opacity.value=weight
    const excursion=.017*Math.abs(pose.uniforms.inspiration.value)
    for(const {side,mesh,part,radius} of surfaces) {
      // Frustum tests run before respiratory displacement in the vertex shader.
      mesh.geometry.boundingSphere!.radius=radius+excursion+(part==='ureter'?.002:.0002)
      if(mesh.renderOrder>5)mesh.visible=!(highDetail&&side==='L')
      const same=!!side&&focus?.endsWith('_'+side.toLowerCase())
      const adjacent=part==='outlet'||part==='bladder'
      const paired=focus?.startsWith('ureter_')||focus?.startsWith('kidney_')
      const cortex=part==='kidney'&&mesh.renderOrder>0&&mesh.renderOrder<5
      const section=cortex?1-.69*zoom:1
      if(mesh.renderOrder<2)mesh.material.depthWrite=zoom<.6
      mesh.material.uniforms.strength.value=section*(paired&&!same&&!adjacent?.46:1)
    }
    const span=camera.top-camera.bottom
    if(side||s||medicine||fluid||removal!=null)tissue.show(camera,renal.sides[side==='r'?0:1],pose,weight)
    else tissue.mesh.visible=false
    const coverage=ease(span,.00045,.0041)
    const sizeFactor=.011+.989*ease(span,.0016,.068)
    range.value=camera.far-camera.near
    urine.value=!s?.field&&removal==null
    volume.begin()
    const add=(q:Vector3,r:number,d:number,k:number,product:number,index:number)=>
      volume.add(pose.point(q,posed),Math.min(d,r*1.28),r,k*coverage,product,index)
    const discharge=medicine&&output(medicine)
    let downstream=0
    for(const route of renal.sides) {
      const {side,connected}=route
      const start=side==='l'?4:0
      const drain=(region:'tubule'|'pelvis'|'ureter',d:number,k:number,product=0)=>{
        const r=region==='tubule'?basal*unit+expansion.value:region==='pelvis'?.012:.003
        add(p,r,d*sizeFactor,k,product,start+channel[region])
      }
      const {count,length}=connected.clock
      const margin=Math.floor(reach*count/length)
      if(blood)connected.clock.particles(clock,route,(q,t,id,row)=>{
        if(highDetail&&side==='l'&&row>=-margin&&row<count+margin)return
        const mark=renalTracer(side,blood,t,id)
        const radius=row<0||row>count?3.7*unit+expansion.value:3.7*unit
        add(q,radius,.00086*sizeFactor,mark.weight,mark.violet,start+channel.vessel)
      })
      const front=fraction(time.value+(side==='r'?.23:.66))*1.52-.22
      const field=s?.field?.renal[route.k]
      if(field){
        urinaryMarkers(route,p,clock*.392,front,(region,id,size,intensity)=>{
          const {weight,violet}=amount(field[region],id,region==='tubule'?120:220)
          drain(region,size,weight*intensity,violet)
        })
      }
      if(blood&&removal!=null){
        const {elimination}=productFlow(side,blood,removal)
        downstream+=elimination/renal.sides.length
        if(elimination>0)urinaryMarkers(route,p,clock*.392,front,(region,id,size,intensity)=>{
          drain(region,size,Math.sqrt(elimination)*intensity*(.52+.48*scatter(id)),1)
        })
      }
      const sample=fluid?.sides?.[side==='r'?'R':'L']
      const signal=sample?{travel:sample.ml*.2,rate:sample.rate}:discharge
      if(signal&&signal.rate>0){
        const strength=Math.min(1,Math.sqrt(signal.rate))
        urinaryMarkers(route,p,signal.travel,front,(region,id,size,intensity)=>{
          drain(region,size,strength*intensity*(.44+.56*scatter(id)))
        })
      }
    }
    const fill=discharge?.fill
    if(downstream>0)for(const [i,cell] of renal.fluid.entries()){
      p.copy(cell).multiplyScalar(.84+.024*Math.sin(clock*.8+seed(i)*6.28)).add(renal.reservoir)
      add(p,.058,.0023+.0015*scatter(i),Math.sqrt(downstream)*(.35+.58*scatter(i+209)),1,channel.bladder)
    }
    if(ratio&&ratio>0){
      for(const [i,cell]of renal.fluid.entries()){
        p.copy(cell).multiplyScalar(.84+.024*Math.sin(clock*.8+seed(i)*6.28)).add(renal.reservoir)
        add(p,.058,.0032,ratio*(.41+.52*scatter(i)),0,channel.bladder)
      }
    }
    if(fill||fluid?.bladderSodium)for(const [i,cell] of renal.fluid.entries()){
      if(fill!=null){
        if(scatter(i)>fill)continue
        p.copy(cell).multiplyScalar(.55+.41*Math.cbrt(fill)).add(renal.reservoir)
      }else{
        if(fluid?.bladderSodium==null||seed(i)*6.4>fluid.bladderSodium)continue
        p.copy(cell).add(renal.reservoir)
      }
      add(p,.058,.00234+.0018*scatter(i),.61,0,channel.bladder)
    }
    if(s?.balance) {
      const b=s.balance
      const mass={parent:b.bladderParent,product:b.bladderProduct}
      for(let i=0;i<renal.fluid.length;i++) {
        const {weight,violet}=amount(mass,i,.54)
        p.copy(renal.fluid[i]).multiplyScalar(1+.055*Math.sin(i+clock*1.8)).add(renal.reservoir)
        add(p,.058,.0024+.0021*scatter(i),weight*(.35+.58*scatter(i+209)),violet,channel.bladder)
      }
    }
    volume.resolve(renderer,camera,out)
    const clear=renderer.autoClear
    renderer.autoClear=false
    renderer.setRenderTarget(out)
    try {
      renderer.clearDepth()
      renderer.render(scene,camera)
    } finally {renderer.setRenderTarget(null);renderer.autoClear=clear}
  }
  function fit(g:Awaited<ReturnType<typeof glomerulus>>){
    if(!core){
      core=context(renal.sides[1],g)
      g.surround(tissue.sample)
    }
    return core
  }
  function detail(renderer:WebGLRenderer,out:WebGLRenderTarget|null,camera:OrthographicCamera,clock:number,
    g:Awaited<ReturnType<typeof glomerulus>>,flow:RenalFlow,complete:boolean){
    const current=fit(g)
    g.mounted(renderer,out,camera,pose,current.site,flow,clock,current.group,complete)
  }
  return {renal,scene,draw,detail,fit,dispose(){
    core?.dispose()
    tissue.dispose()
    for(const {mesh} of surfaces) {
      mesh.material.dispose()
      mesh.geometry.dispose()
    }
    volume.dispose()
  }}
}
