import { BufferAttribute, BufferGeometry, DynamicDrawUsage, MathUtils, Ray, Vector3 } from 'three'
import type { Digestive } from './trace.ts'
import type { Column } from './liquid.ts'

export function pylorus({storage,groups,axis}:Digestive,rim:BufferAttribute){
  const {current,rings}=storage.outlet
  const vertices=rings.flat(),local=new Map(vertices.map((v,j)=>[v,j]))
  const index:number[]=[]
  const adjacent=new Map(rings.map(row=>[axis.getW(row[0]),[] as number[]]))
  const faces=groups[1]
  for(let i=0;i<faces.length;i+=3){
    const x=local.get(faces[i]),y=local.get(faces[i+1]),z=local.get(faces[i+2])
    if(x===undefined||y===undefined||z===undefined)continue
    index.push(x,y,z)
    for(const q of new Set([x,y,z].map(v=>axis.getW(vertices[v]))))adjacent.get(q)!.push(i)
  }
  const geometry=new BufferGeometry()
  const positions=new BufferAttribute(new Float32Array(3*vertices.length),3).setUsage(DynamicDrawUsage)
  geometry.setAttribute('position',positions)
  geometry.setIndex(index)
  const p=new Vector3(),center=new Vector3(),bottom=new Vector3()

  const ray=new Ray(),hit=new Vector3()
  function contain(station:number){
    // A concave muscle fold can intersect the chord from the bed to the opposite wall.
    ray.origin.copy(center)
    ray.direction.subVectors(p,center).normalize()
    let radius=p.distanceTo(center)
    for(const i of adjacent.get(station)!){
      if(ray.intersectTriangle(current[faces[i]],current[faces[i+1]],current[faces[i+2]],false,hit))
        radius=Math.min(radius,hit.distanceTo(center))
    }
    ray.at(radius*.988,p)
  }

  function update(column:Column,gate:number,level:number){
    geometry.setDrawRange(0,0)
    if(gate<=0||column.reach<=0||column.level<.001)return
    const seam=rings.at(-1)!
    if(seam.every(v=>current[v].y<=level))return
    let cursor=0
    for(const row of rings){
      let low=current[row[0]],high=low.y
      center.setScalar(0)
      for(const v of row){
        const point=current[v]
        center.add(point)
        if(point.y<low.y)low=point
        high=Math.max(high,point.y)
      }
      if(cursor===0&&low.y>=level)return
      const q=axis.getW(row[0]),height=Math.max(.00001,high-low.y)
      center.divideScalar(row.length)
      bottom.copy(low)
      if(row===seam){
        center.fromBufferAttribute(axis,row[0])
        bottom.fromBufferAttribute(rim,row[0])
      }
      const fill=column.level
      const wave=fill+.14*fill*(1-fill)*Math.sin(q*.89-3*column.time)
      const nose=MathUtils.smoothstep(column.reach*960,0,4)
      const film=Math.min(1,(.001+.003*gate)/height)
      // The film follows the contracting wall and meets the bowel at the same wetted cross section.
      const depth=wave*MathUtils.lerp(film,nose,MathUtils.smoothstep(q,34,36))
      for(const v of row){
        const h=row===seam?rim.getW(v):(current[v].y-low.y)/height
        p.lerpVectors(bottom,current[v],Math.min(1,depth/Math.max(.00001,h)))
        if(row===seam||h<=depth||high<level)p.lerp(center,.012)
        else contain(q)
        positions.setXYZ(cursor++,p.x,p.y,p.z)
      }
    }
    positions.needsUpdate=true
    geometry.computeVertexNormals()
    geometry.setDrawRange(0,index.length)
  }
  return {geometry,update,vertices}
}
