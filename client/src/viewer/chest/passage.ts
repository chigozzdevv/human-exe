import { BufferGeometry,Float32BufferAttribute,Vector3 } from 'three'
import type { Vitals } from '../../simulation/vitals.ts'
import { passed } from '../../simulation/perfusion.ts'
import { axialScale,redRadius } from '../flow/erythrocyte.ts'
import { fraction,scatter,seed } from '../flow/particles.ts'
import type { Chest } from './fit.ts'
import type { AcinarConnection } from './connection.ts'
import { plexus } from './plexus.ts'

type Unit=Chest['sides'][number]

function junctionNormals(points:Vector3[],index:number[]){
  const sums=new Float32Array(points.length*3)
  const ab=new Vector3(),ac=new Vector3(),normal=new Vector3()
  function add(k:number,weight:number){
    sums[3*k]+=normal.x*weight
    sums[3*k+1]+=normal.y*weight
    sums[3*k+2]+=normal.z*weight
  }
  for(let i=0;i<index.length;i+=3){
    const a=index[i],b=index[i+1],c=index[i+2]
    ab.subVectors(points[b],points[a])
    ac.subVectors(points[c],points[a])
    normal.crossVectors(ab,ac)
    const area=normal.length()
    if(!area)continue
    normal.divideScalar(area)
    const dot=ab.dot(ac)
    const angleA=Math.atan2(area,dot),angleB=Math.atan2(area,ab.lengthSq()-dot)
    add(a,angleA)
    add(b,angleB)
    add(c,Math.PI-angleA-angleB)
  }
  for(let i=0;i<sums.length;i+=3)normal.fromArray(sums,i).normalize().toArray(sums,i)
  return new Float32BufferAttribute(sums,3)
}

export function microscopicWall({region:unit,bloodWall:source}:Unit){
  const inverse=unit.tap.frame.clone().invert()
  const points:Vector3[]=[],index:number[]=[],levels:number[]=[]
  const {capillaries:first,initial,last,rows,phase}=unit
  const template=plexus()
  for(const p of template.points)points.push(p)
  for(let i=initial;i<last;i++)points.push(new Vector3().fromBufferAttribute(source.attributes.position,i).applyMatrix4(inverse))
  for(const [i,row]of rows.entries())for(const j of row)levels[j-first]=phase[i]
  const mouths=new Map<number,number>()
  for(const [i,b]of unit.ends.entries())for(const k of b.rim){
    mouths.set(k,points.push(new Vector3().fromBufferAttribute(source.attributes.position,k).applyMatrix4(inverse))-1)
    levels.push(unit.tap.ports[i].time)
  }
  for(let i=unit.first;i<unit.limit;i++){
    const j=source.index!.getX(i)
    const vertex=j>=first&&j<last?j-first:mouths.get(j)
    if(vertex===undefined)throw Error('Pulmonary wall lies outside its registered vessel')
    index.push(vertex)
  }
  const wall=new BufferGeometry()
  wall.setAttribute('position',new Float32BufferAttribute(points.flatMap(p=>p.toArray()),3))
  wall.setIndex(index)
  wall.setAttribute('normal',junctionNormals(points,index))
  wall.setAttribute('station',new Float32BufferAttribute(levels,1))
  return wall
}

function stalk(unit:AcinarConnection,side:number){
  const inverse=unit.tap.frame.clone().invert()
  const points:Vector3[]=[],time:number[]=[],width:number[]=[]
  const end=unit.ends[side]
  let total=0
  const bed=plexus().bed
  for(let j=end.points.length-1;j>=0;j--){
    const p=end.points[j].clone().applyMatrix4(inverse)
    const r=end.radius[j]*1e6
    if(points.length){
      const a=width.at(-1)!
      const area=(r*r+r*a+a*a)/(3*4.64**2)
      total+=p.distanceTo(points.at(-1)!)*area/bed.volume
    }
    points.push(p)
    width.push(r)
    time.push(total)
    if(p.length()>1200)break
  }
  function sample(t:number,position:Vector3,axis:Vector3,radial:number,angle:number){
    let i=0
    while(i<time.length-2&&time[i+1]<t)i++
    const a=points[i],b=points[i+1],r=width[i],dr=width[i+1]-r
    const w=(t-time[i])/(time[i+1]-time[i])
    const u=dr>.0001?(Math.cbrt(r**3+w*((r+dr)**3-r**3))-r)/dr:w
    const distance=Math.max(0,r+dr*u-5.8)*radial
    position.lerpVectors(a,b,u)
    position.y+=Math.cos(angle)*distance
    position.z+=Math.sin(angle)*distance
    axis.subVectors(b,a).normalize()
    if(!side)axis.negate()
  }
  return {sample,total}
}

