import { Int8BufferAttribute,Vector3 } from 'three'
import { pathsByBody } from '../../simulation/perfusion.ts'
import { inflow, outflow, transit } from '../../player/transit.ts'
import { ease,type Framing } from '../atlas/journey.ts'
import { cardiacOrigin,chestPoint } from '../heart/motion.ts'
import type { cardiacScene } from '../heart/index.ts'
import type { Vitals } from '../../simulation/vitals.ts'
import type { PulmonaryRoutes } from './lobes.ts'
import type { VascularModel } from './routes.ts'

export type Motion={vital:Vitals,heart?:Pick<ReturnType<typeof cardiacScene>,'center'>}

function visit(bed:PulmonaryRoutes){
  const {territories}=bed
  const side=territories[0].limbs[0].p.x<0?-1:1
  const target=bed.nodes[0].p.clone().lerp(bed.nodes[1].p,.5)
  target.x+=side*.027
  target.z+=.026
  const sample=new Vector3()
  let best=Infinity,region=0
  for(const [k,{limbs}]of territories.entries()){
    bed.sample(k,.5,sample)
    let travel=0
    for(let j=1;j<limbs.length;j++)travel+=limbs[j-1].p.distanceTo(limbs[j].p)
    const score=sample.distanceTo(target)+.235*travel
    if(score<best){best=score;region=k}
  }
  return {bed,region}
}

function markVessels(network:VascularModel,lung:ReturnType<typeof visit>){
  const mask=new Int8BufferAttribute(new Int8Array(network.address.count),1)
  const limbs=lung.bed.territories[lung.region].limbs
  const next=new Map(limbs.slice(1).map((v,i)=>[limbs[i],v]))
  let index=network.branches.length
  for(const bed of network.beds.values())for(const stretch of bed.stretches){
    const followed=next.get(stretch[0])===stretch[1]
    for(const ring of network.sections[index++])for(const v of ring)mask.setX(v,followed?1:-1)
  }
  network.fluid.geometry.setAttribute('pulmonaryPath',mask)
}

