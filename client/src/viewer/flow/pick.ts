import { Box3, Matrix4, Triangle, Vector3, Vector4, type BufferGeometry, type Mesh, type Ray } from 'three'
import { regionalFlow } from '../../simulation/perfusion.ts'
import type { Bed } from '../arbor/bed.ts'
import type { Vitals } from '../../simulation/vitals.ts'
import { airPoint } from '../chest/motion.ts'
import { cardiacOrigin, chestPoint, respiratoryRange } from '../heart/motion.ts'
import { articulate, posePoint, type Posture } from '../muscle/joints.ts'
import type { VascularModel } from './routes.ts'
import { wallAt, type WallRegion } from './walls.ts'

type Block={box:Box3,start:number,end:number}
const identity=new Matrix4()
const bounds=new WeakMap<BufferGeometry,ReturnType<typeof partition>>()

function partition(mesh:Mesh){
  const {geometry}=mesh
  const list:Block[]=[],p=new Vector3()
  const index=geometry.index!,pos=geometry.attributes.position
  const mapped=!mesh.matrixWorld.equals(identity)
  for(let start=0;start<index.count;start+=288){
    const end=Math.min(start+288,index.count)
    const box=new Box3()
    for(let j=start;j<end;j++)box.expandByPoint(p.fromBufferAttribute(pos,index.getX(j)))
    if(mapped)box.applyMatrix4(mesh.matrixWorld)
    list.push({box,start,end})
  }
  const data={list,mapped,frame:0,seen:new Uint32Array(pos.count),point:new Float32Array(pos.count*3)}
  bounds.set(geometry,data)
  return data
}

type Measurement={level?:number,inlet?:number}
type Contact=Measurement&{distance:number,face:number,wall?:WallRegion,key:string}
type Choice=Measurement&{route?:number,label?:string,key?:string}

function value(relative:Float32Array,slot:number){
  const i=Math.floor(slot),t=slot-i
  return t?relative[i]*(1-t)+relative[i+1]*t:relative[i]
}

