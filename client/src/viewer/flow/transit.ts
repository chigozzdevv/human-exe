import {Vector3} from 'three'
import {ease} from '../atlas/journey.ts'
import {sectionAt,type Station,type streamlines} from './capillaries.ts'
import {approachTime} from './streamline.ts'
import {bend,lanes} from './lumen.ts'
import {scatter,seed} from './particles.ts'

type Line=ReturnType<typeof streamlines>[number]
type Ends={path:Station[],lengths:number[],inlet:number,outlet:number}
type Ring={x:Vector3,y:Vector3}
type Kind='cell'|'plasma'
type Visit=(point:Vector3,axis:Vector3,radius:number,id:number,near:boolean,index:number,age:number,opacity:number)=>void

export const corticalCells=6
export const corticalSolutes=49
const rate=.206
const soluteRate=.281
const spacing=54.6
const fork=-55
const start=(kind:Kind)=>kind==='cell'?-90:-67
const end=60
const join=400
const span=40
const wrap=(i:number,n:number)=>i-n*Math.floor(i/n)
const order=Array.from({length:corticalSolutes},(_,i)=>i).sort((i,j)=>scatter(i+45)-scatter(j+45))

export function cellDepth(i:number,clock:number){
  const turns=i/corticalCells+clock*rate
  return spacing*(turns-Math.floor(turns)-.5)
}
export function soluteDepth(i:number,clock:number){
  const turns=scatter(i+45)+clock*soluteRate
  return turns-Math.floor(turns)
}
export function soluteFade(t:number){
  return Math.sqrt(Math.sin(Math.PI*t))
}
export function soluteRing(i:number){
  return .831+.026*scatter(i+14)
}

function itinerary(line:Line,stations:Station[]){
  const {route,steps}=line
  const entry=route.indexOf(stations[0]),exit=route.indexOf(stations.at(-1)!)
  const outlet=route.findIndex(n=>n.v.x===545)
  const feeder=route.findIndex(n=>n.v.x===join)
  if(outlet<=feeder||feeder<0||entry!==-1&&exit-entry!==80)throw Error('Broken cortical passage')
  const inner=route.map(({v,r,clearance})=>({v,r:Math.min(r,clearance??r)}))
  const before=steps[outlet],after=steps.at(-1)!
  const first=steps[entry],last=steps[exit]
  const knots=route.slice(0,outlet+1).map(node=>node.v.x)
  const change=(a:number,b:number,f:number)=>a+f*(b-a)
  const half=(kind:Kind)=>kind==='cell'?span/(2*spacing*rate):.5/soluteRate
  function travel(t:number,kind:Kind,out:Vector3){
    let d=0
    if(entry===-1)d=change(before,after,(t-fork)/(end-fork))
    else{
      const h=half(kind)
      if(t< -h)d=change(before,first,(t-fork)/(-h-fork))
      else if(t>h)d=change(last,after,(t-h)/(end-h))
      else{
        const x=Math.min(80,Math.max(0,40*(1+t/h))),i=Math.min(79,Math.floor(x))
        const a=stations[i],b=stations[i+1]
        out.lerpVectors(a.v,b.v,x-i)
        return change(a.r,b.r,x-i)
      }
    }
    const radius=sectionAt(inner,steps,d,out)
    if(entry!==-1&&Math.abs(t)<half(kind)+.095){
      const edge=stations[t<0?0:80]
      return change(edge.r,radius,ease(out.distanceTo(edge.v),0,.19*edge.r))
    }
    return radius
  }
  function center(t:number,speed:number,kind:Kind,out:Vector3){
    if(t>=fork)return travel(t,kind,out)
    const lead=start(kind)
    const u=(t-lead)/(fork-lead)
    const x=u>0?join+145*u*u+Math.min(16,speed)*(t-lead)*(1-u):join+speed*(t-lead)
    const r=sectionAt(inner,knots,Math.max(x,knots[0]),out)
    if(x<=join)out.y+=(bend(x)-out.y)*ease(x,-550,-450)*(1-ease(x,375,join))
    return r
  }
  const beforeFork=new Vector3(),afterFork=new Vector3(),dir=new Vector3(),normal=new Vector3(0,1,0)
  const sides:Vector3[]=[]
  const resolution=7
  for(let j=0;j<=(end-fork)*resolution;j++){
    const age=fork+j/resolution
    center(age-.14,1,'cell',beforeFork)
    center(Math.min(end,age+.14),1,'cell',afterFork)
    dir.subVectors(afterFork,beforeFork).normalize()
    normal.addScaledVector(dir,-normal.dot(dir)).normalize()
    sides.push(normal.clone())
  }
  function lateral(age:number,p:Vector3){
    const u=Math.min(sides.length-1,Math.max(0,(age-fork)*resolution))
    const i=Math.min(sides.length-2,Math.floor(u))
    p.lerpVectors(sides[i],sides[i+1],u-i)
  }
  return {line,center,entry,half,lateral}
}

export function soluteIndex(id:number,index:number){
  return id%2!==0?index:index+corticalSolutes
}

function extension({path,lengths,inlet,outlet}:Ends){
  const length=lengths.at(-1)!
  const start=lengths[inlet],stop=lengths[outlet]
  const inTime=approachTime(start,1,68),outTime=approachTime(length-stop,36,105)
  function place(before:boolean,t:number,p:Vector3,axis:Vector3){
    const d=before?start*(1-inTime.position(t)):stop+(length-stop)*outTime.position(t)
    const r=sectionAt(path,lengths,d,p)
    sectionAt(path,lengths,d+.1,axis)
    axis.sub(p).normalize()
    return r
  }
  return {start:inTime.elapsed,stop:outTime.elapsed,place}
}

