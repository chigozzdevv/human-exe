import { BufferGeometry, Float32BufferAttribute, Vector3, type Curve } from 'three'

export function taper(path:Pick<Curve<Vector3>,'getPointAt'|'getTangentAt'>,radius:(u:number)=>number,steps=56,sides=12,exponent=1,seal=false) {
  const radial=new Vector3(),v=new Vector3(),p=new Vector3(),axis=new Vector3(),side=new Vector3()
  const g=new BufferGeometry(),verts=new Float32BufferAttribute(new Float32Array(((steps+1)*sides+Number(seal))*3),3)
  const indices:number[]=[]
  for(let i=0;i<=steps;i++) {
    const t=i/steps,u=exponent>0?1-(1-t)**exponent:t**-exponent
    path.getPointAt(u,p)
    path.getTangentAt(u,axis)
    if(!i) v.set(0,Number(Math.abs(axis.x)>=.76),0).setX(Number(Math.abs(axis.x)<.76))
    v.addScaledVector(axis,-axis.dot(v)).normalize()
    side.crossVectors(axis,v)
    const r=radius(u)
    for(let j=0;j<sides;j++) {
      const angle=2*Math.PI*j/sides
      const at=i*sides+j,next=i*sides+(j+1)%sides
      radial.copy(p).addScaledVector(v,Math.cos(angle)*r).addScaledVector(side,Math.sin(angle)*r)
      verts.setXYZ(at,radial.x,radial.y,radial.z)
      if(i>0) indices.push(at-sides,next-sides,at,at,next-sides,next)
    }
  }
  if(seal) {
    path.getPointAt(0,p)
    const center=verts.count-1
    verts.setXYZ(center,p.x,p.y,p.z)
    for(let i=0;i<sides;i++)indices.push(center,(i+1)%sides,i)
  }
  g.setAttribute('position',verts)
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}
