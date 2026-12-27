import {Vector3,type BufferGeometry} from 'three'

const n=126,plane=n*n
const spacing=.4
const offset=25.073
const axis=(u:number)=>u*spacing-offset
const index=(u:number)=>Math.round((u+offset)/spacing)
export const at=(p:Vector3)=>index(p.x)+index(p.y)*n+index(p.z)*plane
export const point=(i:number)=>new Vector3(axis(i%n),axis(Math.floor(i/n)%n),axis(Math.floor(i/plane)))
export const steps=Array.from({length:27},(_,i)=>{
  const dx=i%3-1,dy=Math.floor(i/3)%3-1,dz=Math.floor(i/9)-1
  return {shift:dx+n*dy+plane*dz,length:Math.hypot(dx,dy,dz)*spacing}
}).filter(s=>s.length>0)

// Signed crossings keep overlapping lobules in the same lumen.
export function field(mesh:BufferGeometry){
  const inside=new Int8Array(n*plane)
  const v=mesh.attributes.position,tri=mesh.index!.array
  const a=new Vector3(),b=new Vector3(),c=new Vector3()
  for(let i=0;i<tri.length;i+=3){
    a.fromBufferAttribute(v,tri[i])
    b.fromBufferAttribute(v,tri[i+1])
    c.fromBufferAttribute(v,tri[i+2])
    const maxU=index(Math.max(a.x,b.x,c.x)),maxV=index(Math.max(a.y,b.y,c.y))
    const minU=index(Math.min(a.x,b.x,c.x)),minV=index(Math.min(a.y,b.y,c.y))
    if(minU<1||minV<1||maxU>=n-1||maxV>=n-1)throw Error('Capillary outside the sampling field')
    b.sub(a)
    c.sub(a)
    const det=b.x*c.y-b.y*c.x
    if(Math.abs(det)<1e-15)continue
    for(let j=minV;j<=maxV;j++)for(let k=minU;k<=maxU;k++){
      const x=axis(k)-a.x,y=axis(j)-a.y
      const u=(x*c.y-y*c.x)/det,w=(y*b.x-x*b.y)/det
      if(u<0||w<0||u+w>1)continue
      const z=Math.ceil((a.z+u*b.z+w*c.z+offset)/spacing)
      if(z<1||z>=n-1)throw Error('Capillary outside the axial field')
      inside[k+j*n+z*plane]-=Math.sign(det)
    }
  }
  const d=new Float32Array(inside.length)
  for(let i=0;i<plane;i++){
    let level=0
    for(let j=i;j<inside.length;j+=plane){
      level+=inside[j]
      d[j]=level>0?Infinity:0
    }
    if(level)throw Error('Incomplete capillary outline')
  }
  for(const direction of [1,-1]){
    const prior=steps.filter(s=>s.shift*direction<0)
    for(let i=direction>0?0:d.length-1;i>=0&&i<d.length;i+=direction)if(d[i]){
      let best=d[i]
      for(const {length,shift} of prior)best=Math.min(d[i+shift]+length,best)
      d[i]=best
    }
  }
  return d
}