function course(network:VascularModel){
  const steps=transit.slice(1).map(([to,end],i)=>{
    const [from,start]=transit[i]
    const branch=network.branches.find(b=>b.from===from&&b.to===to)
    if(!branch)throw Error('Missing passage '+from+' → '+to)
    return {branch,start,end}
  })
  const core=cardiacOrigin(network)
  const exchange=steps.find(s=>network.beds.has(s.branch.index))
  const lung=exchange&&visit(network.beds.get(exchange.branch.index)!)
  if(lung)markVessels(network,lung)
  const loops=pathsByBody[network.body]
  const segments=steps.map(({branch})=>branch.index)
  const drainage=network.branches.find(b=>b.from==='gut'&&b.to===transit[0][0])!
  const serve=segments[0]
  const returning=segments.at(-1)!
  const travel=loops.filter(loop=>loop.edges.some(e=>e.index===lung?.bed.branch))
  const passages=[serve,returning].flatMap((anchor,i)=>{
    const loop=travel.filter(path=>path.edges.some(e=>e.index===anchor))
      .sort((a,b)=>b.flow-a.flow)[0]
    if(!loop)return []
    const divide=steps.findIndex(s=>s.branch.from==='arch')
    const range=i===0?[drainage.index,...segments.slice(0,divide)]:segments.slice(divide)
    const at=range.filter(index=>loop.edges.some(e=>e.index===index))
    return [{loop,at:new Set(at),count:Math.ceil(loop.seconds*(i?40:62))}]
  })
  const covered=new Set(passages.flatMap(group=>[...group.at]))
  for(const loop of [...loops].sort((a,b)=>b.flow-a.flow)){
    const at=new Set<number>()
    for(const {index} of loop.edges){
      const {pool}=network.branches[index]
      if(covered.has(index)||network.exchange.has(index)||pool!=='artery'&&pool!=='vein')continue
      at.add(index)
      covered.add(index)
    }
    if(at.size)passages.push({loop,at,count:Math.min(4096,Math.ceil(loop.seconds*28))})
  }
  const supply=network.branches.find(b=>b.to===drainage.from)!
  const lengths=[0]
  const rows=drainage.stations
  for(let i=1;i<rows.length;i++)lengths.push(lengths[i-1]+rows[i].p.distanceTo(rows[i-1].p))
  function vein(t:number,p:Vector3){
    const distance=t*lengths.at(-1)!
    let i=1
    while(i<lengths.length-1&&lengths[i]<distance)i++
    const u=(distance-lengths[i-1])/(lengths[i]-lengths[i-1])
    return p.lerpVectors(rows[i-1].p,rows[i].p,u)
  }
  function portal(t:number) {
    const center=new Vector3()
    const u=ease(t,.79,1)
    const arc=.024*Math.sin(Math.PI*u)
    for(let j=-4;j<=4;j++){
      center.addScaledVector(vein(u+arc*j*.25,q),5-Math.abs(j))
    }
    return center.divideScalar(25)
  }
  const q=new Vector3()
  function point(t:number,p:Vector3,motion?:Motion) {
    const {branch,start,end}=steps.find(s=>t<s.end)??steps.at(-1)!
    const u=Math.max(0,Math.min(1,(t-start)/(end-start)))
    const channel=motion?.heart?.center(branch.index,u,0,p)
    if(channel!=null)return channel
    const r=motion&&lung?.bed.branch===branch.index ? lung.bed.sample(lung.region,u,p) : branch.sample(u,p)
    if(motion)chestPoint(p,core,motion.vital.lung.breath,p)
    return r
  }
  // Frame the local length of the vessel without pumping the zoom on every heartbeat.
  const distance=[0]
  const last=new Vector3()
  point(0,last)
  for(let i=1;i<=192;i++){
    point(i/192,q)
    distance.push(distance[i-1]+last.distanceTo(q))
    last.copy(q)
  }
  function sweep(t:number) {
    const mid=t*(distance.length-1)
    const radius=.096*(distance.length-1)
    let length=0
    for(let i=Math.max(1,Math.ceil(mid-radius+.5));i<=Math.min(distance.length-1,mid+radius+.5);i++)
      length+=(distance[i]-distance[i-1])*(1+Math.cos(Math.PI*(i-.5-mid)/radius))*.5
    return length
  }
  function camera(junction:Framing,t:number,portrait:number,motion?:Motion) {
    const center=new Vector3()
    const turn=ease(t,.14,.38)
    const returnTrip=ease(t,.439,.693)
    const amount=ease(t,0,.159)
    const through=motion?ease(t,.17,.344)*(1-ease(t,.548,.724)):0
    const arc=(.021+.022*turn-.01*returnTrip+.003*through)*ease(t,0,.045)*(lung?1-.26*through:1)
    let weight=0
    for(let i=-6;i<=6;i++){
      const w=1+Math.cos(Math.PI*i/7)
      point(t+i*arc/6,q,motion)
      center.addScaledVector(q,w)
      weight+=w
    }
    center.divideScalar(weight)
    const field=.129+.049*amount-.042*turn+.029*ease(t,.479,.587)+.09*ease(t,.602,.811)+(lung?.036:.003)*through
    const focus=ease(t,0,inflow*.5)*(1-ease(t,outflow-.14,outflow))
    const span=field*(1-focus*(1-.674*through)*(.364-.336*ease(sweep(t)/field,.31,1.23)))
    return {
      center,span:span*portrait,shift:junction.shift,
      yaw:junction.yaw-.63*amount-.19*turn+.65*returnTrip,
      pitch:junction.pitch+.112*turn-.13*returnTrip,
    }
  }
  return {steps,camera,point,drainage,portal,supply,lung,passages}
}

const courses=new WeakMap<VascularModel,ReturnType<typeof course>>()

export function circulationView(network:VascularModel) {
  let view=courses.get(network)
  if(!view){
    view=course(network)
    courses.set(network,view)
  }
  return view
}

export function passageLight(network:VascularModel,t:number) {
  const strength=ease(t,-.34,-.219)*(1-ease(t,.706,.895))
  const entry=1-ease(t,-.005,.215)
  const emphasis=new Float32Array(network.branches.length).fill(1-(.684+.175*entry)*strength)
  const {drainage,supply,steps}=circulationView(network)
  emphasis[supply.index]+=strength*(1-ease(t,-.14,-.037))*1.8
  emphasis[drainage.index]+=strength*entry*1.8
  for(const {branch,start,end}of steps){
    const weight=ease(t,start-.128,start)*(1-ease(t,end,end+.148))
    emphasis[branch.index]+=strength*(.287+(1.147+.29*entry)*weight)
  }
  return emphasis
}

export function organLight(network:VascularModel,{organ,weight}:{organ:string,weight:number}){
  return Float32Array.from(network.branches,b=>{
    const direct=b.from===organ||b.to===organ
    const related=organ==='liver'&&(b.from==='hepatic'||b.to==='portal')
    return 1-weight*(direct?0:related?.26:1)
  })
}

export function renalLight(net:VascularModel,weight:number,base?:Float32Array){
  if(!weight)return base
  const target=net.kidneys.find(k=>k.side==='l')?.bed
  if(!target)return base
  return Float32Array.from(net.branches,b=>{
    const value=base?.[b.index]??1
    const signal=b.index===target.index?2.44:b.to===target.from?1.94:b.from===target.to?1.49:.309
    return value+(signal-value)*weight
  })
}
