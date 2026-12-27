import { BufferGeometry,Float32BufferAttribute,Vector3 } from 'three'

export function liningMesh(width:number,height:number,sample:(u:number,v:number,p:Vector3)=>void) {
  const positions:number[]=[],uv:number[]=[],index:number[]=[]
  const p=new Vector3()
  for(let j=0;j<=height;j++)for(let i=0;i<=width;i++){
    const u=i/width,v=j/height
    sample(u,v,p)
    positions.push(p.x,p.y,p.z)
    uv.push(u,v)
    if(i&&j) {
      const b=j*(width+1)+i,c=b-width-1
      index.push(c-1,c,b-1,c,b,b-1)
    }
  }
  const g=new BufferGeometry()
  g.setAttribute('position',new Float32BufferAttribute(positions,3))
  g.setAttribute('uv',new Float32BufferAttribute(uv,2))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}
