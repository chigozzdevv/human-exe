import { BufferAttribute, BufferGeometry, Vector3 } from 'three'
import type { Field } from '../../simulation/oral.ts'
import { ease } from '../atlas/journey.ts'
import type { Tract } from './fit.ts'

type Sip=Field['boluses'][number]
type Vertex={center:Vector3,p:Vector3,direction:Vector3,u:number,wall:number,index:number}
type Slice={p:Vector3,u:number}
const interpolate=(a:Slice,b:Slice,u:number)=>({p:a.p.clone().lerp(b.p,(u-a.u)/(b.u-a.u)),u})

function clip(polygon:Slice[],u:number,above:boolean) {
  const out:Slice[]=[]
  for(let i=0;i<polygon.length;i++) {
    const a=polygon[i],b=polygon[(i+1)%polygon.length]
    const keep=above?a.u>=u:a.u<=u
    if(keep) out.push(a)
    if((a.u<u&&b.u>u)||(a.u>u&&b.u<u)) out.push(interpolate(a,b,u))
  }
  return out
}

function enclosure(vertices:Vertex[],faces:Uint32Array,sip:Sip,swallow:Tract['swallow']) {
  const margin=Math.min(.007/swallow.getLength(),(sip.head-sip.tail)*.25)
  const head=sip.head-margin*(1-ease(sip.head,.97,1))
  const tail=sip.tail+margin*ease(sip.tail,0,.03)
  const sides:Vector3[]=[],front:Vector3[]=[],back:Vector3[]=[]
  for(let i=0;i<faces.length;i+=3) {
    const a=vertices[faces[i]],b=vertices[faces[i+1]],c=vertices[faces[i+2]]
    if(!a||!b||!c || Math.max(a.u,b.u,c.u)<=tail || Math.min(a.u,b.u,c.u)>=head) continue
    const region=clip(clip([a,b,c],tail,true),head,false)
    for(let j=1;j<region.length-1;j++) sides.push(region[0].p,region[j].p,region[j+1].p)
    for(let j=0;j<region.length;j++) {
      const p=region[j],q=region[(j+1)%region.length]
      if(p.u===head && q.u===head) front.push(q.p,p.p)
      if(p.u===tail && q.u===tail) back.push(q.p,p.p)
    }
  }
  for(const end of [front,back]) if(end.length) {
    const center=end.reduce((point,v)=>point.add(v),new Vector3()).divideScalar(end.length)
    const tip=swallow.getPointAt(end===front?sip.head:sip.tail)
    const round=end===front?head<sip.head:tail>sip.tail
    const rings=round?6:1
    let rim=end
    for(let k=1;k<rings;k++) {
      const angle=k*Math.PI/(2*rings)
      const anchor=center.clone().lerp(tip,Math.sin(angle))
      const next=end.map(q=>q.clone().sub(center).multiplyScalar(Math.cos(angle)).add(anchor))
      for(let i=0;i<rim.length;i+=2)
        sides.push(next[i],rim[i],rim[i+1],next[i],rim[i+1],next[i+1])
      rim=next
    }
    for(let j=0;j<rim.length;j+=2) sides.push(round?tip:center,rim[j],rim[j+1])
  }
  return sides
}

export function liquidVolume(face:Vector3[]) {
  let volume=0
  const q=new Vector3()
  for(let i=0;i<face.length;i+=3) volume+=face[i].dot(q.crossVectors(face[i+1],face[i+2]))
  return Math.abs(volume)*1e6/6
}

