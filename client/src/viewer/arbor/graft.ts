import { Vector3 } from 'three'

export type Station=[number,number,number,number,number]
export type Link={
  patch:number
  parent:number
  route:number
  share:number
  transit:[number,number,number,number]
  origin?:number
  source?:string
  atParent:number[]
  atPatch:number[]
  sleeve?:Station[]
  lumen?:number[][]
  enclosed?:boolean
}
export type Arbor={order:string[],links:Link[],fields:Record<string,string>}

export function sleeve(sections:Station[],sides:number){
  const p=sections.map(row=>new Vector3(row[0],row[1],row[2]))
  const vertices:Vector3[]=[],samples:number[]=[],indices:number[]=[]
  const normal=new Vector3(0,0,1),tangent=new Vector3(),binormal=new Vector3()
  for(const [i,center]of p.entries()){
    tangent.subVectors(p[Math.min(i+1,p.length-1)],p[Math.max(i-1,0)]).normalize()
    if(Math.abs(tangent.dot(normal))>.98)normal.set(1,0,0)
    if(Math.abs(tangent.dot(normal))>.98)normal.set(0,1,0)
    normal.addScaledVector(tangent,-tangent.dot(normal)).normalize()
    binormal.crossVectors(tangent,normal)
    const radius=sections[i][3]
    for(let j=0;j<sides;j++){
      const angle=j*2*Math.PI/sides
      vertices.push(center.clone().addScaledVector(normal,radius*Math.cos(angle)).addScaledVector(binormal,radius*Math.sin(angle)))
      samples.push(sections[i][4])
      if(i){
        const a=(i-1)*sides+j,b=(i-1)*sides+(j+1)%sides
        indices.push(a,b,a+sides,b,b+sides,a+sides)
      }
    }
  }
  const limit=(p.length-1)*sides
  for(let j=1;j<sides-1;j++)indices.push(0,j+1,j,limit,limit+j,limit+j+1)
  return {vertices,indices,samples}
}