export function redCells(unit:Unit,count=384){
  const {bed}=plexus()
  const left=stalk(unit.region,0),right=stalk(unit.region,1)
  const cells=Array.from({length:count},(_,i)=>{
    const path=bed.route(i)
    const total=path.duration+left.total+right.total
    const n=Math.max(1,Math.round(total*1.56))
    return Array.from({length:n},(_,j)=>({path,total,shift:(j+seed(i))/n,angle:i*2.39,radial:Math.sqrt(scatter(i))*.84}))
  }).flat()
  const a=bed.joints[bed.inlet],b=bed.joints[bed.outlet]
  function advance(i:number,clock:number,p:Vector3,axis:Vector3){
    const {path,shift,total,angle,radial}=cells[i]
    const t=fraction(shift+clock/total)*total-left.total
    if(t<0){
      left.sample(-t,p,axis,radial,angle)
      return 0
    }
    if(t>path.duration){
      right.sample(t-path.duration,p,axis,radial,angle)
      return 1
    }
    return path.advect(t/path.duration,p,axis)
  }
  function width(p:Vector3){
    const d=Math.min(p.distanceToSquared(a),p.distanceToSquared(b))
    if(d<900)return .658
    if(Math.abs(p.x)>186)return .968
    return .658+.183*Math.min(1,(d-900)/1280)
  }
  function phase(state:Vitals){
    return passed(unit.bed,state)*60/unit.bed.flow
  }
  // Select a perfused segment facing the lens and use its transit times for the slow close-up.
  const focus=bed.joints[bed.front]
  const options:{index:number,enter:number,exit:number,distance:number}[]=[]
  let nearest=Infinity
  for(const [i,{path,shift,total}] of cells.entries()){
    for(let j=1;j<path.ids.length;j++){
      const start=bed.joints[path.ids[j-1]],end=bed.joints[path.ids[j]]
      const d=start.distanceToSquared(focus)+end.distanceToSquared(focus)
      if(d>nearest&&start!==focus&&end!==focus)continue
      nearest=Math.min(d,nearest)
      options.push({index:i,distance:d,enter:left.total+path.time[j-1]-shift*total,exit:left.total+path.time[j]-shift*total})
    }
  }
  const center=new Vector3(),point=new Vector3(),normal=new Vector3()
  function clear({index,enter,exit}:typeof options[number]){
    for(let step=0;step<=8;step++){
      const t=enter+(exit-enter)*(.23+.54*step/8)
      advance(index,t,center,normal)
      const r=width(center)
      for(let j=0;j<cells.length;j++){
        if(index===j)continue
        advance(j,t,point,normal)
        if(point.distanceToSquared(center)<(redRadius*(r+width(point))+.42)**2)return false
      }
    }
    return true
  }
  options.sort((x,y)=>x.distance-y.distance)
  const {index,enter,exit}=options.find(clear)??options[0]
  const nearby:number[]=[]
  advance(index,(enter+exit)/2,center,normal)
  for(let i=0;i<cells.length;i++)if(i!==index){
    advance(i,(enter+exit)/2,point,normal)
    if(center.distanceToSquared(point)<48**2)nearby.push(i)
  }
  function neighbors(clock:number,p:Vector3,limit:number){
    return nearby.map(i=>{
      const position=new Vector3(),axis=new Vector3()
      const saturation=advance(i,clock,position,axis)
      return {i,position,axis,saturation,distance:position.distanceToSquared(p)}
    }).sort((a,b)=>a.distance-b.distance).slice(0,limit)
  }
  function track(progress:number){
    const position=new Vector3(),axis=new Vector3()
    const clock=enter+(exit-enter)*(.23+.54*progress)
    const saturation=advance(index,clock,position,axis)
    const radius=width(position)
    return {index,clock,position,axis,saturation,width:radius,length:axialScale(radius)}
  }
  return {advance,count:cells.length,width,phase,track,neighbors}
}
