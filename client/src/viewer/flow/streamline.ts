import {Vector3} from 'three'

type Path=(time:number,center:Vector3)=>number

// Transport the cross-section along the curve so a turn cannot flip a parcel across the lumen.
export function streamline(sample:Path,duration:number,segments:number){
  const dt=duration/segments
  const radii=new Float32Array(segments+1)
  const chords=new Float32Array(segments)
  const normals:Vector3[]=[],sides:Vector3[]=[]
  const a=new Vector3(),b=new Vector3(),center=new Vector3(),prev=new Vector3()
  const axis=new Vector3(),normal=new Vector3(0,1,0),side=new Vector3()
  for(let i=0;i<=segments;i++){
    const t=dt*i
    const radius=sample(t,center)
    sample(Math.max(0,t-dt),a)
    sample(Math.min(duration,t+dt),b)
    axis.subVectors(b,a).normalize()
    if(!i&&Math.abs(axis.y)>.9)normal.set(1,0,0)
    normal.addScaledVector(axis,-axis.dot(normal)).normalize()
    side.crossVectors(axis,normal)
    if(!(radius>0)||side.lengthSq()<.99)throw RangeError('Invalid flow cross-section')
    normals.push(normal.clone())
    sides.push(side.clone())
    radii[i]=radius
    if(i){
      chords[i-1]=center.distanceTo(prev)
      radii[i]=Math.min(radius,radii[i-1]+.22*chords[i-1])
    }
    prev.copy(center)
  }
  for(let i=segments-1;i>=0;i--)radii[i]=Math.min(radii[i],radii[i+1]+.22*chords[i])
  return (t:number,p:Vector3,angle:number,radial:number,clearance:number)=>{
    const at=Math.min(segments,Math.max(0,t/dt))
    const j=Math.min(segments-1,Math.floor(at)),u=at-j
    sample(t,p)
    const width=radii[j]+u*(radii[j+1]-radii[j])
    const d=Math.max(0,width*.84-clearance)*radial
    a.lerpVectors(normals[j],normals[j+1],u)
    b.lerpVectors(sides[j],sides[j+1],u)
    p.addScaledVector(a,d*Math.cos(angle)).addScaledVector(b,d*Math.sin(angle))
    return width
  }
}

// Compress distant branches while preserving velocity at the tissue boundary.
export function approachTime(length:number,speed:number,scale:number){
  const elapsed=scale*Math.log1p(length/scale)/speed
  return {elapsed,position:(t:number)=>Math.min(1,scale*Math.expm1(t*speed/scale)/length)}
}