function pool(legs:ReturnType<typeof itinerary>[],core:boolean,share:number,ring:Ring,distal:ReturnType<typeof extension>){
  const options=legs.filter(s=>(s.entry>=0)===core)
  const laneIds=lanes.map((_,k)=>k).filter(k=>(k%3===0&&k<30)===core)
  const weights:number[]=[]
  let total=0
  for(const {line} of options)weights.push(total+=line.fraction)
  if(!options.length)throw Error('The cortical bed needs a measured path and a collateral path')
  function track(id:number){
    const x=seed(id*137+131)*total
    return options[weights.findIndex(w=>w>x)]??options.at(-1)!
  }
  const p=new Vector3(),ahead=new Vector3(),axis=new Vector3()
  const y=new Vector3(),z=new Vector3(),up=new Vector3(0,1,0)
  // Unroll the specimen clock so a parcel has the same identity before and after the measured segment.
  function visit(kind:Kind,time:number,send:Visit,stride:number,focus?:Vector3,reach=0){
    const blood=kind==='cell'
    const n=blood?corticalCells:corticalSolutes
    const cadence=(blood?rate:soluteRate)*(core?1:total/share)
    const speedMin=blood?2.82:14.9
    const lead=start(kind)
    const first=Math.floor((-time+lead-(950+distal.start)/speedMin)*cadence*n)-n
    const last=Math.ceil((-time+end+distal.stop)*cadence*n)+n
    const bias=core?0:.33
    for(let i=Math.ceil(first/stride)*stride;i<=last;i+=stride){
      const id=2*i+Number(core)
      const slot=wrap(i,n)
      const index=blood?slot:order[slot]
      const phase=blood?i/n:Math.floor(i/n)+scatter(index+45)
      const age=(phase-.5+bias)/cadence+time
      if(age>end+distal.stop)continue
      const [a,b]=lanes[laneIds[wrap(i,laneIds.length)]]
      const distance=blood?Math.hypot(a,b):32*Math.sqrt(seed(i+86))
      const speed=blood?4.34*(1-.47*(a*a+b*b)/1296):21*(1-.28*(distance/32)**2)
      const x=join+speed*(age-lead)
      const before=x< -550,after=age>end
      if(before&&x< -550-distal.start)continue
      if(!before&&age<lead&&focus&&Math.abs(x-focus.x)>reach+50)continue
      const path=track(i)
      let radius:number,opacity=1
      if(before||after){
        const u=before?-550-x:age-end
        radius=distal.place(before,u,p,axis)
        opacity=1-ease(u/(before?distal.start:distal.stop),.96,1)
      }else{
        radius=path.center(age,speed,kind,p)
        path.center(Math.min(end,age+.133),speed,kind,ahead)
        path.center(age-.133,speed,kind,axis)
        axis.subVectors(ahead,axis).normalize()
      }
      if(focus&&p.distanceToSquared(focus)>(reach+50)**2)continue
      const align=ease(p.x,join,533)
      const twist=.105*Math.sin(.0094*p.x-.412*time)+.069*Math.cos(1.34*time-.014*p.x)
      const phi=(blood?Math.atan2(b,a):id*2.114)+twist
      const width=Math.min(32,Math.max(0,radius-(blood?5.1:1.28))*.64)
      const split=ease(age,lead,fork-1)
      const relax=1-ease(age,end-3.3,end)
      const ringGap=core?ease(Math.abs(age),path.half(kind),path.half(kind)+.22):1
      const offset=distance*(1+split*(width/32-1))
      const delta=Math.min(offset,Math.max(0,radius-(blood?4.7:.64)))*ease(x,-700,-550)*relax*ringGap
      if(delta>.0001){
        path.lateral(age,y)
        y.lerp(up,1-split)
        y.addScaledVector(axis,-axis.dot(y)*align).normalize()
        z.crossVectors(axis,y).normalize()
        p.addScaledVector(y,delta*Math.cos(phi)).addScaledVector(z,delta*Math.sin(phi))
      }
      const near=core&&Math.abs(age)<=path.half(kind)
      if(core&&!blood){
        const angle=2.41*index+time*.33
        const reach=1-ease(Math.abs(age),path.half(kind),path.half(kind)+.095)
        const d=radius*soluteRing(index)*reach
        p.addScaledVector(ring.x,Math.cos(angle)*d).addScaledVector(ring.y,Math.sin(angle)*d)
      }
      send(p,axis,radius,id,near,index,age,opacity)
    }
  }
  return {total,track,core,visit}
}

export function corticalTransit(lines:Line[],stations:Station[],ends:Ends,ring:Ring={x:new Vector3(0,1,0),y:new Vector3(0,0,1)}){
  const legs=lines.map(line=>itinerary(line,stations))
  const share=legs.filter(s=>s.entry>=0).reduce((a,s)=>a+s.line.fraction,0)
  if(!(share>0&&share<1))throw Error('Cortical exchange requires perfusion')
  const distal=extension(ends)
  function capacity(kind:Kind,stride:number){
    const cells=kind==='cell'
    const slots=cells?corticalCells:corticalSolutes
    const duration=end+distal.stop-start(kind)+(950+distal.start)/(cells?2.82:14.9)
    const total=slots*(duration*(cells?rate:soluteRate)/share+4)+8
    return Math.ceil(total/stride)+2
  }
  const feeds=[pool(legs,true,share,ring,distal),pool(legs,false,share,ring,distal)]
  function each(kind:Kind,clock:number,emit:Visit,stride=1,focus?:Vector3,reach=0){
    if(!Number.isInteger(stride)||stride<1||!Number.isFinite(clock))throw RangeError('Invalid cortical sample')
    for(const flow of feeds)flow.visit(kind,clock,emit,stride,focus,reach)
  }
  return {each,share,legs,feeds,capacity}
}
