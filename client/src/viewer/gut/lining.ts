import { Matrix4,Ray,Triangle,Vector3 } from 'three'
import { ease } from '../atlas/journey.ts'
import { scatter } from '../flow/particles.ts'
import { liningFrame } from './site.ts'
import type { Digestive } from './trace.ts'

export type Lining=ReturnType<typeof attach>

const fields=new WeakMap<Digestive,Lining>()
export function lining(tract:Digestive){
  let data=fields.get(tract)
  if(!data){
    data=attach(tract)
    fields.set(tract,data)
  }
  return data
}

type Vertex={base:Vector3,point:Vector3,station:number}

type Seed={x:number,z:number,radius:number,phase:number,rotation:number,outline:number}

function distribute(){
  const first={x:0,z:0,radius:98,phase:1,rotation:0,outline:1}
  const seeds:Seed[]=[],active:Seed[]=[]
  const bins=new Map<number,Seed[]>()
  const key=(x:number,z:number)=>Math.floor(x/215)+128*Math.floor(z/215)
  function add(item:Seed){
    const k=key(item.x,item.z)
    if(!bins.has(k))bins.set(k,[])
    bins.get(k)!.push(item)
    seeds.push(item)
    active.push(item)
  }
  function clear(x:number,z:number,r:number){
    const k=key(x,z)
    for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
      const row=bins.get(k+j*128+i)
      if(!row)continue
      for(const p of row)if((p.x-x)**2+(p.z-z)**2<(p.radius+r+17)**2)return false
    }
    return true
  }
  add(first)
  let sequence=317
  while(active.length){
    const i=Math.floor(scatter(sequence++)*active.length)
    const source=active[i]
    const angle=scatter(sequence++)*2*Math.PI
    let fresh=false
    for(let j=0;j<17;j++){
      const r=57+34*scatter(sequence++)
      const d=source.radius+r+17+62*scatter(sequence++)**2
      const a=angle+2.399963*j
      const x=source.x+Math.sin(a)*d,z=source.z+Math.cos(a)*d
      if(x*x+z*z>=5590**2||!clear(x,z,r))continue
      add({x,z,radius:r,phase:.63+.365*scatter(sequence++),
        rotation:Math.PI*scatter(sequence++),outline:.67+.34*scatter(sequence++)})
      fresh=true
      break
    }
    if(!fresh){
      active[i]=active[active.length-1]
      active.pop()
    }
  }
  return seeds
}

let seeds:Seed[]|undefined

function attach(tract:Digestive){
  const {sweep,villus,positions,axis}=tract
  if(!sweep)throw Error('Missing villus attachment')
  const world=liningFrame(tract),local=world.clone().invert()
  const x=new Vector3(1,0,0).transformDirection(world)
  const y=new Vector3(0,1,0).transformDirection(world)
  const z=new Vector3(),right=new Vector3(),up=new Vector3()
  const nodes=new Map<number,Vertex>()
  const at=(i:number)=>{
    let v=nodes.get(i)
    if(!v){
      const base=new Vector3().fromBufferAttribute(positions,i)
      v={base,point:base.clone().applyMatrix4(local),station:axis.getW(i)}
      nodes.set(i,v)
    }
    return v
  }
  const faces:Triangle[]=[]
  const ids=tract.groups[2]
  for(let k=0;k<ids.length;k+=3){
    if(Math.abs(axis.getW(ids[k])-villus.station)>4.2)continue
    const a=at(ids[k]),b=at(ids[k+1]),c=at(ids[k+2])
    const t=new Triangle(a.point,b.point,c.point)
    if(Math.abs(t.a.y)<2800&&Math.abs(t.b.y)<2800&&Math.abs(t.c.y)<2800)faces.push(t)
  }
  const weights=new Vector3(),p=new Vector3(),q=new Vector3()
  const ray=new Ray(new Vector3(),new Vector3(0,-1,0))
  const roots:{face:Triangle,bary:Vector3,extent:number,height:number,central:boolean,r:number,z:number,width:number,rotation:number,outline:number}[]=[]
  for(const {x:dx,z:dz,radius,rotation,phase,outline} of seeds??=distribute()){
    const r=Math.hypot(dx,dz)
    const central=r===0
    ray.origin.set(dx,1940,dz)
    let nearest:Triangle|undefined,height=-Infinity
    for(const t of faces){
      if(!ray.intersectTriangle(t.a,t.b,t.c,false,p)||p.y<=height)continue
      nearest=t
      height=p.y
      q.copy(p)
    }
    if(!nearest||!nearest.getBarycoord(q,weights))continue
    const extent=.52+.48*(1-ease(r,3850,5590))
    roots.push({face:nearest,bary:weights.clone(),extent,height:phase,central,r,z:dz,width:radius/98,rotation,outline})
  }
  const target=roots.findIndex(r=>r.central)
  if(target<0)throw Error('Absorption site misses the intestinal lining')
  const frames=roots.map(()=>new Matrix4())
  const twist=new Matrix4()
  let last=-1
  function placeAt(fill:number){
    if(fill===last)return
    for(const {base,point,station}of nodes.values())sweep!.transform(base,station,fill,point)
    for(const [i,{face,bary,extent,height,r,width,rotation,outline}]of roots.entries()){
      const matrix=frames[i]
      const {a,b,c}=face
      p.copy(a).multiplyScalar(bary.x).addScaledVector(b,bary.y).addScaledVector(c,bary.z)
      face.getNormal(up)
      if(up.dot(y)<0)up.negate()
      up.lerp(y,1-.57*ease(r,1480,4020)).normalize()
      right.copy(x).addScaledVector(up,-x.dot(up)).normalize()
      z.crossVectors(right,up)
      matrix.makeBasis(right,up,z).multiply(twist.makeRotationY(rotation))
      matrix.scale(q.set(width,height,width*outline).multiplyScalar(1e-6*extent))
      matrix.setPosition(p)
    }
    last=fill
  }
  const neighbors=roots.flatMap(({central,r,z},i)=>!central&&r<2070&&z<63?[i]:[])
  const close=new Matrix4()
  function move(fill:number,place:(i:number,m:Matrix4)=>void){
    placeAt(fill)
    for(let i=0;i<roots.length;i++)place(i,frames[i])
  }
  function detail(fill:number,place:(index:number,frame:Matrix4)=>void){
    placeAt(fill)
    for(let i=0;i<neighbors.length;i++)place(i,close.multiplyMatrices(local,frames[neighbors[i]]))
  }
  return {count:roots.length,target,move,roots,detail,neighbors}
}
