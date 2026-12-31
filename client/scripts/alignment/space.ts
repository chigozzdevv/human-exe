import { Box3, Float32BufferAttribute, Triangle, Vector3, type Mesh } from 'three'
import { registerFrame } from '../../src/viewer/atlas/registration.ts'
import { catalog } from '../../src/viewer/atlas/catalog.ts'
import { posePoint,posture,type Posture } from '../../src/viewer/muscle/joints.ts'
import { field } from './fit.ts'
import { surface, outerShell, triangles, vertices } from './surface.ts'
import type { Body } from '#player'

type Meshes=Map<string,Mesh>
type Changes=Record<string,number[]>
type Shell=ReturnType<typeof surface>
type Obstacle={key:string,bounds:Box3,hull:Shell,skin:boolean}
type Subject=ReturnType<typeof subject>

function place(p:Vector3,key:string,pose:Posture,out=new Vector3()) {
  if(!pose)return out.copy(p)
  return posePoint(out.copy(p).multiplyScalar(.001),pose,key,out).multiplyScalar(1000)
}

function obstacle(key:string,mesh:Mesh,pose:Posture) {
  const raw=vertices(mesh).map(p=>place(p,key==='dermis'?'skin':key,pose,p))
  const faces=triangles(mesh,raw)
  const skin=key==='skin'
  let wall=faces
  if(skin){
    const shell=new Set(outerShell(faces))
    if(shell.size<.72*faces.length)wall=faces.filter(t=>!shell.has(t))
  }
  return {key,bounds:new Box3().setFromPoints(raw),hull:surface(wall),skin}
}

export function anatomy(parts:Meshes,reference:Mesh,body:Body,shifts:Changes,sweep=false) {
  const solids=new Map<string,Mesh>([['skin',reference]])
  if(parts.get('skin')!==reference)solids.set('dermis',parts.get('skin')!)
  for(const [name,mesh] of parts){
    if(catalog.get(name)?.system!=='skeleton'||['skull','teeth','mandible'].includes(name))continue
    const points=vertices(mesh)
    const changes=shifts[name]??[]
    for(let i=0;i<changes.length;i+=4){
      const d=new Vector3().fromArray(changes,i+1)
      points[changes[i]].addScaledVector(d,.001)
    }
    mesh.matrixWorld.identity()
    mesh.geometry.setAttribute('position',new Float32BufferAttribute(points.flatMap(q=>q.multiplyScalar(.001).toArray()),3))
    registerFrame(body,name,mesh.geometry,mesh.matrixWorld)
    solids.set(name,mesh)
  }
  const still=Array.from(solids,([name,g])=>obstacle(name,g,undefined))
  const steps=sweep?[1,.5,.14,.25,.34,.625,.756,.92]:[1,.5,.14,.25,.34,.415,.585,.625,.66,.756,.835,.926]
  const flex=steps.map((s,index)=>{
    const motion={hip:s*((sweep?.066*Math.sqrt(1-s):0)-.281),knee:.617*s,activation:.72}
    const pose=posture(body,{l:motion,r:motion,effort:sweep?s:1,phase:0})
    const includes=index<2?/^(skin|dermis|lower_leg|femur|patella|foot|pelvis|spine_lumbar)/:sweep?/^(femur|lower_leg|patella|foot)/:/^(femur|lower_leg|patella)/
    const walls=Array.from(solids,([name,g])=>includes.test(name)?
      obstacle(name,g,pose):undefined).filter(g=>g!=null)
    return {pose,walls,index}
  })
  return {body,still,flex,thorax:new Map<string,Shell>()}
}

