import {
  BufferAttribute, BufferGeometry, Float32BufferAttribute, Matrix4, Vector3,
} from 'three'
import { surfaceNormals } from '../normals.ts'
import type { Station } from './capillaries.ts'
import type { fitCapillary } from './cortex.ts'

const point=(x:number,y:number,z:number)=>new Vector3(x,y,z)
export type Sample = ReturnType<typeof fitCapillary>

export function bedFrame(site:Vector3,tangent:Vector3) {
  const across=tangent.clone().normalize()
  const side=across.clone().cross(point(0,1,0)).normalize()
  const up=side.clone().cross(across)
  return new Matrix4().makeBasis(across,up,side).scale(point(1e-6,1e-6,1e-6)).setPosition(site)
}

export function specimen(reference:Sample) {
  const {site,path,x}=reference
  const axis=path.getTangent(.5)
  const normal=axis.clone().cross(x).normalize()
  const up=normal.clone().cross(axis)
  const frame=new Matrix4().makeBasis(axis,up,normal).setPosition(site)
  return new Matrix4().makeTranslation(1070,26,-28).multiply(frame.invert())
}

type Layout={points:number[][],clearance?:number[],sample:number,paths:number[][],traced:number[][]}

export function plexus(layout:Layout,sample?:Sample){
  const projection=sample && specimen(sample)
  const points:Station[]=layout.points.map(([x,y,z,r],i)=>({
    v:point(x*.001,y*.001,z*.001),r:r*.001,clearance:layout.clearance&&layout.clearance[i]*.001,
  }))
  const capillary=points.slice(layout.sample,layout.sample+81)
  if(sample&&projection)for(const [i,station]of sample.stations.entries()){
    const node=capillary[i],v=station.center.clone().applyMatrix4(projection)
    if(node.v.distanceTo(v)>.001||Math.abs(node.r-station.radius)>.00051)throw Error('Misregistered cortical sample')
    node.v.copy(v)
    node.r=station.radius
  }
  const paths=layout.paths.map(path=>path.map(index=>points[index]))
  return {paths,projection,capillary,points}
}

export function extension(path:Station[],start:boolean,mesh:BufferGeometry,rim:number[]){
  const n=rim.length,steps=path.length
  const positions:number[]=[],light:number[]=[],faces:number[]=[]
  const t=new Vector3(),axis=point(0,1,0),side=new Vector3(),p=new Vector3()
  let distance=0
  for(let i=0;i<steps;i++){
    const j=start?steps-i-1:i
    const {v,r}=path[j]
    if(i)distance+=v.distanceTo(path[j+(start?1:-1)].v)
    if(i)t.subVectors(path[Math.min(j+1,steps-1)].v,path[Math.max(0,j-1)].v).normalize()
    else t.set(1,0,0)
    side.crossVectors(t,axis).normalize()
    axis.crossVectors(side,t)
    const first=i*n
    for(let k=0;k<n;k++){
      const a=2*Math.PI*k/n
      if(!i)p.fromBufferAttribute(mesh.attributes.position,rim[k])
      else p.copy(v).addScaledVector(axis,r*Math.cos(a)).addScaledVector(side,r*Math.sin(a))
      positions.push(p.x,p.y,p.z)
      light.push((start?-1:1)*distance*1e-6,0,Number(start),0)
      if(!i)continue
      const l=first+k,u=first+(k+1)%n
      if(start)faces.push(l,u,l-n,l-n,u,u-n)
      else faces.push(l-n,u-n,l,l,u-n,u)
    }
  }
  const geometry=new BufferGeometry()
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3))
  geometry.setAttribute('blood',new Float32BufferAttribute(light,4))
  geometry.setIndex(faces)
  return geometry
}

export function enclose(core:BufferGeometry,openings:BufferGeometry[],inlet:number[][]){
  const {position}=core.attributes
  const values=core.attributes._territory
  const rims=new Map<string,number>()
  const p=new Vector3()
  const key=(xs:BufferGeometry['attributes'][string],j:number)=>p.fromBufferAttribute(xs,j).toArray().join(',')
  for(const i of inlet.flat())rims.set(key(position,i),i)
  const count = position.count + openings.reduce((n, g) => n + g.attributes.position.count, 0) - rims.size
  const indices = core.index!.count + openings.reduce((n, g) => n + g.index!.count, 0)
  const vertices = new Float32Array(count * 3)
  const colors = new Float32Array(count * 4)
  const faces = count > 65535 ? new Uint32Array(indices) : new Uint16Array(indices)
  vertices.set(position.array)
  faces.set(core.index!.array)
  let vertex = position.count, offset = core.index!.count
  for(let i=0;i<position.count;i++){
    colors[i*4]=position.getX(i)*1e-6
    colors[i*4+1]=values.getY(i)
    colors[i*4+2]=values.getX(i)
    colors[i*4+3]=0
  }
  for(const sleeve of openings){
    const {position:points,blood}=sleeve.attributes
    const ids=new Uint32Array(points.count)
    for(let i=0;i<points.count;i++){
      const k=key(points,i)
      const shared=rims.get(k)
      if(shared!==undefined){
        ids[i]=shared
        rims.delete(k)
      }else{
        ids[i] = vertex
        p.toArray(vertices, vertex * 3)
        colors[vertex*4] = blood.getX(i)
        colors[vertex*4+1] = blood.getY(i)
        colors[vertex*4+2] = blood.getZ(i)
        vertex++
      }
    }
    for(const id of sleeve.index!.array)faces[offset++] = ids[id]
  }
  if(rims.size || vertex !== count || offset !== indices)throw Error('Open end at the cortical exchange')
  const mesh=new BufferGeometry()
  mesh.setAttribute('position',new BufferAttribute(vertices,3))
  mesh.setAttribute('blood',new BufferAttribute(colors,4))
  mesh.setIndex(new BufferAttribute(faces,1))
  surfaceNormals(mesh)
  return mesh
}
