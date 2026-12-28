import { BufferAttribute,BufferGeometry,Vector3 } from 'three'

export function ribbon(trace:Vector3[]) {
  const n=trace.length
  const steps=(n-1)*5,sides=10
  const vertices=new Float32Array((steps+1)*sides*3)
  const triangles:number[]=[]
  const anchor=(i:number)=>trace[Math.max(0,Math.min(n-1,i))]
  const faces=trace.map((p,i)=>{
    const a=anchor(i-1),b=anchor(i+1)
    const axis=b.clone().sub(a)
    const turn=p.clone().sub(a)
    const side=axis.cross(turn)
    if(side.lengthSq()<1e-8)return new Vector3()
    return side.normalize()
  })
  faces[0].copy(faces[1])
  for(let i=1;i<n;i++){
    if(faces[i].lengthSq()<.01)faces[i].copy(faces[i-1])
    if(faces[i].dot(faces[i-1])<0)faces[i].negate()
  }
  const position=new Vector3(),tangent=new Vector3(),wide=new Vector3(),normal=new Vector3()
  for(let k=0;k<=steps;k++){
    const u=k/5,i=Math.min(n-2,Math.floor(u)),t=u-i
    const a=anchor(i-1),b=anchor(i),c=anchor(i+1),d=anchor(i+2)
    // A cubic B-spline smooths the alpha carbon trace without bridging missing residues.
    position.copy(a).multiplyScalar((1-t)**3/6)
      .addScaledVector(b,(4-6*t*t+3*t**3)/6).addScaledVector(c,(1+3*t+3*t*t-3*t**3)/6)
      .addScaledVector(d,t**3/6)
    tangent.copy(a).multiplyScalar(-.5*(1-t)**2).addScaledVector(b,1.5*t*t-2*t)
      .addScaledVector(c,.5+t-1.5*t*t).addScaledVector(d,.5*t*t).normalize()
    wide.lerpVectors(faces[i],faces[i+1],t)
    wide.addScaledVector(tangent,-wide.dot(tangent))
    if(wide.lengthSq()<1e-8)wide.set(0,Math.abs(tangent.y)<.98?1:0,1).cross(tangent)
    wide.normalize()
    normal.crossVectors(tangent,wide)
    const taper=Math.min(1,.12+Math.min(k,steps-k)*.34)
    for(let j=0;j<sides;j++){
      const index=k*sides+j,angle=2*Math.PI*j/sides
      const w=1.56*Math.cos(angle)*taper,h=.43*Math.sin(angle)*taper
      vertices.set([position.x+w*wide.x+h*normal.x,position.y+w*wide.y+h*normal.y,position.z+w*wide.z+h*normal.z],index*3)
      if(k===steps)continue
      const next=k*sides+(j+1)%sides
      triangles.push(index,next,index+sides,next,next+sides,index+sides)
    }
  }
  const mesh=new BufferGeometry()
  mesh.setAttribute('position',new BufferAttribute(vertices,3))
  mesh.setIndex(triangles)
  mesh.computeVertexNormals()
  return mesh
}
