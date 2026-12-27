import { Vector3 } from 'three'

// Intersect a horizontal slice with a second plane to keep each sample inside one connected pocket.
export function poolSamples(points:Vector3[],faces:number[]){
  const segments=new Float64Array(faces.length*2)
  const depths:number[]=[]
  const a=new Vector3(),b=new Vector3()
  let bottom=0,ceiling=0
  function fill(lo:number,hi:number){
    bottom=lo
    ceiling=hi
  }
  function sample(height:number,width:number,depth:number,p:Vector3) {
    if(ceiling<=bottom)return false
    const y=bottom+(ceiling-bottom)*height
    let count=0,lo=Infinity,hi=-Infinity,widest=0,mid=0
    for(let i=0;i<faces.length;i+=3){
      const q=points[faces[i]],r=points[faces[i+1]],s=points[faces[i+2]]
      const first=q.y<y,second=r.y<y,third=s.y<y
      if(first===second&&second===third)continue
      const v=first===second?s:second===third?q:r
      const u=v===q?r:q,w=v===s?r:s
      a.lerpVectors(v,u,(y-v.y)/(u.y-v.y))
      b.lerpVectors(v,w,(y-v.y)/(w.y-v.y))
      const span=Math.abs(a.x-b.x)
      if(!span)continue
      if(span>widest){mid=(a.x+b.x)/2;widest=span}
      lo=Math.min(lo,a.x,b.x)
      hi=Math.max(hi,a.x,b.x)
      segments[count++]=a.x
      segments[count++]=b.x
      segments[count++]=a.z
      segments[count++]=b.z
    }
    for(let pass=0;pass<2;pass++){
      const x=pass?mid:lo+(hi-lo)*width
      depths.length=0
      for(let i=0;i<count;i+=4){
        const l=segments[i],r=segments[i+1]
        if((l<=x)===(r<=x))continue
        const z=segments[i+2],end=segments[i+3]
        depths.push(z+(end-z)*(x-l)/(r-l))
      }
      if(!depths.length||depths.length%2)continue
      depths.sort((a,b)=>a-b)
      let total=0
      for(let i=1;i<depths.length;i+=2)total+=depths[i]-depths[i-1]
      let target=total*depth
      for(let i=1;i<depths.length;i+=2){
        const span=depths[i]-depths[i-1]
        if(span>0&&target<=span){
          const t=Math.min(.974,Math.max(.026,target/span))
          p.set(x,y,depths[i-1]+t*span)
          return true
        }
        target-=span
      }
    }
    return false
  }
  return {fill,sample}
}
