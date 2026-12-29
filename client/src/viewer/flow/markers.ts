import { Vector3,type OrthographicCamera } from 'three'
import { allocation,parcel,passed,pathsByBody } from '../../simulation/perfusion.ts'
import type { Vitals } from '../../simulation/vitals.ts'
import { circulationView } from './course.ts'
import { local,type Concentrations } from '../../simulation/regional.ts'
import type { VascularModel } from './routes.ts'
import { seed, fraction, scatter, attenuation,density,sampleSolute,type particles } from './particles.ts'
import { soluteIndex,corticalTransit } from './transit.ts'
import { exchangeBed,sectionAt,streamlines } from './capillaries.ts'
import type { cerebralRoute } from './cerebral.ts'
import { ease } from '../atlas/journey.ts'
import { bedPackets,packetLimit } from '../arbor/bed.ts'

export type { Concentrations }
const packetVolume=13
function packets(loops: typeof pathsByBody.female) {
  return loops.flatMap((loop,i) => {
    const count = Math.max(1,Math.round(loop.flow * loop.seconds / (60 * packetVolume)))
    return Array.from({length:count},(_,j)=>({ loop, offset:loop.seconds*(j+(i*.618)%1)/count }))
  })
}

export const distribution = { female:packets(pathsByBody.female), male:packets(pathsByBody.male) }

type Emit=ReturnType<typeof particles>['add']
type VascularMarker=(p:Vector3,r:number,alpha:number,product:number,index:number,t:number,id:number,channel?:number)=>void
type Route=ReturnType<typeof cerebralRoute>
export const detailPasses=8
export const detailPackets=1536

export function mixture(source:Concentrations,index:number,t:number){
  const {parent,product}=local(source,index,t)
  const total=parent+product
  return {strength:attenuation(total),fraction:total>0?product/total:0}
}

export function proximity(camera:OrthographicCamera){
  const screen=new Vector3()
  const span=camera.top-camera.bottom
  const range=(camera.far-camera.near)*.5
  const close=1-ease(span,.22,.68)
  const detail=1+close*(detailPasses-1)
  function strength(p:Vector3) {
    screen.copy(p).project(camera)
    if(Math.abs(screen.x)>1.07||Math.abs(screen.y)>1.07)return 0
    return 1-close*ease(Math.abs(screen.z)*range,.16*span+.006,.77*span+.013)
  }
  return {detail,strength,close}
}

function disperse(network:VascularModel) {
  const wall=network.fluid.geometry.attributes.position
  const q=new Vector3()
  return (p:Vector3,index:number,at:number,id:number,scale=1)=>{
    const rings=network.sections[index],path=network.branches[index]
    const angle=scatter(id+861)
    const lateral=.64*Math.sqrt(scatter(id))*scale
    for(let k=Math.floor(at);k<=Math.ceil(at);k++){
      if(k===0||k===rings.length-1)continue
      const ring=rings[k]
      q.fromBufferAttribute(wall,ring[Math.floor(ring.length*angle)])
      q.sub(path.stations[k].p)
      p.addScaledVector(q,lateral*(1-Math.abs(at-k)))
    }
  }
}

export function markers(network:VascularModel,source:Concentrations,vital:Vitals,
  emit:VascularMarker,passes=1,selected?:Set<number>) {
  const p=new Vector3(),spread=disperse(network),packets=distribution[network.body]
  for(let j=0;j<passes;j++) {
    for(let i=0;i<packets.length;i++) {
      const {loop,offset}=packets[i]
      const delay=j*loop.seconds*.381966
      const point=parcel(loop,vital.seconds+offset+delay,vital)
      const {index}=point
      if(selected&&!selected.has(index))continue
      const dye=mixture(source,index,point.fraction)
      const id=i+j*packets.length
      const weight=density(dye.strength,id)*Math.min(1,passes-j)
      if(weight<.002)continue
      const path=network.branches[index]
      const bed=network.beds.get(index)
      const region=bed?.distribute(id)??-1
      const gut=network.mesentery?.index===index?network.mesentery:null
      const kidney=path.from.endsWith('Kidney')?network.kidneys.find(k=>k.bed.index===index):undefined
      const unit=kidney?kidney.transit(point.fraction,id,p):region<0?network.acini.get(index)?.transit(point.fraction,id,p):undefined
      const at=region<0||gut?path.stationAt(point.fraction):0
      const r=unit??(gut&&at>=gut.fork?gut.sample(gut.choose(id),(at-gut.fork)*.5,p)
        :bed&&region>=0?bed.sample(region,point.fraction,p):path.sampleAt(at,p))
      if(j>0&&unit===undefined&&region<0&&(!gut||at<gut.fork-1))spread(p,index,at,id)
      emit(p,r,weight,Number(scatter(id+907)<dye.fraction),index,point.fraction,id)
    }
  }
}