function subject(name:string,mesh:Mesh,pose:Posture,obstacles:Obstacle[]) {
  const original=vertices(mesh),world=original.map(p=>place(p,name,pose))
  const range=new Box3().setFromPoints(world).expandByScalar(20)
  const walls=obstacles.filter(o=>range.intersectsBox(o.bounds))
  const faces=triangles(mesh,world)
  const pos=new Map(world.map((p,i)=>[p,i]))
  const known=new Map<Vector3,Vector3>()
  const neighbors=Array.from(original,()=>new Set<number>())
  const adjacent=Array.from(original,()=>new Set<Triangle>())
  for(const face of faces){
    const {a,b,c}=face
    const x=pos.get(a)!,y=pos.get(b)!,z=pos.get(c)!
    for(const id of [x,y,z])adjacent[id].add(face)
    neighbors[x].add(y).add(z)
    neighbors[y].add(x).add(z)
    neighbors[z].add(x).add(y)
  }
  return {name,original,world,faces,pos,walls,known,neighbors,adjacent,pose}
}

const near=new Vector3(),normal=new Vector3()
function shift(wall:Obstacle,p:Vector3,margin:number) {
  const {skin,hull}=wall
  const d=hull.nearest(p,near,normal)
  const out=near.clone().sub(p)
  if(d<.00001)out.copy(normal).multiplyScalar(skin?-1:1)
  else out.normalize()
  out.multiplyScalar(margin).add(near)
  if(hull.inside(out)!==skin){
    out.copy(near).addScaledVector(normal,skin?-margin:margin)
    if(hull.inside(out)!==skin)out.copy(near).addScaledVector(normal,skin?margin:-margin)
  }
  return out.sub(p)
}

function collect(item:Subject,margin:number,skipEnvelope=false) {
  const {world,walls,known}=item
  known.clear()
  for(const wall of walls) {
    if(skipEnvelope&&wall.skin)continue
    for(const p of world) {
      if(!wall.bounds.containsPoint(p)&&!wall.skin)continue
      if(wall.hull.inside(p)!==wall.skin)known.set(p,shift(wall,p,margin))
    }
  }
  return known
}

function refit(items:Subject[],points:Vector3[],margin:number,skipEnvelope=false) {
  const moves=new Map<number,Vector3>()
  function force(item:Subject,p:Vector3,d:Vector3){
    const i=item.pos.get(p)!
    if((moves.get(i)?.lengthSq()??0)<d.lengthSq()){
      if(item.pose){
        const q=points[i],b=place(q.clone().add(d),item.name,item.pose)
        d.addScaledVector(b.sub(p).sub(d),-.86)
      }
      moves.set(i,d)
    }
  }
  const counts:Record<string,number>={}
  for(const item of items) {
    const {known,faces,walls}=item
    for(const [p,d] of collect(item,margin,skipEnvelope))force(item,p,d)
    for(const wall of walls)for(const f of faces) {
      if(known.has(f.a)||known.has(f.b)||known.has(f.c))continue
      if(!wall.skin&&!wall.bounds.intersectsTriangle(f)||!wall.hull.intersects(f))continue
      counts[wall.key]=(counts[wall.key]??0)+1
      let best:Vector3|undefined
      const corners=[f.a,f.b,f.c],p=new Vector3()
      for(const [i,a]of corners.entries())for(let j=1;j<=9;j++) {
        p.lerpVectors(a,corners[(i+1)%3],j/10)
        if(wall.hull.inside(p)===wall.skin)continue
        const delta=shift(wall,p,Math.max(.43,margin))
        if((best?.lengthSq()??0)<delta.lengthSq())best=delta
      }
      if(!best){
        f.getMidpoint(p)
        wall.hull.nearest(p,near,normal)
        best=normal.clone().multiplyScalar(wall.skin?-.54:.54)
      }
      for(const p of corners)force(item,p,best.clone())
    }
  }
  return {moves,counts}
}


const directions:Vector3[]=[]
for(const x of [-1,0,1])for(const y of [-1,0,1])for(const z of [-1,0,1]){
  if(x||y||z)directions.push(new Vector3(x,y,z).normalize())
}

const more=Array.from({length:86},(_,i)=>{
  const y=(i+.5)/43-1,r=Math.sqrt(1-y*y),a=2.399963*i
  return new Vector3(Math.cos(a)*r,y,Math.sin(a)*r)
})

