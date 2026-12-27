import { BufferAttribute, MathUtils, Vector3 } from 'three'

type Ring={c:Vector3,u:Vector3,v:Vector3}

// Invert the area of a circular segment to get liquid depth from occupied volume.
export function depth(fraction:number){
  if(fraction<=0)return 0
  if(fraction>=1)return 1
  const target=Math.PI*fraction
  let a=0,b=Math.PI
  for(let i=0;i<17;i++){
    const mid=(a+b)*.5
    if(mid-.5*Math.sin(2*mid)<target)a=mid
    else b=mid
  }
  return .5-.5*Math.cos(.5*(a+b))
}

export interface Column {level:number,reach:number,time:number}

export function meniscus(points:Vector3[],rows:number[][],frames:Ring[]){
  const bed:Vector3[]=[],normals:Vector3[]=[],heights:Float32Array[]=[],middle:number[]=[]
  const across=new Vector3(),tmp=new Vector3()
  let angle=0
  for(const [i,row] of rows.entries()){
    let x=0,y=0
    for(let j=Math.max(0,i-5);j<=Math.min(rows.length-1,i+5);j++){
      const weight=6-Math.abs(j-i)
      x+=weight*frames[j].u.y
      y+=weight*frames[j].v.y
    }
    const turn=Math.atan2(y,x)-angle
    const shift=Math.atan2(Math.sin(turn),Math.cos(turn))
    angle+=i===0?shift:MathUtils.clamp(shift,-.31,.31)
    const {u,v,c}=frames[i]
    across.copy(u).multiplyScalar(Math.cos(angle)).addScaledVector(v,Math.sin(angle)).normalize()
    const h=row.map(j=>tmp.subVectors(points[j],c).dot(across))
    const lo=Math.min(...h),hi=Math.max(...h)
    if(!(lo<0&&hi>0))throw Error('Invalid intestinal cross section '+i)
    bed.push(points[row[h.indexOf(lo)]])
    normals.push(across.clone())
    heights.push(Float32Array.from(h,v=>(v-lo)/(hi-lo)))
    middle.push(-lo/(hi-lo))
  }

  function surface(count:number){
    const rim=new BufferAttribute(new Float32Array(4*count),4)
    const normal=new BufferAttribute(new Float32Array(3*count),3)
    for(const [i,row]of rows.entries()){
      const p=bed[i],n=normals[i]
      for(const [j,vertex]of row.entries()){
        rim.setXYZW(vertex,p.x,p.y,p.z,heights[i][j])
        normal.setXYZ(vertex,n.x,n.y,n.z)
      }
    }
    return {rim,normal}
  }

  function immerse(p:Vector3,i:number,j:number,next:number,t:number,r:number,column:Column){
    const arc=MathUtils.lerp(heights[i][j],heights[i][next],t)
    const elevation=MathUtils.lerp(middle[i],arc,r)
    const wave=.5+.5*Math.sin((36+i/4)*.75-column.time*2.7)
    const nose=MathUtils.smoothstep(column.reach*960-i,0,4)
    const height=.8*column.level*nose
    if(elevation>height)p.lerp(bed[i],1-height/elevation)
    p.lerp(frames[i].c,.012+.16*wave**3)
  }
  return {surface,immerse}
}
