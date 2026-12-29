import { BufferAttribute,BufferGeometry,Vector3 } from 'three'
import { surfaceNormals } from '../normals.ts'

export function liningMesh(width:number,height:number,sample:(u:number,v:number,p:Vector3)=>void) {
  const count=(width+1)*(height+1)
  const positions=new Float32Array(count*3),uv=new Float32Array(count*2)
  const index=count>65535?new Uint32Array(width*height*6):new Uint16Array(width*height*6)
  const p=new Vector3()
  let face=0
  for(let j=0;j<=height;j++)for(let i=0;i<=width;i++){
    const u=i/width,v=j/height,b=j*(width+1)+i
    sample(u,v,p)
    p.toArray(positions,b*3)
    uv[b*2]=u
    uv[b*2+1]=v
    if(i&&j) {
      const c=b-width-1
      index[face++]=c-1
      index[face++]=c
      index[face++]=b-1
      index[face++]=c
      index[face++]=b
      index[face++]=b-1
    }
  }
  const g=new BufferGeometry()
  g.setAttribute('position',new BufferAttribute(positions,3))
  g.setAttribute('uv',new BufferAttribute(uv,2))
  g.setIndex(new BufferAttribute(index,1))
  surfaceNormals(g)
  return g
}
