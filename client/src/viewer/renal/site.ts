import {CatmullRomCurve3,Matrix4,Vector3} from 'three'
import reference from '../../../../data/parameters/nephron.json' with {type:'json'}
import type {Body} from '#player'
import {tissueFrame} from '../micro/window.ts'
import {proximal,returnTip,supplyTip} from './paths.ts'

export const reach=628
export const unit=reference.displayUnitMicrometres*1e-6

export function cortex(body:Body,side:'l'|'r'){
  return new Vector3().fromArray(reference[body][side]).multiplyScalar(.001)
}

export function papillaAt(body:Body,side:'l'|'r'){
  return new Vector3().fromArray(reference[body].papilla[side]).multiplyScalar(.001)
}

type Opening={p:Vector3,n:Vector3,center:Vector3,radius:number}

export function site(tuft:Vector3,papilla:Vector3,ports:[Opening,Opening]){
  const [{p:pole},{p:venous}]=ports
  const inward=papilla.clone().sub(tuft)
  const right=inward.clone().setY(0).normalize()
  if(right.lengthSq()<.99||inward.length()<.003)throw Error('Invalid cortical origin')
  const up=new Vector3(0,1,0)
  const front=right.clone().cross(up)
  const yaw=Math.atan2(front.x,front.z)
  const world=new Matrix4().makeBasis(right,up,front).scale(new Vector3(unit,unit,unit))
  world.setPosition(tuft)
  const local=world.clone().invert()
  const place=(p:Vector3)=>p.clone().applyMatrix4(world)
  const at=(x:number,y:number,z:number)=>new Vector3(x,y,z).applyMatrix4(world)
  const axis=inward.normalize()
  const height=up.clone().addScaledVector(axis,-axis.y).normalize()
  const across=axis.clone().cross(height)
  const depth=tuft.distanceTo(papilla)
  function point(t:number,h:number,z=0) {
    return tuft.clone().lerp(papilla,t).addScaledVector(height,h*depth).addScaledVector(across,z*depth)
  }
  function coil(start:number,h:number,turn:number){
    return Array.from({length:62},(_,i)=>{
      const t=i/61,a=t*Math.PI*5*turn
      const envelope=Math.sin(Math.PI*t)
      const angle=a+.27*envelope*Math.sin(.78*a+.8)
      const radius=.018+.005*envelope*Math.sin(1.28*a+turn)
      const axial=start+.16*t+radius*Math.cos(angle)
      const rise=h+(t-.5)*.061+.015*envelope*Math.sin(angle+.731*turn)
      const lateral=radius*Math.sin(angle)+.009*envelope*Math.cos(.53*angle+.34*turn)
      return point(axial,rise,lateral)
    })
  }
  const curve=(...points:Vector3[])=>{
    const path=new CatmullRomCurve3(points)
    path.arcLengthDivisions=1200
    return path
  }
  const start=place(supplyTip)
  const rim=(side:number)=>{
    const {center,n}=ports[side]
    return [center,center.clone().addScaledVector(n,.00085)]
  }
  const departure=rim(0)
  const inlet=curve(pole,...departure,departure[1].clone().lerp(start,.57).addScaledVector(front,-.0011),
    at(151,208,-148),at(78,122,-35),start)
  const convoluted=coil(.085,.046,1)
  const descending=[point(.52,.084,.009),point(.72,.074,.009),point(.8,.054,.023)]
  const ascending=[point(.72,.025,.04),point(.33,.004,.052),point(.177,-.023,.056)]
  const tubule=curve(place(proximal.getPointAt(1)),at(96,-60.46,3.47),at(132,-44,6),
    ...convoluted,...descending,...ascending,...coil(.12,-.055,-1),point(.61,-.042),papilla)
  tubule.arcLengthDivisions=7200
  const distances=tubule.getLengths()
  function window(point:Vector3,t:number){
    const knot=tubule.points.indexOf(point)+t
    const f=knot*(distances.length-1)/(tubule.points.length-1)
    const i=Math.floor(f)
    const offset=distances[i]+(distances[i+1]-distances[i])*(f-i)
    return tissueFrame(tubule,offset/tubule.getLength(),yaw)
  }
  const wall={proximal:window(tubule.points[2],.497),ascending:window(ascending[0],.81)}
  function peritubular(frame:typeof wall.proximal){
    return [-228,-147,-81,0,81,147,228].map(x=>{
      const edge=Math.max(0,Math.abs(x)-82)
      const u=frame.distance+frame.direction*x*1e-6/tubule.getLength()
      const center=tubule.getPointAt(u).applyMatrix4(frame.local)
      center.y-=35+.0025*edge**2
      center.z-=.0047*edge**2
      return center.applyMatrix4(frame.world)
    })
  }
  const first=peritubular(wall.proximal)
  const elbow=at(116,-80,-26.5)
  const inletBend=first[0].distanceTo(elbow)>.00018?[at(144,-78,-66)]:[]
  const outlet=curve(place(returnTip),elbow,...inletBend,...first,point(.18,-.109,-.052),point(.271,-.084,.093),
    ...peritubular(wall.ascending),point(.5,-.029,.008),point(.56,-.054,-.044),...rim(1).reverse(),venous)
  outlet.arcLengthDivisions=6800
  for(const frame of Object.values(wall)){
    const anchor=frame.center.clone().addScaledVector(new Vector3().setFromMatrixColumn(frame.world,1),-35)
    const i=outlet.points.findIndex(p=>p.distanceTo(anchor)<1e-9)
    if(i<1)throw Error('Missing capillary at renal tissue')
    for(let j=-24;j<=24;j++)frame.blood.push(outlet.getPoint((i+j/12)/(outlet.points.length-1)).applyMatrix4(frame.local))
  }
  function junction(path:CatmullRomCurve3,k:number,index:number){
    const dist=path.getLengths()
    const t=index*(dist.length-1)/(path.points.length-1)
    const i=Math.floor(t)
    const u=dist[i]+(dist[i+1]-dist[i])*(t-i)
    const length=k?u:path.getLength()-u
    const radius=ports[k].radius
    const reach=k?point(.56,-.054,-.044).distanceTo(venous)*.67:length*.78
    function delta(d:number){
      return Math.max(0,radius-unit*(k?2.958:3.11))*Math.min(1,Math.max(0,1-(length-d)/reach))**1.13
    }
    return {length,delta,edge:[] as Vector3[]}
  }
  const joins={inlet:junction(inlet,0,1),outlet:junction(outlet,1,outlet.points.length-2)}
  const paths={inlet,outlet,tubule}
  const lengths={inlet:inlet.getLength()/unit,outlet:outlet.getLength()/unit,tubule:tubule.getLength()/unit}
  function extend(kind:keyof typeof lengths,distance:number,p:Vector3) {
    const t=Math.min(1,Math.max(0,distance/lengths[kind]))
    return paths[kind].getPointAt(kind==='inlet'?1-t:t,p).applyMatrix4(local)
  }
  return {tuft,papilla,pole,venous,world,local,yaw,wall,inlet,outlet,tubule,lengths,extend,joins}
}

export type Site=ReturnType<typeof site>
