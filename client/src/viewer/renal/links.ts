import {
  BufferGeometry,Float32BufferAttribute,Group,Mesh,Vector3,
} from 'three'
import {boundaries,cuff,geometry,type Surface} from '../flow/collar.ts'
import {surfaceNormals} from '../normals.ts'
import {taper} from './connection.ts'
import {basal,lumen} from './capsule.ts'
import {unit,reach,type Site} from './site.ts'
import type {glomerulus} from './tuft.ts'

type Filter=Awaited<ReturnType<typeof glomerulus>>
type Kind='inlet'|'outlet'|'tubule'
const size={inlet:[3.68,3.11],outlet:[3.3,2.958],tubule:[basal,lumen]}

export function gates(g:Filter,kind:Kind) {
  if(kind==='inlet')return boundaries(g.vessels.find(v=>v.incoming)!.mesh.geometry)
  if(kind==='outlet')return g.layer.termini.map(ring=>ring.slice())
  const {geometry,divisions,stride}=g.layer.fitted
  const v=geometry.attributes.position
  return [2*stride,stride].map(end=>Array.from({length:divisions},(_,i)=>
    new Vector3().fromBufferAttribute(v,end-divisions+i)))
}

function faceAway(loop:Vector3[],origin:Vector3,tangent:Vector3) {
  const a=new Vector3(),b=new Vector3()
  const n=loop.reduce((q,p,i)=>{
    a.subVectors(p,origin)
    b.subVectors(loop[(i+1)%loop.length],origin)
    return q.add(a.cross(b))
  },new Vector3())
  if(n.dot(tangent)<0)loop.reverse()
}

function extension(site:Site,kind:Kind,g:Filter) {
  const source=site[kind]
  const reverse=kind==='inlet'
  const length=site.lengths[kind]
  const output:Surface={points:[],index:[]}
  const origin=source.getPointAt(reverse?1:0).applyMatrix4(site.local)
  const tangent=source.getTangentAt(reverse?1:0).transformDirection(site.local)
  if(reverse)tangent.negate()
  const a=new Vector3(),b=new Vector3()
  for(const [layer,loop]of gates(g,kind).entries()){
    faceAway(loop,origin,tangent)
    const result:Surface={points:loop.slice(),index:[]}
    let previous=loop.map((_,i)=>i)
    const x=a.subVectors(loop[0],origin).normalize()
    const start=kind==='tubule'?3.2:6.5
    const distance=Math.min(length,reach)
    const steps=kind==='outlet'?376:98
    for(let i=0;i<=steps;i++){
      const delta=start+(distance-start)*(i/steps)**1.44
      const u=reverse?1-delta/length:delta/length
      const axis=source.getTangentAt(u).transformDirection(site.local)
      if(reverse)axis.negate()
      const point=source.getPointAt(u)
      const r=size[kind][layer]*(kind==='outlet'?taper(site,point):1)
      point.applyMatrix4(site.local)
      x.addScaledVector(axis,-x.dot(axis)).normalize()
      const y=b.crossVectors(axis,x)
      const circle=Array.from({length:27},(_,k)=>{
        const angle=k*Math.PI*2/27
        return result.points.push(point.clone().addScaledVector(x,r*Math.cos(angle)).addScaledVector(y,r*Math.sin(angle)))-1
      })
      if(!i)cuff(result,previous,circle)
      else for(let k=0;k<circle.length;k++){
        const j=(k+1)%circle.length
        result.index.push(previous[k],previous[j],circle[k],circle[k],previous[j],circle[j])
      }
      previous=circle
    }
    const offset=output.points.length
    output.points.push(...result.points)
    if(layer)result.index.reverse()
    for(const i of result.index)output.index.push(offset+i)
  }
  return geometry(output)
}

export function context(site:Site,g:Filter){
  const group=new Group()
  const branches=(['inlet','outlet','tubule'] as const).map(kind=>{
    const mesh=new Mesh(extension(site,kind,g),g.sleeves[kind])
    mesh.renderOrder=2
    group.add(mesh)
    return mesh
  })
  return {site,group,branches,dispose(){
    for(const branch of branches)branch.geometry.dispose()
    group.clear()
  }}
}

type BranchSite=Site&{openings:Record<Kind,Vector3[]>}

export function conduit(site:BranchSite,kind:Kind){
  const source=site[kind]
  const length=source.getLength()
  const reverse=kind==='inlet'
  const origin=source.getPointAt(reverse?1:0)
  const tangent=source.getTangentAt(reverse?1:0)
  if(reverse)tangent.negate()
  const edge=site.openings[kind].map(p=>p.clone().applyMatrix4(site.world))
  faceAway(edge,origin,tangent)
  const start=(kind==='tubule'?3.2:6.5)*unit
  const graft=kind==='tubule'?undefined:site.joins[kind]
  const end=graft?.edge.length?graft.length-.000085:length
  const count=Math.ceil((end-start)/(kind==='outlet'?.000016:kind==='tubule'?.00002:.00004))
  const g=new BufferGeometry()
  const points=edge.flatMap(p=>p.toArray()),faces:number[]=[],radial:number[]=points.map(()=>0)
  const x=edge[0].clone().sub(origin).normalize(),y=new Vector3(),v=new Vector3()
  const first=Array.from({length:12},(_,i)=>edge.length+i)
  for(let i=0;i<=count;i++){
    const d=start+(end-start)*i/count
    const t=reverse?1-d/length:d/length
    const p=source.getPointAt(t)
    const axis=source.getTangentAt(t)
    if(reverse)axis.negate()
    x.addScaledVector(axis,-axis.dot(x)).normalize()
    y.crossVectors(axis,x)
    const radius=unit*size[kind][0]*(kind==='outlet'?taper(site,p):1)+(graft?.delta(d)??0)
    for(let j=0;j<12;j++){
      const a=j*Math.PI/6
      v.copy(x).multiplyScalar(Math.cos(a)).addScaledVector(y,Math.sin(a))
      const k=points.length/3,next=edge.length+i*12+(j+1)%12
      const scale=Math.min(1,(d-start)/.0028,graft?(end-d)/.0017:1)
      radial.push(v.x*scale,v.y*scale,v.z*scale)
      points.push(p.x+v.x*radius,p.y+v.y*radius,p.z+v.z*radius)
      if(i>0)faces.push(k-12,next-12,k,k,next-12,next)
    }
  }
  const seam=[...edge,...first.map(i=>new Vector3().fromArray(points,i*3))]
  cuff({points:seam,index:faces},edge.map((_,i)=>i),first)
  if(graft?.edge.length){
    const last=first.map(i=>i+12*count)
    const rim=last.map(i=>new Vector3().fromArray(points,i*3))
    const base=last[0]
    for(const point of graft.edge){
      point.toArray(points,points.length)
      radial.push(0,0,0)
    }
    const joint:Surface={points:[...rim,...graft.edge],index:[]}
    cuff(joint,last.map(i=>i-base),graft.edge.map((_,i)=>i+12))
    for(const index of joint.index)faces.push(base+index)
  }
  g.setIndex(faces)
  g.setAttribute('position',new Float32BufferAttribute(points,3))
  g.setAttribute('radial',new Float32BufferAttribute(radial,3))
  surfaceNormals(g)
  return g
}
