import { BufferAttribute,DynamicDrawUsage,type BufferGeometry } from 'three'

// Reuse the index and normal buffers across deformations with fixed topology.
export function dynamicNormals(mesh:BufferGeometry) {
  const position=mesh.getAttribute('position')
  const index=mesh.getIndex()
  if(!index||!(position instanceof BufferAttribute)||position.itemSize!==3)throw Error('Expected indexed surface coordinates')
  const p=position.array
  const n=new Float32Array(p.length)
  const faces=index.array
  const normal=new BufferAttribute(n,3).setUsage(DynamicDrawUsage)
  mesh.setAttribute('normal',normal)
  return function update(){
    n.fill(0)
    for(let i=0;i<faces.length;i+=3){
      const a=3*faces[i],b=3*faces[i+1],c=3*faces[i+2]
      const x=p[c]-p[b],y=p[c+1]-p[b+1],z=p[c+2]-p[b+2]
      const s=p[a]-p[b],t=p[a+1]-p[b+1],u=p[a+2]-p[b+2]
      const nx=y*u-z*t,ny=z*s-x*u,nz=x*t-y*s
      n[a]+=nx;n[a+1]+=ny;n[a+2]+=nz
      n[b]+=nx;n[b+1]+=ny;n[b+2]+=nz
      n[c]+=nx;n[c+1]+=ny;n[c+2]+=nz
    }
    for(let i=0;i<n.length;i+=3){
      const x=n[i],y=n[i+1],z=n[i+2]
      const length=Math.sqrt(x*x+y*y+z*z)
      if(length>0){
        n[i]=x/length
        n[i+1]=y/length
        n[i+2]=z/length
      }
    }
    normal.needsUpdate=true
  }
}