// A narrow segment occupies little of the column volume, so zoomed views need finer sampling.
export function tributaries(network:VascularModel,source:Concentrations,vital:Vitals,
  light:Float32Array|undefined,emit:VascularMarker,zoom=0) {
  const p=new Vector3(),spread=disperse(network)
  const threshold=packetVolume/detailPasses
  const edges=network.branches.filter(e=>{
    if(e.pool!=='artery'&&e.pool!=='vein')return false
    if(e.ml<threshold&&zoom>0)return true
    return light&&light[e.index]>1.08&&e.stations.some(v=>v.radius<.0011)
  })
  const count=Math.floor(detailPackets/Math.max(1,edges.length))
  for(const e of edges){
    const {index}=e
    const base=passed(e,vital)/allocation[network.body][index].ml
    const detail=zoom*(1-ease(e.ml,threshold*.25,threshold))
    const attention=ease(light?.[index]??0,1.08,1.71)
    for(let i=0;i<count;i++){
      const t=fraction(base+seed(i))
      const dye=mixture(source,index,t)
      if(!dye.strength)continue
      const station=e.stationAt(t)
      const r=e.sampleAt(station,p)
      const weight=density(dye.strength,i)*Math.max(detail*.53,attention*(1-ease(r,.00021,.00122))**2)
      if(weight<.007)continue
      if(zoom>0)spread(p,index,station,i,zoom)
      emit(p,r,weight,Number(scatter(i+907)<dye.fraction),index,t,i)
    }
  }
}

// The local bed carries its incoming mixture through to venous return without a second dose.
export function perfusedBeds(network:VascularModel,source:Concentrations,vital:Vitals,zoom:number,emit:VascularMarker){
  const beds=network.arbor?.beds
  if(!beds?.length||!zoom)return
  const p=new Vector3()
  const stride=Math.ceil(beds.length*bedPackets/packetLimit)
  for(const [j,bed]of beds.entries()){
    const inputs=bed.feeds.map(({site:{route,position}})=>({
      dye:mixture(source,route,position),
      turns:passed(network.branches[route],vital)/allocation[network.body][route].ml,
    }))
    for(let i=j%stride;i<bedPackets;i+=stride){
      const {dye,turns}=inputs[bed.paths[i].entry]
      if(!dye.strength)continue
      const weight=Math.min(1,density(dye.strength,i)*bed.paths[i].weight)*zoom
      if(weight<.002)continue
      const {radius,source:owner}=bed.sample(i,turns,p)
      emit(p,radius,weight,Number(scatter(i+907)<dye.fraction),owner.route,owner.position,i,network.branches.length+j)
    }
  }
}

export const passageLimit=3072

// Extra samples use the original cardiac clock and stay on the active perfusion paths.
export function passageMarkers(network:VascularModel,source:Concentrations,vital:Vitals,
  light:Float32Array,emit:VascularMarker){
  const {lung,passages}=circulationView(network)
  const p=new Vector3(),spread=disperse(network)
  let visible=0
  for(const {loop,at,count} of passages){
    let visibleRoute=false
    for(const index of at)if(light[index]>1.14&&((source.levels[index]??0)>0||(source.products?.[index]??0)>0)){
      visibleRoute=true
      break
    }
    if(!visibleRoute)continue
    for(let i=0;i<count;i++){
      const delay=loop.seconds*(i+.73*scatter(i+23))/count
      const {index,fraction}=parcel(loop,vital.seconds+delay,vital)
      if(!at.has(index)||light[index]<=1.03)continue
      const dye=mixture(source,index,fraction)
      if(!dye.strength)continue
      const inBed=lung&&index===lung.bed.branch
      const branch=network.branches[index]
      const station=inBed?0:branch.stationAt(fraction)
      const r=inBed?lung.bed.sample(lung.region,fraction,p):branch.sampleAt(station,p)
      const signal=density(dye.strength,i)*ease(light[index],1.03,1.662)
      if(signal<.002)continue
      if(!inBed)spread(p,index,station,i)
      emit(p,r,signal*(inBed?1:.63),Number(scatter(i+907)<dye.fraction),index,fraction,i)
      if(++visible===passageLimit)return
    }
  }
}

export function capillaryMarkers(route:Route) {
  const path=route.paths[0],p=new Vector3()
  const lengths=[0]
  for(let i=1;i<path.length;i++) lengths.push(lengths[i-1]+path[i-1].v.distanceTo(path[i].v))
  const [inlet,outlet]=route.zoomRange
  const graph=exchangeBed([path.slice(inlet,outlet+1),...route.paths.slice(1)])
  const lines=streamlines(graph)
  const transit=corticalTransit(lines,route.capillary,{path,lengths,inlet,outlet},route.ring)
  const end=lengths.at(-1)!
  function sample(d:number) {
    const r=sectionAt(path,lengths,d,p)
    p.applyMatrix4(route.world)
    return r*1e-6
  }
  const site=path.indexOf(route.capillary[40])
  const origin=lengths[site]
  const reach=lengths[site]+539
  function drain(progress:number){
    const v=new Vector3()
    const d=origin+Math.min(reach-origin,12.4*(256**ease(progress,.132,.584)-1))
    sectionAt(path,lengths,d,v)
    return v
  }
  function draw(clock:number,span:number,source:Concentrations,emit:Emit) {
    const near=1-ease(span,.002,.018)
    const i=route.bed.index
    const level=source.levels[i]
    const product=source.products?.[i]??0
    if(level+product<=.001)return
    transit.each('plasma',clock,(q,_,radius,id,__,index,___,alpha)=>{
      const {weight,violet}=sampleSolute(level,product,soluteIndex(id,index))
      const region=ease(radius,48,170)
      const signal=weight*alpha*(near+(1-near)*region)
      if(signal>.001)emit(p.copy(q).applyMatrix4(route.world),1e-6*radius,signal,violet)
    },16)
  }
  return {draw,sample,p,end,graph,lines,transit,drain}
}
