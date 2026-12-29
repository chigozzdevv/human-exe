import { Box3, Vector3 } from 'three'
import type { ReferenceMesh } from './reference.ts'

const pitch=.0008

function solid(parts:ReferenceMesh[]) {
  const box=new Box3()
  for(const part of parts) box.union(new Box3().setFromArray(part.positions))
  const origin=box.min.clone().addScalar(-4.424*pitch)
  const dim=box.max.clone().sub(origin).divideScalar(pitch).ceil().addScalar(5).toArray()
  const strides=[1,dim[0],dim[0]*dim[1]]
  const scale=parts.map(part=>{
    const p=part.positions
    const vertices=Array.from({length:p.length/3},(_,i)=>new Vector3().fromArray(p,3*i).sub(origin).divideScalar(pitch).toArray())
    return {vertices,indices:part.indices}
  })
  const volume=new Uint8Array(dim[2]*strides[2])
  for(let d=0;d<3;d++) {
    const u=(d+1)%3,v=(d+2)%3
    const lines=Array.from({length:dim[u]*dim[v]},():number[]=>[])
    for(const {vertices,indices} of scale) {
      for(let i=0;i<indices.length;i+=3) {
        const a=vertices[indices[i]],b=vertices[indices[i+1]],c=vertices[indices[i+2]]
        const x=b[u]-a[u],y=b[v]-a[v],z=c[u]-a[u],w=c[v]-a[v]
        const den=x*w-z*y
        if(Math.abs(den)<1e-9) continue
        const lo=Math.ceil(Math.min(a[u],b[u],c[u])),hi=Math.max(a[u],b[u],c[u])
        const bottom=Math.ceil(Math.min(a[v],b[v],c[v])),top=Math.max(a[v],b[v],c[v])
        for(let s=lo;s<=hi;s++) for(let t=bottom;t<=top;t++) {
          const r=((s-a[u])*w-(t-a[v])*z)/den,h=((t-a[v])*x-(s-a[u])*y)/den
          if(r<0 || h<0 || r+h>1) continue
          lines[t*dim[u]+s].push(a[d]*(1-r-h)+r*b[d]+h*c[d])
        }
      }
    }
    for(let i=0;i<lines.length;i++) {
      const line=lines[i]
      if(line.length<2 || line.length%2) continue
      line.sort((a,b)=>a-b)
      const start=i%dim[u]*strides[u]+Math.floor(i/dim[u])*strides[v]
      for(let j=0;j<line.length;j+=2) {
        for(let a=Math.ceil(line[j]);a<line[j+1];a++) volume[start+a*strides[d]]++
      }
    }
  }
  // The tracheal mesh encloses a wall with a hollow centre, unlike the bronchial segments.
  const trachea=scale[parts.findIndex(p=>p.name==='trachea')]
  const axis=new Vector3()
  const bounds=new Box3().setFromPoints(trachea.vertices.map(v=>new Vector3(...v)))
  for(let j=Math.ceil(bounds.min.y+4);j<bounds.max.y-3;j++) {
    const box=new Box3()
    for(let i=0;i<trachea.indices.length;i+=3) {
      for(let k=0;k<3;k++) {
        const a=trachea.vertices[trachea.indices[i+k]],b=trachea.vertices[trachea.indices[i+(k+1)%3]]
        if((a[1]>j)===(b[1]>j)) continue
        const t=(j-a[1])/(b[1]-a[1])
        box.expandByPoint(axis.set(a[0]+t*(b[0]-a[0]),j,a[2]+t*(b[2]-a[2])))
      }
    }
    const mid=box.getCenter(new Vector3()),r=box.getSize(new Vector3()).multiplyScalar(.34)
    const lo=Math.floor(box.min.x),hi=Math.ceil(box.max.x)
    for(let z=Math.floor(box.min.z);z<=box.max.z;z++) for(let x=lo;x<=hi;x++) {
      const v=(x-mid.x)**2/r.x**2+(z-mid.z)**2/r.z**2
      if(v<1) volume[x+j*strides[1]+z*strides[2]]=3
      else if(j>bounds.min.y+29) volume[x+j*strides[1]+z*strides[2]]=0
    }
  }
  const neighbors=strides.flatMap(d=>[d,-d])
  const voxels=new Map<number,number>()
  const cells:number[]=[]
  const clearance=new Uint8Array(volume.length)
  const boundary:number[]=[]
  for(let i=0;i<volume.length;i++) if(volume[i]>=2) {
    voxels.set(i,cells.length)
    cells.push(i)
    if(neighbors.some(d=>volume[i+d]<2)) {
      clearance[i]=1
      boundary.push(i)
    }
  }
  for(let j=0;j<boundary.length;j++) {
    const i=boundary[j]
    for(const d of neighbors) if(!clearance[i+d] && volume[i+d]>=2) {
      clearance[i+d]=clearance[i]+1
      boundary.push(i+d)
    }
  }
  const point=(i:number)=>new Vector3(...dim.map((n,j)=>Math.floor(i/strides[j])%n)).multiplyScalar(pitch).add(origin)
  return {cells,voxels,clearance,strides,point}
}

