import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { Vector3 } from 'three'
import { prepare } from '../../src/viewer/atlas/assets.ts'
import { cerebralRoute } from '../../src/viewer/flow/cerebral.ts'
import { feeder,inlet } from '../../src/viewer/flow/tree.ts'
import type { Segment,Site } from './branch.ts'

function load(id:string) {
  return prepare(Uint8Array.from(gunzipSync(readFileSync('assets/'+id+'.bin.gz'))).buffer,id)
}

export async function boundaries(){
  const reserves=new Map([[1,[] as Segment[]],[-1,[] as Segment[]]])
  const brain=await load('brain')
  function anchor(p:Vector3,r:number):Site{
    return {p:p.clone().multiplyScalar(1000),target:p,r,weight:0,count:0,vertex:0,children:[],adjacent:[]}
  }
  for(const id of ['overview-female','anatomy-female','overview-male','anatomy-male']){
    const body=await load(id)
    const {world,transform,paths,zoomRange}=cerebralRoute(body,brain)
    for(const [side,table] of reserves){
      const bed=body.vessels!.branches.find(b=>b.from===(side>0?'lBrain':'rBrain'))!
      function point(t:number){
        const v=new Vector3()
        bed.sample(t,v)
        return transform.toBrain(v)
      }
      for(const branch of body.vessels!.branches){
        if(![branch.from,branch.to].some(key=>key===bed.from||key===bed.to))continue
        const line=branch.stations.map(({p,radius})=>anchor(transform.toBrain(p),radius*transform.ratio*1000))
        for(let k=1;k<line.length;k++){
          const a=line[k-1],b=line[k]
          if(Math.max(a.p.y,b.p.y)<-42)continue
          table.push({a,b,r:Math.max(a.r,b.r)})
        }
      }
      for(const venous of [false,true]){
        const {time}=inlet(side,venous)
        const tangent=point(time+.01).sub(point(time-.01)).normalize()
        const path=feeder(side,venous,point(time),tangent)
        const r=venous?.8:.72
        let a=anchor(path.getPoint(0),r)
        for(let i=1;i<=18;i++){
          const b=anchor(path.getPoint(i/18),r)
          if(b.p.distanceTo(path.v3.clone().multiplyScalar(1000))>=1.4*r)table.push({a,b,r})
          a=b
        }
      }
      if(side<0)continue
      const [start,end]=zoomRange
      const segments=paths[0]
      const extent=paths.slice(1).flat().reduce((r,{v,r:size})=>Math.max(r,Math.hypot(v.y,v.z)+size),0)
      const seq=[...segments.slice(0,start+1),segments[end],...segments.slice(end+1)]
        .map(({v,r})=>anchor(v.clone().applyMatrix4(world),Math.max(.42,r/1000)))
      seq[start].r=seq[start+1].r=Math.max(.42,extent/1000+.035)
      for(let i=1;i<seq.length;i++){
        const a=seq[i-1],b=seq[i]
        table.push({a,b,r:Math.max(a.r,b.r)})
      }
    }
    body.dispose()
  }
  brain.dispose()
  return reserves
}
