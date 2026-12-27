import { CatmullRomCurve3,CubicBezierCurve3,Vector3 } from 'three'
import { cuff,meshData,rings,trim,type Surface } from '../../src/viewer/flow/collar.ts'
import { taper } from '../../src/viewer/flow/taper.ts'
import { throatRadius } from '../../src/viewer/chest/aerosol.ts'
import { pack } from './lumen.ts'

function entrance(swallow:CatmullRomCurve3,inlet:Vector3){
  const fork=.152
  const start=swallow.getPointAt(fork)
  const turn=new CubicBezierCurve3(start,start.clone().addScaledVector(swallow.getTangentAt(fork),.022),
    inlet.clone().add(new Vector3(0,.024,-.001)),inlet)
  const shared=Array.from({length:12},(_,i)=>swallow.getPointAt(i*fork/12))
  return new CatmullRomCurve3([...shared,...turn.getPoints(13)])
}

export function attachThroat(air:Surface,swallow:CatmullRomCurve3,inlet:Vector3){
  const path=entrance(swallow,inlet)
  const height=inlet.y+.00076
  const mesh=trim(air,p=>height-p.y)
  const {points,index}=mesh
  const rim=rings(mesh).filter(r=>r.every(j=>Math.abs(points[j].y-height)<1e-7))
  if(rim.length!==1)throw Error('Ambiguous tracheal inlet')
  const reach=1-.0049/path.getLength()
  const tube=taper({
    getPointAt:(t,p)=>path.getPointAt(t*reach,p),
    getTangentAt:(t,p)=>path.getTangentAt(t*reach,p),
  },t=>throatRadius(t*reach),94,24)
  const throat=meshData(tube),base=points.length,first=index.length
  tube.dispose()
  points.push(...throat.points)
  for(const i of throat.index)index.push(base+i)
  const end=rings(throat).find(r=>r.every(i=>i>=throat.points.length-24))
  if(!end)throw Error('Incomplete larynx')
  cuff(mesh,end.map(i=>base+i).reverse(),rim[0])
  return {mesh,first,rim:rim[0],path:path.points.map(p=>p.toArray())}
}

function select({points,index}:Surface,lookup:Uint8Array,part:number){
  const ids=new Map<number,number>()
  const positions:number[]=[],indices:number[]=[]
  for(let k=0;k<lookup.length;k++)if(lookup[k]===part){
    for(let j=3*k;j<3*k+3;j++){
      const x=index[j]
      if(!ids.has(x)){
        ids.set(x,ids.size)
        points[x].toArray(positions,positions.length)
      }
      indices.push(ids.get(x)!)
    }
  }
  if(!indices.length)throw Error('Empty airway region')
  return pack({positions:Float32Array.from(positions),indices:Uint32Array.from(indices)}).toString('base64')
}

// Only the faces connected to the upper inlet belong to the trachea above the carina.
export function regions(throat:ReturnType<typeof attachThroat>,fork:Vector3){
  const {mesh,first,rim,path}=throat
  const {points,index}=mesh
  const tags=new Uint8Array(index.length/3)
  tags.fill(2,first/3)
  const plane=fork.y+.012
  const near=new Map<number,number[]>()
  for(let i=0;i<first;i+=3){
    const [a,b,c]=[index[i],index[i+1],index[i+2]]
    if(Math.min(points[a].y,points[b].y,points[c].y)<plane)continue
    for(const k of [a,b,c]){
      if(!near.has(k))near.set(k,[])
      near.get(k)!.push(i)
    }
  }
  const queue=new Set(rim)
  for(const v of queue)for(const i of near.get(v)??[]){
    tags[i/3]=1
    for(let j=0;j<3;j++)queue.add(index[i+j])
  }
  return {path,walls:{bronchi:select(mesh,tags,0),trachea:select(mesh,tags,1),oral:select(mesh,tags,2)}}
}