export function peristalsis({groups,positions,axis,swallow}:Tract) {
  const vertices:Vertex[]=[],inside:number[]=[],outside:number[]=[]
  const contour=new BufferAttribute(new Float32Array(positions.count*3),3)
  const lengths=swallow.getLengths(350)
  const distance=(t:number)=>{
    const k=t*350,i=Math.min(349,Math.floor(k))
    return (lengths[i]+(lengths[i+1]-lengths[i])*(k-i))/lengths[350]
  }
  for(const surface of [0,4,1,5]) for(const i of new Set(groups[surface])) {
    const s=axis.getW(i)
    if(s>1 || vertices[i]) continue
    const center=new Vector3().fromBufferAttribute(axis,i)
    const p=new Vector3().fromBufferAttribute(positions,i)
    const d=p.clone().sub(center)
    const length=d.length()
    const wall=surface>=4?.00165:0
    const along=swallow.getTangent(s)
    const direction=d.addScaledVector(along,-d.dot(along)).normalize()
    if(length<1e-6 || direction.lengthSq()<.99) throw Error('Collapsed oesophageal section')
    vertices[i]={center,p,direction,u:distance(s),wall,index:i}
    if(wall) outside.push(i)
    else inside.push(i)
  }
  const faces=Uint32Array.from([...groups[0],...groups[1].slice(0,24*24)])
  const slug=new BufferGeometry()
  const surface=new BufferAttribute(new Float32Array((faces.length*4+32*160)*3),3)
  slug.setAttribute('position',surface)
  const smooth=new BufferAttribute(new Float32Array(surface.array.length),3)
  slug.setAttribute('normal',smooth)
  const face=new Vector3(),edge=new Vector3(),a=new Vector3(),b=new Vector3(),c=new Vector3()
  function normals(n:number) {
    const directions=new Map<number,Vector3>()
    const refs:Vector3[]=[]
    function accumulate(i:number,v:Vector3){
      const id=Math.round(v.x*1e5)*1e10+Math.round(v.y*1e5)*5e4+Math.round(v.z*1e5)
      if(!directions.has(id))directions.set(id,new Vector3())
      refs[i]=directions.get(id)!.add(face)
    }
    for(let i=0;i<n;i+=3) {
      a.fromBufferAttribute(surface,i)
      b.fromBufferAttribute(surface,i+1)
      c.fromBufferAttribute(surface,i+2)
      face.subVectors(b,a).cross(edge.subVectors(c,a))
      accumulate(i,a)
      accumulate(i+1,b)
      accumulate(i+2,c)
    }
    for(const q of directions.values())q.normalize()
    for(const [i,q] of refs.entries())smooth.setXYZ(i,q.x,q.y,q.z)
    if(n)for(const buffer of [surface,smooth]){
      buffer.clearUpdateRanges()
      buffer.addUpdateRange(0,n*3)
      buffer.needsUpdate=true
    }
  }
  const all=[...inside,...outside]
  const first=Math.min(...all),last=Math.max(...all)
  let wet=false
  function update(boluses:Sip[]) {
    if(!wet && !boluses.length) return []
    wet=!!boluses.length
    const radii=boluses.map(sip=>Math.sqrt(sip.volume*1e-6/(Math.PI*swallow.getLength()*(sip.head-sip.tail))))
    function displace() {
      for(const i of all) {
        const {p,center,u,direction,wall}=vertices[i]
        p.fromBufferAttribute(positions,i)
        const rest=p.clone()
        let fullness=0,pinch=0,radius=0
        for(let k=0;k<boluses.length;k++) {
          const {head,tail}=boluses[k]
          const wave=ease(u,tail-.044,tail)*(1-ease(u,head,head+.05))
          if(wave>fullness) {
            fullness=wave
            radius=radii[k]
          }
          pinch=Math.max(pinch,.39*Math.exp(-(((u-tail+.066)/.034)**2)))
        }
        if(fullness>0) {
          const expanded=center.clone().addScaledVector(direction,radius+wall)
          expanded.x=center.x+1.14*(expanded.x-center.x)
          expanded.z=center.z+.88*(expanded.z-center.z)
          p.lerp(expanded,fullness)
        }
        p.lerp(center,pinch*(1-fullness))
        contour.setXYZ(i,p.x-rest.x,p.y-rest.y,p.z-rest.z)
      }
    }
    let volumes:number[]=[]
    for(let step=0;step<4;step++) {
      displace()
      let n=0
      volumes=boluses.map((sip,j)=>{
        const triangles=enclosure(vertices,faces,sip,swallow)
        if(n+triangles.length>surface.count) throw Error('Swallow exceeds surface budget')
        for(const p of triangles) surface.setXYZ(n++,p.x,p.y,p.z)
        const ml=liquidVolume(triangles)
        if(ml>0) radii[j]=Math.min(.014,radii[j]*Math.sqrt(sip.volume/ml))
        return ml
      })
      slug.setDrawRange(0,n)
      if(volumes.every((v,i)=>Math.abs(v-boluses[i].volume)<.02)) break
    }
    normals(slug.drawRange.count)
    contour.clearUpdateRanges()
    contour.addUpdateRange(first*3,(last-first+1)*3)
    contour.needsUpdate=true
    return volumes
  }
  slug.setDrawRange(0,0)
  return {update,slug,contour,vertices}
}
