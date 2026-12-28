import { closeSync, openSync, writeFileSync } from 'node:fs'
import { Vector3, type Mesh } from 'three'
import type { Body } from '#player'
import type { Station } from '../../src/viewer/flow/walls.ts'
import { posePoint } from '../../src/viewer/muscle/joints.ts'
import type { anatomy } from '../alignment/space.ts'
import { contours } from './lumen.ts'

type Frame=ReturnType<typeof anatomy>
type Walls=Frame['still']

export function boundary(path:string,parts:Map<string,Mesh>,frame:Frame,body:Body,site:Station){
  const file=openSync(path,'wx')
  const write=(values:Uint32Array|Float32Array)=>writeFileSync(file,new Uint8Array(values.buffer,values.byteOffset,values.byteLength))
  const header=(...values:number[])=>write(Uint32Array.from(values))

  function pack(walls:Walls,kind:number){
    header(kind,walls.reduce((n,b)=>n+b.hull.faces.length,0))
    for(const {hull}of walls){
      const table=new Float32Array(hull.faces.length*9)
      for(const [i,t]of hull.faces.entries()){
        t.a.toArray(table,i*9)
        t.b.toArray(table,i*9+3)
        t.c.toArray(table,i*9+6)
      }
      write(table)
    }
  }

  try {
    const skin=(w:Walls[number])=>w.skin||w.key==='dermis'
    pack(frame.still.filter(skin),0)
    pack(frame.still.filter(w=>!skin(w)),1)
    const origin=new Vector3(),post=new Vector3(),offset=new Vector3()
    for(const {walls,pose}of frame.flex){
      pack(walls,2)
      for(const [key,m]of parts){
        if(!key.includes('_leg_'))continue
        const position=m.geometry.attributes.position
        header(position.count)
        // A local Jacobian maps each resting displacement into the flexed limb.
        const table=new Float32Array(position.count*12)
        for(let i=0;i<position.count;i++){
          origin.fromBufferAttribute(position,i)
          posePoint(origin,pose,key,post)
          offset.copy(post).multiplyScalar(1000).toArray(table,i*12)
          for(let k=0;k<3;k++){
            offset.copy(origin).setComponent(k,origin.getComponent(k)+.000125)
            posePoint(offset,pose,key,offset).sub(post).multiplyScalar(8000).toArray(table,i*12+(k+1)*3)
          }
        }
        write(table)
      }
    }
    contours(body,site,triangles=>{
      header(3,triangles.length/9)
      write(triangles)
    })
  } finally {
    closeSync(file)
  }
}