function patches(item:Subject,moves:Map<number,Vector3>){
  const rest=new Set(moves.keys()),groups:number[][]=[]
  for(const i of rest){
    const belt=[i]
    rest.delete(i)
    for(const j of belt)for(const k of item.neighbors[j])if(rest.delete(k))belt.push(k)
    groups.push(belt)
  }
  return groups.sort((a,b)=>b.length-a.length)
}

function relocate(items:Subject[],indices:number[],moves:Map<number,Vector3>,cap:number,extra=false){
  const {name,world}=items[0]
  const average=new Vector3(),test=new Vector3(),p=new Vector3(),posed=new Vector3()
  const walls=items.map(o=>{
    const box=new Box3().setFromPoints(indices.map(i=>o.world[i])).expandByScalar(cap+1)
    return o.walls.filter(w=>w.bounds.intersectsBox(box)).reverse()
  })
  for(const i of indices)if(moves.has(i))average.add(moves.get(i)!)
  average.normalize()
  const touching=new Set(indices.map(i=>world[i]))
  const links=Array.from(new Set(indices.flatMap(i=>Array.from(items[0].adjacent[i]))))
  const edges=links.map(f=>[f.a,f.b,f.c].map(p=>items[0].pos.get(p)!))
  const testFace=new Triangle()
  const angles=[average,...directions,...(extra?more:[])].sort((a,b)=>b.dot(average)-a.dot(average))
  const fits=(change:Vector3)=>{
    for(const i of indices){
      p.copy(world[i]).add(change)
      for(let j=0;j<items.length;j++){
        const q=place(p,name,items[j].pose,posed)
        for(const wall of walls[j]){
          if(!wall.skin&&wall.bounds.distanceToPoint(q)>.18)continue
          if(wall.hull.inside(q)!==wall.skin||wall.hull.nearest(q,near,normal,.18)<.18)return false
        }
      }
    }
    for(let j=0;j<items.length;j++){
      const corner=(i:number,q:Vector3)=>{
        const point=world[i]
        if(touching.has(point))return place(p.copy(point).add(change),name,items[j].pose,q)
        const d=Math.min(...indices.map(k=>world[k].distanceTo(point)))
        const u=Math.max(0,1-d/Math.max(4,change.length()*2.5))
        return place(p.copy(point).addScaledVector(change,u*u*(3-2*u)),name,items[j].pose,q)
      }
      for(const [a,b,c] of edges){
        corner(a,testFace.a)
        corner(b,testFace.b)
        corner(c,testFace.c)
        for(const wall of walls[j])if(wall.hull.intersects(testFace))return false
      }
    }
    return true
  }
  for(let length=.56;length<=cap;length=length*1.29+.26)
    for(const angle of angles)if(fits(test.copy(angle).multiplyScalar(length)))return test
}

// Move each contact patch together and taper its displacement by distance along the vessel wall.
function spread(items:Subject[],moves:Map<number,Vector3>,cap:number){
  const item=items[0]
  const {world,neighbors}=item
  const shifts=new Map<number,{weight:number,move:Vector3}>()
  for(const group of patches(item,moves)){
    let delta=relocate(items,group,moves,cap)
    if(!delta&&cap>8){
      const grown=new Set(group)
      for(let i=0;i<=8;i++){
        if(i)for(const index of [...grown])for(const k of neighbors[index])grown.add(k)
        if(i===2||i===4||i===6||i===7)continue
        delta=relocate(items,Array.from(grown),moves,19,true)
        if(delta)break
      }
      if(!delta)continue
      group.splice(0,group.length,...grown)
    }
    if(!delta)continue
    const radius=Math.max(4,delta.length()*2.5)
    const region=new Map(group.map(i=>[i,0]))
    const queue=[...group]
    for(const i of queue){
      for(const k of neighbors[i]){
        const d=region.get(i)!+world[i].distanceTo(world[k])
        if(d>=radius||d>=(region.get(k)??Infinity)-1e-5)continue
        region.set(k,d)
        queue.push(k)
      }
    }
    for(const [i,d] of region){
      const old=shifts.get(i),u=1-d/radius
      if(old&&old.weight>=u)continue
      shifts.set(i,{weight:u,move:delta})
    }
  }
  for(const [i,{weight:w,move}]of shifts)world[i].addScaledVector(move,w*w*(3-2*w))
  return shifts.size
}

