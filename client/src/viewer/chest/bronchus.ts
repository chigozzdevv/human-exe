import { BufferGeometry,CubicBezierCurve3,CurvePath,LineCurve3,Vector3 } from 'three'
import { cuff,geometry,meshData,rings } from '../flow/collar.ts'
import { joinWalls } from '../flow/seam.ts'
import { taper } from '../flow/taper.ts'
import { alveolarDuct,entrance,inletRadius,mouth } from './acini.ts'
import type { AcinarSite } from './connection.ts'

function cut(wall:BufferGeometry,tube:BufferGeometry,center:Vector3){
  const pos=wall.attributes.position,tri=wall.index!.array
  const near=new Uint8Array(pos.count),local=new Map<number,number>()
  const lookup=new Map<string,number>(),v=new Vector3()
  for(let i=0;i<pos.count;i++)if(v.fromBufferAttribute(pos,i).distanceToSquared(center)<.007**2)near[i]=1
  const points:Vector3[]=[],index:number[]=[],other:number[]=[]
  function vertex(i:number){
    if(!local.has(i)){
      const p=new Vector3().fromBufferAttribute(pos,i)
      local.set(i,points.push(p)-1)
      lookup.set(p.toArray().join('/'),i)
    }
    return local.get(i)!
  }
  for(let j=0;j<tri.length;j+=3){
    const a=tri[j],b=tri[j+1],c=tri[j+2]
    if(near[a]||near[b]||near[c])index.push(vertex(a),vertex(b),vertex(c))
    else other.push(a,b,c)
  }
  const patch=geometry({points,index})
  const joined=joinWalls(patch,tube,true)
  const result=meshData(joined.wall)
  const graft=meshData(joined.tube)
  const rest=Array.from({length:pos.count},(_,i)=>new Vector3().fromBufferAttribute(pos,i))
  const indices=result.points.map(p=>lookup.get(p.toArray().join('/'))??rest.push(p)-1)
  for(const j of result.index)other.push(indices[j])
  const g=geometry({points:rest,index:other})
  g.computeBoundingBox()
  g.userData=wall.userData
  wall.copy(g)
  for(const m of [patch,tube,joined.wall,joined.tube,g])m.dispose()
  return graft
}

export function respiratoryPath(tap:AcinarSite,root:Vector3,control:Vector3){
  const target=(z:number)=>new Vector3(0,0,z).applyMatrix4(tap.frame)
  const axis=tap.site.clone().sub(root).normalize()
  const trunk=control.clone().sub(root).normalize()
  const away=axis.clone().addScaledVector(trunk,-trunk.dot(axis)).normalize()
  axis.lerp(away,tap.departure).normalize()
  const curve=new CubicBezierCurve3(root,root.clone().addScaledVector(axis,.004),target(-5690),target(entrance))
  curve.arcLengthDivisions=480
  const distal=new CurvePath<Vector3>()
  distal.arcLengthDivisions=624
  distal.add(curve)
  distal.add(new LineCurve3(target(entrance),target(mouth)))
  const reach=curve.getLength()/distal.getLength()
  function radius(t:number){
    if(t<=reach)return (inletRadius+115*(1-t/reach)**1.15)*1e-6
    const z=entrance+(mouth-entrance)*(t-reach)/(1-reach)
    const w=Math.max(0,(z+209)/100)
    return (44+(inletRadius-44)*(.5+.5*Math.cos(w*Math.PI)))*1e-6
  }
  return {curve,distal,radius,reach}
}

export function respiratoryDuct(tap:AcinarSite,wall:BufferGeometry,root:Vector3,control:Vector3){
  const {curve,distal,radius,reach}=respiratoryPath(tap,root,control)
  const tube=taper(curve,t=>radius(t*reach),106,20,1.1)
  const trimmed=cut(wall,tube,root)
  const duct=alveolarDuct()
  const apertures=rings(trimmed)
  if(apertures.length!==2)throw Error('Expected two open ends on the respiratory bronchiole')
  const end=apertures.find(row=>trimmed.points[row[0]].distanceTo(curve.v3)<.00016)!
  const start=apertures.find(row=>row!==end)!
  const inverse=tap.frame.clone().invert()
  const original=start.map(j=>trimmed.points[j].clone())
  const points=trimmed.points
  for(const p of points)p.applyMatrix4(inverse)
  for(const j of end)points[j].z-=31
  const first=points.length
  for(const p of duct.points)points.push(p)
  cuff(trimmed,end.reverse(),duct.inlet.map(i=>first+i))
  for(const i of duct.index)trimmed.index.push(first+i)
  const local=geometry(trimmed)
  const physical=local.clone().applyMatrix4(tap.frame)
  // Retain the original, shared cut coordinates even after conversion to local micrometres.
  for(const [j,i] of start.entries()){
    const p=original[j]
    physical.attributes.position.setXYZ(i,p.x,p.y,p.z)
  }
  return {distal,radius,local,physical,first,start,reach}
}
