import { Vector3,type OrthographicCamera } from 'three'
import { allocation,parcel,passed } from '../../simulation/perfusion.ts'
import type { Vitals } from '../../simulation/vitals.ts'
import { circulationView } from './course.ts'
import { distribution } from './streams.ts'
import type { VascularModel } from './routes.ts'
import { seed, fraction, scatter, type particles } from './particles.ts'
import { exchangeBed,sectionAt,streamlines } from './capillaries.ts'
import type { cerebralRoute } from './cerebral.ts'
import { ease } from '../atlas/journey.ts'

export type Concentrations = {levels:Float32Array,products?:Float32Array}
type Emit=ReturnType<typeof particles>['add']
type VascularMarker=(p:Vector3,r:number,alpha:number,product:number,index:number,t:number,id:number)=>void
type Route=ReturnType<typeof cerebralRoute>
export const detailPasses=8
export const detailPackets=1536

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

export function markers(network:VascularModel,source:Concentrations,vital:Vitals,
  emit:VascularMarker,passes=1,selected?:Set<number>) {
  const p=new Vector3(),q=new Vector3(),packets=distribution[network.body]
  const wall=network.fluid.geometry.attributes.position
  for(let j=0;j<passes;j++) {
    for(let i=0;i<packets.length;i++) {
      const {loop,offset}=packets[i]
      const delay=j*loop.seconds*.381966
      const point=parcel(loop,vital.seconds+offset+delay,vital)
      const {index}=point
      if(selected&&!selected.has(index))continue
      const channels=source.products && (j+i)%3===1?source.products:source.levels
      const signal=1-Math.exp(-14*channels[index])
      if(signal<.001)continue
      const path=network.branches[index]
      const id=i+j*packets.length
      const bed=network.beds.get(index)
      const region=bed?.distribute(id)??-1
      const gut=network.mesentery?.index===index?network.mesentery:null
      const kidney=path.from.endsWith('Kidney')?network.kidneys.find(k=>k.bed.index===index):undefined
      const unit=kidney?kidney.transit(point.fraction,id,p):region<0?network.acini.get(index)?.transit(point.fraction,id,p):undefined
      const at=region<0||gut?path.stationAt(point.fraction):0
      const r=unit??(gut&&at>=gut.fork?gut.sample(gut.choose(id),(at-gut.fork)*.5,p)
        :bed&&region>=0?bed.sample(region,point.fraction,p):path.sampleAt(at,p))
      if(j>0&&unit===undefined&&region<0&&(!gut||at<gut.fork-1)){
        const rings=network.sections[index]
        const t=seed(id)
        const lateral=.67*Math.sqrt(scatter(id))
        for(let k=Math.floor(at);k<=Math.ceil(at);k++){
          if(k===0||k===rings.length-1)continue
          const ring=rings[k]
          q.fromBufferAttribute(wall,ring[Math.floor(ring.length*t)])
          q.sub(path.stations[k].p)
          p.addScaledVector(q,lateral*(1-Math.abs(at-k)))
        }
      }
      emit(p,r,signal*Math.min(1,passes-j),Number(channels===source.products),index,point.fraction,id)
    }
  }
}

// A narrow segment occupies little of the column volume, so zoomed views need finer sampling.
export function tributaries(network:VascularModel,source:Concentrations,vital:Vitals,
  light:Float32Array,emit:VascularMarker) {
  const p=new Vector3()
  const edges=network.branches.filter(e=>light[e.index]>1.08 && e.pool==='vein' && e.stations.some(v=>v.radius<.0011))
  const count=Math.floor(detailPackets/Math.max(1,edges.length))
  for(const e of edges){
    const {index}=e
    const base=passed(e,vital)/allocation[network.body][index].ml
    const attention=ease(light[index],1.08,1.71)
    for(let i=0;i<count;i++){
      const product=source.products!=null&&i%3===1
      const signal=(product?source.products!:source.levels)[index]
      if(!(signal>0))continue
      const t=fraction(base+seed(i))
      const r=e.sample(t,p)
      if(r>=.00122)continue
      const weight=attention*(1-ease(r,.00021,.00122))**2
      if(weight<.007)continue
      const strength=weight*(1-Math.exp(-14*signal))
      emit(p,Math.max(.00054,r),strength,Number(product),index,t,i)
    }
  }
}

export const passageLimit=3072

// Extra parcels share the original cardiac clock and use one perfused region for the close-up.
export function passageMarkers(network:VascularModel,source:Concentrations,vital:Vitals,
  light:Float32Array,emit:VascularMarker){
  const {lung,passages}=circulationView(network)
  if(!lung)return
  const p=new Vector3()
  let visible=0
  for(const {loop,at,count} of passages){
    if(!Array.from(at).some(i=>light[i]>1.14))continue
    for(let i=0;i<count;i++){
      const delay=loop.seconds*(i+.73*scatter(i+23))/count
      const {index,fraction}=parcel(loop,vital.seconds+delay,vital)
      if(!at.has(index)||light[index]<=1.03)continue
      const product=source.products!=null&&i%5===1
      const level=(product?source.products!:source.levels)[index]
      if(!(level>0))continue
      const inBed=index===lung.bed.branch
      const r=inBed?lung.bed.sample(lung.region,fraction,p):network.branches[index].sample(fraction,p)
      const signal=(1-Math.exp(-16*level))*ease(light[index],1.03,1.662)
      emit(p,Math.max(.00157,r),signal*(inBed?1.45:.63),Number(product),index,fraction,i)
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
    const level=1-Math.exp(-19*source.levels[i])
    const product=source.products?1-Math.exp(-19*source.products[i]):0
    if(level+product<=.001)return
    for(let j=0;j<59;j++){
      const u=fraction(seed(j)+clock*.23)
      const d=end*u
      const close=ease(d,lengths[inlet-4],lengths[inlet])*(1-ease(d,lengths[outlet],lengths[outlet+4]))
      const alpha=(1-near*close)*Math.min(1,15*u,15*(1-u))
      if(alpha<.001)continue
      const r=sample(d)
      const converted=j%4===1
      emit(p,1.81*r,alpha*(converted?product:level),Number(converted))
    }
    if(near<=.001)return
    for(const [id,line]of lines.entries()){
      const count=4+Math.round(line.fraction*76)
      for(let k=0;k<count;k++){
        const u=fraction((k+scatter(id)+.52*scatter(id*23+k))/count+clock/line.duration)
        const alpha=near*Math.min(1,26*u,26*(1-u),.16+line.fraction*19)
        const r=line.sample(u,p)
        const converted=(k+id)%4===1
        emit(p.applyMatrix4(route.world),1.52e-6*r,alpha*(converted?product:level),Number(converted))
      }
    }
  }
  return {draw,sample,p,end,graph,lines,drain}
}