// Smooth displacement across stretched edges while leaving the surrounding bone and skin intact.
function soften(item:Subject){
  const {world,original,neighbors,walls,adjacent}=item
  const active=new Set<number>()
  for(const [i,list]of neighbors.entries())for(const j of list){
    if(i>j||world[i].distanceTo(world[j])<original[i].distanceTo(original[j])*1.6+2.5)continue
    active.add(i)
    active.add(j)
  }
  for(let i=0;i<2;i++)for(const j of [...active])for(const k of neighbors[j])active.add(k)
  const delta=new Vector3(),prev=new Vector3()
  for(let pass=0;pass<20;pass++)for(const i of active){
    const p=world[i],near=neighbors[i]
    delta.set(0,0,0)
    for(const j of near)delta.add(world[j]).sub(original[j])
    delta.divideScalar(near.size).add(original[i]).sub(p).multiplyScalar(.7)
    if(delta.lengthSq()<.0001)continue
    prev.copy(p)
    p.add(delta)
    const faces=Array.from(adjacent[i])
    for(const w of walls){
      if(!w.skin&&!w.bounds.containsPoint(p)&&!faces.some(t=>w.bounds.intersectsTriangle(t)))continue
      if(w.hull.inside(p)!==w.skin||faces.some(w.hull.intersects)){
        p.copy(prev)
        break
      }
    }
  }
}

function join(item:Subject,thorax:Shell) {
  const {world,faces,walls,neighbors,adjacent}=item
  if(faces.some(thorax.intersects))return
  const candidates=world.flatMap((p,i)=>{
    if(p.y<1100)return []
    const target=new Vector3()
    const gap=thorax.nearest(p,target,normal,6)
    return gap<6?[{i,target,gap}]:[]
  }).sort((a,b)=>a.gap-b.gap)
  for(const {i,target,gap}of candidates){
    const delta=target.clone().sub(world[i]).setLength(gap+.26)
    for(const depth of [2,1,0]){
      const region=new Set([i])
      for(let j=0;j<depth;j++)for(const k of [...region])for(const n of neighbors[k])region.add(n)
      const touched=new Set([...region].flatMap(j=>Array.from(adjacent[j])))
      for(const j of region)world[j].add(delta)
      const clear=!walls.some(w=>Array.from(touched).some(w.hull.intersects))
      if(clear&&Array.from(touched).some(thorax.intersects))return
      for(const j of region)world[j].sub(delta)
    }
  }
  throw Error('Disjoint axillary branch '+item.name)
}

const brushes=[[13,9,6.4,4.5],[10,7,5,3.2,2.1],[16,8.4,6],[7,4.3,2.9],[15,11,8,6,4,2.6,1.9]]

