import { BufferAttribute, CatmullRomCurve3, Vector3, type Mesh } from 'three'

export const cellSurface = Object.freeze(new Vector3(1.588541,7.203126,-9.930132))
export const capillary = Object.freeze(new Vector3(8.104167,13.5625,1.041667))

function clearance(section:number[],x:number,y:number) {
  let inside=false,nearest=Infinity
  for(let i=0;i<section.length;i+=4) {
    const a=section[i],b=section[i+1],c=section[i+2],d=section[i+3]
    if((b>y)!==(d>y) && x<(c-a)*(y-b)/(d-b)+a) inside=!inside
    const dx=c-a,dy=d-b
    const t=Math.max(0,Math.min(1,((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy||1)))
    nearest=Math.min(nearest,(x-a-t*dx)**2+(y-b-t*dy)**2)
  }
  return inside ? Math.sqrt(nearest) : -Math.sqrt(nearest)
}

// Fit the centre of each cross-section to the open space inside the segmented wall.
function disk(section:number[],previous:Vector3,h:number) {
  const v=previous.clone()
  let score=-Infinity,radius=0
  for(const step of [1,.25,.0625]) {
    const size=step===1 ? 5 : 3
    const x0=v.x,y0=v.y
    for(let i=-size;i<=size;i++) for(let j=-size;j<=size;j++) {
      const x=x0+i*step,y=y0+j*step
      const r=clearance(section,x,y)
      const fit=r-.16*Math.hypot(previous.x-x,previous.y-y)
      if(fit>score) {score=fit;radius=r;v.set(x,y,h)}
    }
  }
  if(radius<.35) throw Error('Cortical capillary section has no interior')
  return {v,radius}
}

export function tissuePath(points:number[][]) {
  if(points.length<2||points.some(p=>p.length!==3||!p.every(Number.isFinite)))throw Error('Invalid transfer path')
  const nodes=points.map(p=>new Vector3().fromArray(p))
  if(nodes[0].distanceTo(capillary)>1e-6||nodes.at(-1)!.distanceTo(cellSurface)>1e-6)throw Error('Transfer path is detached')
  const distance=[0]
  for(let i=1;i<nodes.length;i++){
    const step=nodes[i].distanceTo(nodes[i-1])
    if(!step)throw Error('Duplicate cortical station')
    distance.push(distance[i-1]+step)
  }
  const length=distance.at(-1)!
  function sample(t:number,out:Vector3) {
    const d=Math.max(0,Math.min(1,t))*length
    let a=0,b=nodes.length-1
    while(b-a>1){
      const middle=(a+b)>>1
      if(distance[middle]<d)a=middle
      else b=middle
    }
    return out.lerpVectors(nodes[a],nodes[b],(d-distance[a])/(distance[b]-distance[a]))
  }
  return {sample,length}
}

export function fitCapillary(mesh:Mesh,routes:ReturnType<typeof tissuePath>[]=[]) {
  const z=new Vector3(-.68,.72,.12).normalize()
  const y=new Vector3().crossVectors(z,capillary.clone().sub(cellSurface)).normalize()
  const x=new Vector3().crossVectors(y,z)
  const {position}=mesh.geometry.attributes
  const index=mesh.geometry.index!.array
  const parent=new Uint32Array(position.count)
  for(let i=0;i<parent.length;i++)parent[i]=i
  function root(i:number) {
    while(i!==parent[i]) {parent[i]=parent[parent[i]];i=parent[i]}
    return i
  }
  for(let i=0;i<index.length;i+=3) {
    const key=root(index[i])
    parent[root(index[i+1])]=key
    parent[root(index[i+2])]=key
  }
  let target=-1
  const p=new Vector3()
  for(let i=0;i<position.count;i++) {
    if(p.fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld).distanceToSquared(capillary)<1e-10) {
      target=root(i)
      break
    }
  }
  if(target<0) throw Error('Missing H01 exchange site')
  const points=new Array<Vector3 | undefined>(position.count)
  const bed=new Uint8Array(position.count)
  for(let i=0;i<position.count;i++) if(root(i)===target) {
    p.fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld).sub(capillary)
    points[i]=new Vector3(x.dot(p),y.dot(p),z.dot(p))
    bed[i]=1
  }
  mesh.geometry.setAttribute('bed',new BufferAttribute(bed,1))
  // Keep segment endpoints contiguous for the repeated wall and clearance queries.
  const sections=Array.from({length:81},():number[]=>[])
  const u=new Vector3(),v=new Vector3()
  for(let i=0;i<index.length;i+=3) {
    const a=points[index[i]]
    if(!a) continue
    const b=points[index[i+1]]!,c=points[index[i+2]]!
    const [lo,mid,hi]=[a,b,c].sort((a,b)=>a.z-b.z)
    const first=Math.max(0,Math.floor(2*lo.z)+41),end=Math.min(80,Math.floor(2*hi.z)+40)
    for(let j=first;j<=end;j++) {
      const h=(j-40)/2
      u.lerpVectors(lo,hi,(h-lo.z)/(hi.z-lo.z))
      if(h<=mid.z) v.lerpVectors(lo,mid,(h-lo.z)/(mid.z-lo.z))
      else v.lerpVectors(mid,hi,(h-mid.z)/(hi.z-mid.z))
      sections[j].push(u.x,u.y,v.x,v.y)
    }
  }
  const rings=sections.map(()=>({v:new Vector3(),radius:0}))
  rings[40]=disk(sections[40],new Vector3(),0)
  for(const dir of [1,-1]) for(let i=1;i<=40;i++) {
    const j=40+dir*i
    rings[j]=disk(sections[j],rings[j-dir].v,dir*i*.5)
  }
  const stations=rings.map(({v,radius})=>({
    center:capillary.clone().addScaledVector(x,v.x).addScaledVector(y,v.y).addScaledVector(z,v.z),radius,
  }))
  const path=new CatmullRomCurve3(stations.map(s=>s.center))
  const site=stations[40].center
  function surface(i:number,angle:number,p:Vector3) {
    const {v}=rings[i]
    const dx=Math.cos(angle),dy=Math.sin(angle)
    let radius=Infinity
    const section=sections[i]
    for(let j=0;j<section.length;j+=4){
      const a=section[j],b=section[j+1],u=section[j+2]-a,w=section[j+3]-b
      const cross=dx*w-dy*u
      if(Math.abs(cross)<1e-13)continue
      const f=((a-v.x)*dy-(b-v.y)*dx)/cross
      const t=((a-v.x)*w-(b-v.y)*u)/cross
      if(f>=-1e-6&&f<=1+1e-6&&t>0)radius=Math.min(radius,t)
    }
    if(!Number.isFinite(radius))throw RangeError('Missing cortical surface')
    return p.copy(stations[i].center).addScaledVector(x,radius*dx).addScaledVector(y,radius*dy)
  }
  return {path,site,stations,x,y,surface,routes}
}
