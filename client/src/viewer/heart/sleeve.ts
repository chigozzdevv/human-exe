import { dynamicNormals } from '../normals.ts'
import { BufferAttribute,BufferGeometry,DynamicDrawUsage,Vector3 } from 'three'

export function sleeve(rows:number[][]) {
  const geometry=new BufferGeometry()
  const faces:number[]=[],offset:number[]=[]
  let count=0
  for(const [i,knots] of rows.entries()){
    offset.push(count)
    count+=knots.length
    if(!i)continue
    const prev=rows[i-1]
    // Stitch the original rim vertices even when neighbouring sections have different counts.
    let a=0,b=0
    while(a<prev.length||b<knots.length){
      const left=offset[i-1]+a%prev.length,right=offset[i]+b%knots.length
      const x=prev[a+1]??1,y=knots[b+1]??1
      if(b===knots.length||a<prev.length&&x<=y)faces.push(left,offset[i-1]+(++a)%prev.length,right)
      else faces.push(left,offset[i]+(++b)%knots.length,right)
    }
  }
  const position=new BufferAttribute(new Float32Array(count*3),3).setUsage(DynamicDrawUsage)
  geometry.setAttribute('position',position)
  geometry.setIndex(faces)
  const refresh=dynamicNormals(geometry)
  function end() {
    position.needsUpdate=true
    refresh()
  }
  function set(i:number,j:number,p:Vector3){position.setXYZ(offset[j]+i,p.x,p.y,p.z)}
  const a=new Vector3(),b=new Vector3()
  function sample(row:number,t:number){
    const knots=rows[row],u=t-Math.floor(t)
    const right=knots.findIndex(n=>n>u)
    const i=right<0?knots.length-1:right-1
    const f=(u-knots[i])/((knots[i+1]??1)-knots[i])
    const first=offset[row]+i,last=offset[row]+(i+1)%knots.length
    return (out:Vector3)=>out.lerpVectors(a.fromBufferAttribute(position,first),b.fromBufferAttribute(position,last),f)
  }
  return {geometry,position,offset,end,set,sample,rows}
}
