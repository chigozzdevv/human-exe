import { BufferAttribute,DynamicDrawUsage,type BufferGeometry,type TypedArray } from 'three'

function accumulate(p:TypedArray,faces:TypedArray,n:Float32Array){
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
    const inverse=1/(Math.sqrt(x*x+y*y+z*z)||1)
    n[i]=x*inverse
    n[i+1]=y*inverse
    n[i+2]=z*inverse
  }
}

export function surfaceNormals(mesh:BufferGeometry){
  const {position,normal}=mesh.attributes
  const index=mesh.index
  if(!index||!position||position.itemSize!==3||index.normalized||
    normal&&(!(normal instanceof BufferAttribute)||!(normal.array instanceof Float32Array)||normal.itemSize!==3||normal.count!==position.count)){
    mesh.computeVertexNormals()
    return
  }
  let p:Float32Array|Float64Array
  if(position instanceof BufferAttribute&&position.array instanceof Float32Array&&!position.normalized)p=position.array
  else{
    // Unpack interleaved and normalized atlas positions once per vertex.
    p=new Float64Array(position.count*3)
    for(let i=0;i<position.count;i++){
      p[i*3]=position.getX(i)
      p[i*3+1]=position.getY(i)
      p[i*3+2]=position.getZ(i)
    }
  }
  const n=normal?.array instanceof Float32Array?normal.array:new Float32Array(p.length)
  accumulate(p,index.array,n)
  if(!normal)mesh.setAttribute('normal',new BufferAttribute(n,3))
  mesh.attributes.normal.needsUpdate=true
}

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
    accumulate(p,faces,n)
    normal.needsUpdate=true
  }
}
