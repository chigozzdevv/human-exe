import { Box3,Triangle,Vector3 } from 'three'
import { catalog } from '../../src/viewer/atlas/catalog.ts'
import type { Anatomy } from '../../src/viewer/atlas/assets.ts'
import { sleeve,type Station } from '../../src/viewer/arbor/graft.ts'
import { surface,triangles,outerShell } from '../alignment/surface.ts'
import { clearance,route,type Clearance } from '../alignment/path.ts'
import { passage } from '../walls/lumen.ts'
import { circulation } from '../walls/sampling.ts'
import { trunks,type Segment } from './parts.ts'
import type { Joint } from './contact.ts'

const nearest=new Vector3(),normal=new Vector3()
const xyz=(row:number[])=>new Vector3().fromArray(row)
const fixed=(x:number)=>Math.round(x*1e5)*1e-5
const point=(p:Vector3,r:number):Station=>[fixed(p.x),fixed(p.y),fixed(p.z),fixed(r),0]

function loft(path:Vector3[],r:number,proximal:number,distal:number){
  const stations:Station[]=[]
  const start=path[0],end=path.at(-1)!
  const a=start.clone().sub(path[1]).normalize(),b=end.clone().sub(path.at(-2)!).normalize()
  const lap=Math.min(.52*r,.32)
  stations.push(point(a.multiplyScalar(Math.min(lap,proximal)).add(start),r*.83))
  for(const [i,p]of path.entries())stations.push(point(p,r*(.97-.06*i/(path.length-1))))
  stations.push(point(b.multiplyScalar(Math.min(lap,distal)).add(end),r*.77))
  return stations
}

type Obstacle=ReturnType<typeof surface>

export function exteriorSkin(atlas:Anatomy){
  return surface(outerShell(triangles(atlas.parts.get('skin')!)))
}

export function fitSpace(atlas:Anatomy,segments:Segment[],reference?:Obstacle){
  const high=atlas.id.startsWith('anatomy')
  const net=atlas.vessels!
  const inside=passage(net.body,net.branches.find(b=>b.from==='gut')!.stations[0],0)
  const skin=surface(triangles(atlas.parts.get('skin')!))
  const exterior=reference??skin
  const skeleton=surface([...atlas.parts].flatMap(([key,m])=>
    catalog.get(key)?.system==='skeleton'&&!/skull|teeth|mandible/.test(key)?triangles(m):[]))
  const blocked=reference?[skin,reference,skeleton]:[skin,skeleton]
  const fixedTissue=surface(['esophagus','stomach','small_intestine','colon','trachea','bladder']
    .flatMap(k=>atlas.parts.has(k)?triangles(atlas.parts.get(k)!):[]))
  const paths=segments.map(p=>({box:p.box,wall:p.wall,side:circulation(p.record)}))
  for(const {box,wall,side}of trunks(net))paths.push({box,wall,side})

  const reach=segments.map(t=>t.box.getSize(new Vector3()).length()*.17)

  function accept(stations:Station[],barriers:Obstacle[],side:number) {
    const {vertices:v,indices:ix}=sleeve(stations,high?10:7)
    if(!exterior.inside(v[0])||v.some(inside))return false
    const box=new Box3().setFromPoints(v)
    const faces:Triangle[]=[]
    for(let i=0;i<ix.length;i+=3){
      const f=new Triangle(v[ix[i]],v[ix[i+1]],v[ix[i+2]])
      if(barriers.some(h=>h.intersects(f)))return false
      faces.push(f)
    }
    paths.push({box,wall:surface(faces),side})
    return true
  }

  return (joint:Joint,radius:number)=>{
    const a=xyz(joint.end),b=xyz(joint.start)
    const side=circulation(segments[joint.from].record)
    const zone=new Box3().setFromPoints([a,b]).expandByScalar(39)
    const other=paths.filter(v=>v.side!==side&&zone.intersectsBox(v.box)).map(v=>v.wall)
    const hard=blocked.concat(other)
    const limits=(walls:Obstacle[]):Clearance=>(p,d)=>{
      d=inside.clearance(p,d)
      for(const obstacle of walls)d=obstacle.nearest(p,nearest,normal,d)
      return d
    }
    const points=[a,b]
    const shape=(path:Vector3[],r:number)=>loft(path,r,reach[joint.to]??Infinity,reach[joint.from])
    const avoid=[a,b].every(p=>fixedTissue.nearest(p,nearest,normal,.085)>=.085)
    const ref=Array.from({length:Math.ceil(joint.gap/12)+1},(_,i)=>a.clone().lerp(b,i/Math.ceil(joint.gap/12)))
    for(const obstacles of avoid?[hard.concat(fixedTissue),hard]:[hard]){
      const room=limits(obstacles)
      const space=Math.min(radius,room(a,radius*1.4)*.78,room(b,radius*1.4)*.78)
      if(space<.004)continue
      // Keep the clearance sampling error below one quarter of the available radius.
      const gap=clearance(a,b,room,space,Math.min(.12,space*.5))
      for(const r of [space,space*.62,space*.33]){
        if(r<.004)continue
        if(gap>=r*.83||joint.gap<1.1){
          const tube=shape(points,r)
          if(accept(tube,obstacles,side))return tube
        }
        if(joint.gap<=.32)continue
        const detour=route(ref,room,r,joint.gap>12?29000:6500,Math.max(Math.min(.77,joint.gap*.05),.16,Math.min(1.1,space*1.7)))
        if(!detour||detour.length>joint.gap*2.05+3)continue
        const tube=shape(detour.path,r)
        if(accept(tube,obstacles,side))return tube
      }
    }
    throw Error('Unable to fit branch '+joint.from+' to '+joint.to+' at '+joint.start+' through '+joint.end)
  }
}