function transform(grid:ReturnType<typeof solid>,inlet:number) {
  const {cells,voxels,strides,clearance}=grid
  const distance=new Float64Array(cells.length).fill(Infinity)
  const from=new Int32Array(cells.length).fill(-1)
  const moves=[]
  for(let i=-1;i<=1;i++) for(let j=-1;j<=1;j++) for(let k=-1;k<=1;k++) {
    if(i||j||k) moves.push({d:i+j*strides[1]+k*strides[2],step:Math.hypot(i,j,k)})
  }
  const heap:{key:number,cost:number}[]=[]
  const visited=new Uint8Array(cells.length)
  function push(key:number) {
    const entry={key,cost:distance[key]}
    let i=heap.length
    while(i>0) {
      const parent=(i-1)>>1
      if(heap[parent].cost<=entry.cost) break
      heap[i]=heap[parent]
      i=parent
    }
    heap[i]=entry
  }
  function pop(){
    const key=heap[0].key
    const last=heap.pop()!
    if(!heap.length) return key
    let i=0
    while(i*2+1<heap.length) {
      let next=i*2+1
      if(next+1<heap.length && heap[next+1].cost<heap[next].cost) next++
      if(heap[next].cost>=last.cost) break
      heap[i]=heap[next]
      i=next
    }
    heap[i]=last
    return key
  }
  distance[inlet]=0
  push(inlet)
  while(heap.length) {
    const i=pop()
    if(visited[i]) continue
    visited[i]=1
    const c=cells[i]
    for(const {d,step} of moves) {
      const j=voxels.get(c+d)
      if(j===undefined || visited[j]) continue
      const score=distance[i]+step*(.018+1/(clearance[c+d]**2))
      if(score<distance[j]) {
        distance[j]=score
        from[j]=i
        push(j)
      }
    }
  }
  return {distance,from}
}

export function traceAirways(parts:ReferenceMesh[]) {
  const list=parts.filter(n=>/bronch(us|i)$|trachea$|^carina$|^right_posterior_basal$/.test(n.name)&&!n.name.includes('cartilage'))
  const grid=solid(list)
  const {cells,point,clearance}=grid
  const positions=cells.map(point)
  const trachea=list.find(p=>p.name==='trachea')!
  const top=new Box3().setFromArray(trachea.positions).max.y
  function nearest(test:(p:Vector3,i:number,r:number)=>number) {
    let best=Infinity,index=-1
    for(let i=0;i<cells.length;i++) {
      const score=test(positions[i],i,clearance[cells[i]])
      if(score<best) {best=score;index=i}
    }
    if(index<0) throw Error('Airway junction unavailable')
    return index
  }
  const inlet=nearest((p,_,r)=>Math.abs(p.y-top+.008)-r*.001)
  const {distance,from}=transform(grid,inlet)
  const outlets=list.filter(m=>!m.name.match(/main|lobar|intermediate|lingular|trachea|carina/))
  const selected=outlets.map(outlet=>{
    const box=new Box3().setFromArray(outlet.positions)
    const v=new Vector3()
    const end=nearest((p,i,r)=>{
      if(!Number.isFinite(distance[i]) || !box.containsPoint(p) || r<2) return Infinity
      for(let j=0;j<outlet.positions.length;j+=3) {
        if(v.fromArray(outlet.positions,j).distanceToSquared(p)<.0021**2) return -distance[i]-r*.37
      }
      return Infinity
    })
    return {name:outlet.name,end}
  })
  const followed=new Set<number>()
  const mark=(start:number)=>{
    for(let i=start;i!==-1&&!followed.has(i);i=from[i]) followed.add(i)
  }
  for(const item of selected)mark(item.end)
  const length=new Float64Array(cells.length)
  function travelled(i:number):number{
    if(from[i]===-1)return 0
    return length[i]|| (length[i]=travelled(from[i])+positions[i].distanceTo(positions[from[i]]))
  }
  const outletBoxes=outlets.map(v=>new Box3().setFromArray(v.positions))
  const peripheral=(p:Vector3)=>{
    if(Math.abs(p.x)<.021)return false
    for(const [k,box] of outletBoxes.entries()) {
      if(!box.containsPoint(p))continue
      const m=outlets[k].positions
      for(let j=0;j<m.length;j+=3)if((m[j]-p.x)**2+(m[j+1]-p.y)**2+(m[j+2]-p.z)**2<.0023**2)return true
    }
    return false
  }
  const candidates=cells.flatMap((cell,i)=>Number.isFinite(distance[i]) && clearance[cell]===2 && peripheral(positions[i])?[i]:[])
  candidates.sort((a,b)=>travelled(b)-travelled(a))
  const extra:{name:string,end:number}[]=[]
  for(const i of candidates) {
    let j=i
    while(j!==-1&&!followed.has(j))j=from[j]
    if(j===-1||length[i]-length[j]<.009)continue
    let closest=Infinity
    for(const k of followed)closest=Math.min(closest,positions[i].distanceToSquared(positions[k]))
    if(closest<.0065**2)continue
    mark(i)
    extra.push({name:(positions[i].x>0?'left':'right')+'_outlet_'+extra.length,end:i})
  }
  function path({name,end}:{name:string,end:number}){
    const knots=[]
    for(let i=end;i!==-1;i=from[i]) {
      const v=positions[i]
      knots.push([v.x,v.y,v.z,clearance[cells[i]]*pitch*.63].map(n=>Math.round(1e7*n)/1e7))
    }
    return {name,points:knots.reverse()}
  }
  return {paths:selected.map(path),extensions:extra.map(path)}
}