export function probe(ray:Ray,network:VascularModel,parts:Map<string,Mesh>,breath:number,stance:Posture,slack:number,scale=1,contract?:(p:Vector3)=>Vector3):Choice|undefined {
  const origin=cardiacOrigin(network)
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),point=new Vector3()
  const barycentric=new Vector3()
  const box=new Box3()
  function project(p:Vector3,key='vessels'){
    chestPoint(p,origin,breath,p)
    contract?.(p)
    if(stance&&p.y<1)posePoint(p,stance,key,p)
    return p
  }
  const weights=new Vector4()
  function intersects(rect:Box3,moving:boolean){
    box.copy(rect)
    if(breath&&box.max.y>origin.y-respiratoryRange.below&&box.min.y<origin.y+respiratoryRange.above)box.expandByScalar(.017*Math.abs(breath))
    if(contract&&box.min.y<1)box.expandByScalar(.0016)
    if(stance&&box.min.y<1&&moving){
      box.min.y-=.42
      box.max.y+=.42
      box.min.z-=.5
      box.max.z+=.5
    }
    return ray.intersectsBox(box)
  }
  const area=new Box3()
  function cast(mesh:Mesh,nearest?:Contact,bed?:Bed){
    const g=mesh.geometry,{position:positions,joints,relief,respiratory}=g.attributes,index=g.index!
    if(!g.boundingBox||bed)g.computeBoundingBox()
    area.copy(g.boundingBox!)
    if(!mesh.matrixWorld.equals(identity))area.applyMatrix4(mesh.matrixWorld)
    if(!intersects(area,!!joints))return nearest
    const wall=mesh!==network.fluid
    const key=wall?mesh.name:'vessels'
    const cache=bed?partition(mesh):bounds.get(g)??partition(mesh)
    const {mapped,seen,point:saved}=cache
    if(cache.frame===0xffffffff){cache.frame=0;seen.fill(0)}
    const frame=++cache.frame
    function move(i:number,v:Vector3){
      const j=index.getX(i)
      if(seen[j]===frame)return v.fromArray(saved,3*j)
      v.fromBufferAttribute(positions,j)
      if(mapped)v.applyMatrix4(mesh.matrixWorld)
      const unit=respiratory?.getX(j)
      if(unit)airPoint(v,network.airSites[unit-1],origin,breath,scale,v)
      else if(breath&&v.y>origin.y-respiratoryRange.below&&v.y<origin.y+respiratoryRange.above)chestPoint(v,origin,breath,v)
      contract?.(v)
      if(stance&&joints&&v.y<1)articulate(v,stance,weights.set(joints.getX(j),joints.getY(j),joints.getZ(j),joints.getW(j)),relief.getX(j),v)
      v.toArray(saved,3*j)
      seen[j]=frame
      return v.fromArray(saved,3*j)
    }
    for(const block of cache.list){
      if(!intersects(block.box,!!joints))continue
      for(let i=block.start;i<block.end;i+=3){
        if(!ray.intersectTriangle(move(i,a),move(i+1,b),move(i+2,c),false,point))continue
        const distance=point.distanceTo(ray.origin)
        if(nearest&&distance>=nearest.distance)continue
        const terminal=bed?.terminal(index.getX(i))
        const region=terminal?network.arbor!.byId[terminal.patch].record:wall?wallAt(mesh,index.getX(i)):undefined
        nearest={distance,face:i/3,wall:region,key}
        const field=!bed&&region?network.arbor?.surfaces.get(region):g
        if(!field?.attributes.currentAddress||!Triangle.getBarycoord(point,a,b,c,barycentric))continue
        const {currentAddress,tracerInlet}=field.attributes
        const slot=(v:number)=>{
          const inlet=tracerInlet?.getX(v)
          return inlet>=0?inlet:currentAddress.getX(v)
        }
        const u=slot(index.getX(i)),v=slot(index.getX(i+1)),w=slot(index.getX(i+2))
        const {relative}=network
        nearest.level=barycentric.x*value(relative,u)+barycentric.y*value(relative,v)+barycentric.z*value(relative,w)
        if(u===v&&v===w)nearest.inlet=u
      }
    }
    return nearest
  }
  let shell:Contact|undefined
  for(const part of parts.values())if(part.geometry.userData.regions)shell=cast(part,shell)
  if(network.arbor)for(const graft of network.arbor.grafts)shell=cast(graft,shell)
  for(const bed of network.arbor?.beds??[])shell=cast(bed.lining,shell,bed)
  const lumen=cast(network.fluid)
  const route=lumen&&network.labels[lumen.face]
  if(lumen&&(!shell||lumen.distance<shell.distance+.00003))return {route,level:lumen.level}
  let best=Infinity,selected:Choice|undefined
  for(const {index,stations}of network.branches){
    if(route!=null&&route!==index)continue
    for(let i=1;i<stations.length;i++){
      const start=stations[i-1],end=stations[i]
      if(shell&&(!shell.wall||start.wall!==shell.wall&&end.wall!==shell.wall))continue
      const gap=ray.distanceSqToSegment(project(a.copy(start.p)),project(b.copy(end.p)),undefined,point)
      const radius=Math.max(start.radius,end.radius)
      const reach=shell?Math.max(3*radius,.002)+Math.min(slack,.002):radius+slack
      if(gap>reach*reach||gap>=best)continue
      if(shell&&Math.abs(ray.origin.distanceTo(point)-shell.distance)>.004+7*radius)continue
      const t=a.distanceTo(point)/Math.max(1e-12,a.distanceTo(b))
      const at=network.offsets[index]+i-1+Math.min(1,t)
      selected={route:index,level:value(network.relative,at)}
      best=gap
    }
  }
  if(selected)return selected
  if(shell){
    const attached=shell.wall&&network.arbor?.assigned.get(shell.wall)
    return {label:shell.wall?.label,key:shell.key,route:attached?.route,level:shell.level,inlet:shell.inlet}
  }
}

export function reading(model:VascularModel,index:number,sample:Vitals,source?:import('../../simulation/regional.ts').Concentrations,at?:Measurement){
  const edge=model.branches[index]
  const junction=at?.inlet==null?undefined:model.arbor?.confluences.get(at.inlet)
  const ml=60*(junction?junction.routes.reduce((sum,i)=>sum+regionalFlow(model.branches[i],sample),0):regionalFlow(edge,sample))
  const value=ml.toLocaleString('en-US',{maximumFractionDigits:ml<10?2:0})
  const level=!source||source.unavailable?undefined:at?.level??source.levels[index]
  const label=source?.estimated?'Estimated tracer':'Tracer'
  return (junction?.name??edge.name)+' · '+value+' mL/min (model)'+(level!=null?' · '+label+' '+level.toFixed(2)+' relative':'')
}