export function adjust(name:string,mesh:Mesh,frame:ReturnType<typeof anatomy>,attempt=0):number[] {
  const item=subject(name,mesh,undefined,frame.still)
  const linked=name.includes('_leg_')||name.includes('pelvis')
  const items=[item]
  if(linked)for(const {pose,walls,index}of frame.flex){
    if(index>1&&(!name.includes('_leg_')||!name.startsWith('arteries')))continue
    items.push(subject(name,mesh,pose,walls))
  }
  const points=item.world
  const refresh=()=>{
    for(const t of items.slice(1))points.forEach((p,i)=>place(p,name,t.pose,t.world[i]))
  }
  for(const radius of brushes[attempt]) {
    const movement=field(radius)
    let n=0
    for(const body of items.slice(0,2))for(const [p,d] of collect(body,Math.max(.41,radius*.13))){
      movement.move(points[body.pos.get(p)!],d)
      n++
    }
    if(!n)break
    for(const p of points)movement.apply(p)
    refresh()
  }
  for(const cap of [15,12,9,6,4,3]){
    const {moves}=refit(items,points,.45)
    if(!moves.size||!spread(items,moves,cap))break
    refresh()
  }
  for(let pass=0;pass<14;pass++){
    const {moves}=refit(items,points,pass<7?.63:.28)
    if(!moves.size)break
    for(const [i,delta] of moves){
      if(delta.length()>2.4)delta.setLength(2.4)
      points[i].add(delta)
    }
    refresh()
  }
  const kind=name.split('_')[0]
  if(name.includes('_arm_'))join(item,frame.thorax.get(kind)!)
  const changes:number[]=[]
  let largest=0
  for(const [i,p] of points.entries()){
    const delta=p.clone().sub(item.original[i]).multiplyScalar(1000).round()
    if(delta.lengthSq()===0) continue
    largest=Math.max(largest,delta.length())
    p.copy(item.original[i]).addScaledVector(delta,.001)
    changes.push(i,delta.x,delta.y,delta.z)
  }
  refresh()
  if(name.endsWith('_thorax'))frame.thorax.set(kind,surface(item.faces))
  const {moves,counts}=refit(items,points,.31)
  if(moves.size&&attempt+1<brushes.length)return adjust(name,mesh,frame,attempt+1)
  if(moves.size)throw Error(name+' intersects tissue at '+moves.size+' vertices '+JSON.stringify(counts))
  console.log(name,{adjusted:changes.length/4,maxMm:largest/1000})
  return changes
}

export class TissueContact extends Error {
  indices:number[]
  constructor(message:string,indices:number[]){
    super(message)
    this.indices=indices
  }
}

export function fitPatch(name:string,mesh:Mesh,frame:ReturnType<typeof anatomy>,retry=false) {
  const arm=name.includes('_arm_'),leg=name.includes('_leg_')
  const limbs=arm||leg||name.includes('pelvis')
  const walls=limbs||name.endsWith('thorax')||name.endsWith('abdomen')||name==='aorta'||name==='vena_cava_inferior'?
    frame.still:frame.still.filter(w=>w.skin||w.key==='dermis')
  const item=subject(name,mesh,undefined,walls)
  const items=[item]
  if(leg)for(const {pose,walls} of frame.flex)items.push(subject(name,mesh,pose,walls))
  const points=item.world
  const update=()=>{
    for(const t of items.slice(1))points.forEach((p,i)=>place(p,name,t.pose,t.world[i]))
  }
  const finish=()=>{
    if(name.endsWith('_thorax'))frame.thorax.set(name.split('_')[0],surface(item.faces))
    if(arm&&frame.body==='female')soften(item)
    if(arm)join(item,frame.thorax.get(name.split('_')[0])!)
    for(let i=0;i<points.length;i++){
      const p=points[i]
      mesh.geometry.attributes.position.setXYZ(i,p.x*.001,p.y*.001,p.z*.001)
    }
  }
  let changes=0
  // Move the wall as a continuous patch before resolving individual contacts with the new arm bones.
  const smooth=retry||(arm&&frame.body==='female')
  if(smooth){
    const {moves}=refit(items,points,.38)
    if(moves.size)changes+=spread(items,moves,8)
    update()
  }
  if(smooth)for(const radius of brushes[0]){
    const correction=field(radius)
    const {moves}=refit(items,points,.63)
    if(!moves.size)break
    changes+=moves.size
    for(const [i,d]of moves)correction.move(points[i],d)
    for(const point of points)correction.apply(point)
    update()
  }
  for(let pass=0;pass<18;pass++){
    const {moves,counts}=refit(items,points,.23,pass===0)
    if(!moves.size){finish();return changes}
    if(pass===17)throw new TissueContact(name+' contact '+moves.size+' '+JSON.stringify(counts)+' '+points[moves.keys().next().value!].toArray(),[...moves.keys()])
    changes+=moves.size
    if(pass>4&&spread(items,moves,pass>9?10:4)){update();continue}
    for(const [i,d] of moves)points[i].add(d.clampLength(0,1.75))
    update()
  }
  return changes
}
