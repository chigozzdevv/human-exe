import { Vector3 } from 'three'
import type { Handoff } from '../../player/transit.ts'
import { approach,ease,type Framing } from '../atlas/journey.ts'
import { circulationView,passageLight,type Motion } from '../flow/course.ts'
import type { VascularModel } from '../flow/routes.ts'
import { cardiacOrigin,chestPoint } from '../heart/motion.ts'

const junctions={
  gastric:['arch','archL','distal','abdomen'],
  brachial:['arch','archL','distal','lSub','lHand'],
  renal:['arch','archL','distal','abdomen','renal','lKidney'],
  forearm:['lPalm','lConfluence','svc','ra'],
  thigh:['lAnkle','lCava','iliacReturn','rGonadReturn','renalReturn','ivc','ra'],
  duct:['lConfluence','svc','ra'],
}
type Path=keyof typeof junctions
function segment(network:VascularModel,name:Path){
  const nodes=junctions[name]
  const muscle=name==='brachial'?network.muscles.find(u=>u.arm&&u.side==='l'):undefined
  if(name==='brachial'&&!muscle)throw Error('Missing forearm circulation')
  const marks=[0],axes:number[][]=[],ends:number[]=[]
  const route=nodes.slice(1).map((to,i)=>{
    const branch=network.branches.find(b=>b.from===nodes[i]&&b.to===to)
    if(!branch)throw Error('Missing blood flow from '+nodes[i]+' to '+to)
    const axis=[0]
    for(let k=1;k<branch.stations.length;k++)axis.push(axis[k-1]+branch.stations[k].p.distanceTo(branch.stations[k-1].p))
    let distance=axis.at(-1)!
    if(muscle&&branch===muscle.supply.branch){
      const at=branch.stationAt(muscle.supply.t),k=Math.floor(at)
      distance=axis[k]+(at-k)*(axis[k+1]-axis[k])
    }
    ends.push(distance)
    marks.push(marks.at(-1)!+distance**.78)
    axes.push(axis)
    return branch
  })
  const total=marks.at(-1)!
  for(let i=1;i<marks.length;i++)marks[i]/=total
  const q=new Vector3(),heart=cardiacOrigin(network)
  function point(t:number,p:Vector3,start=0){
    const i=Math.min(route.length-1,marks.findLastIndex(x=>t>=x))
    const u=(t-marks[i])/(marks[i+1]-marks[i])
    const branch=route[i],axis=axes[i]
    let distance=ends[i]*u
    if(i===0&&start>0){
      const at=branch.stationAt(start),k=Math.min(axis.length-2,Math.floor(at))
      distance+=(1-u)*(axis[k]+(at-k)*(axis[k+1]-axis[k]))
    }
    let lo=0,hi=axis.length-1
    while(hi-lo>1){
      const j=(lo+hi)>>1
      if(axis[j]<distance)lo=j
      else hi=j
    }
    branch.sampleAt(lo+(distance-axis[lo])/(axis[hi]-axis[lo]),p)
  }
  function follow(chest:Framing,t:number,portrait:number,motion:Motion,start:number) {
    const center=new Vector3()
    const arc=.067*Math.sin(Math.PI*t)
    for(let i=-5;i<=5;i++){
      point(t+i*arc/5,q,start)
      center.addScaledVector(q,6-Math.abs(i))
    }
    center.divideScalar(36)
    chestPoint(center,heart,motion.vital.lung.breath,center)
    const entering=name!=='renal'&&name!=='gastric'&&name!=='brachial'
    const x=entering?1-t:t
    const blend=ease(x,0,.214)
    const span=entering?.186+.112*Math.sin(t*Math.PI):name==='brachial'?.228-.138*ease(t,.38,1):.169
    const target=approach(chest,center,span*portrait,blend,.93*x-.26,.09)
    return {...target,center:center.lerp(chest.center,1-blend)}
  }
  return {follow,point,route,marks,muscle}
}

const paths=new WeakMap<VascularModel,Partial<Record<Path,ReturnType<typeof segment>>>>()
export function circuitPath(network:VascularModel,name:Path) {
  let cache=paths.get(network)
  if(!cache){
    cache={}
    paths.set(network,cache)
  }
  return cache[name]??=segment(network,name)
}

function recirculation(net:VascularModel,base:Framing,path:Handoff,portrait:number,motion:Motion) {
  const view=circulationView(net)
  const core=cardiacOrigin(net)
  const center=new Vector3()
  const toward=path.renal
  const sweep=ease(path.t,.156,.454)
  const zoom=ease(toward,.048,.972)
  const turn=ease(path.t+.368*toward,.179,1.079)
  view.point(path.t,center,motion)
  if(toward){
    circuitPath(net,'renal').point(toward,center)
    chestPoint(center,core,motion.vital.lung.breath,center)
  }
  center.lerp(core,(.54+.18*sweep)*(1-ease(toward,0,.46)))
  const span=(.349-.106*sweep+.072*ease(path.t,.5,.689))*(.089/.315)**zoom
  return approach(base,center,span*portrait,path.weight,.228+2.72*turn,.108)
}

export function circuitPose(net:VascularModel,base:Framing,aspect:number,path:Handoff,motion:Motion,inlet?:number) {
  const portrait=1/Math.min(1,aspect**.81)
  if(path.returning)return recirculation(net,base,path,portrait,motion)
  const start={...base,yaw:.42,pitch:.065,shift:0}
  const chest=circulationView(net).camera(start,path.t,portrait,motion)
  let target=chest
  if(path.gastric!=null)target=circuitPath(net,'gastric').follow(chest,ease(path.gastric,0,.645),portrait,motion,0)
  if(path.brachial!=null)target=circuitPath(net,'brachial').follow(chest,path.brachial,portrait,motion,0)
  if(path.renal)target=circuitPath(net,'renal').follow(chest,path.renal,portrait,motion,0)
  if(path.entry&&path.entry.progress<1){
    const {region,progress}=path.entry
    const first=region==='duct'?0:inlet??(region==='thigh'?.69:.22)
    target=circuitPath(net,region).follow(chest,progress,portrait,motion,first)
  }
  return approach(base,target.center,target.span,path.weight,target.yaw,target.pitch)
}

export function circuitLight(net:VascularModel,{t,weight,renal,gastric,entry,brachial,returning}:Handoff){
  const light=passageLight(net,t)
  if(returning){
    for(const {branch,start,end}of circulationView(net).steps)
      if(start>=.718||end<=.066)light[branch.index]=.18
  }
  if(renal||gastric!=null||brachial!=null||entry&&entry.progress<1){
    const {route,marks,muscle}=circuitPath(net,entry?.region??(gastric!=null?'gastric':brachial!=null?'brachial':'renal'))
    const x=gastric!=null?ease(gastric,0,.645):entry?.progress??brachial??renal
    const amount=ease(entry?1-x:x,0,.17)
    for(let i=0;i<light.length;i++)light[i]+=(.124-light[i])*amount
    for(const [k,e] of route.entries()){
      const intensity=ease(x,marks[k]-.147,marks[k])*(1-ease(x,marks[k+1],marks[k+1]+.151))
      light[e.index]+=amount*(.288+1.435*intensity)
    }
    if(renal){
      const bed=net.kidneys.find(k=>k.side==='l')?.bed
      if(bed)light[bed.index]+=1.9*ease(renal,.78,1)
    }
    if(muscle)light[muscle.bed.index]+=1.84*ease(x,.864,1)
  }
  for(let i=0;i<light.length;i++)light[i]=1+(light[i]-1)*weight
  return light
}
