import { Mesh,Vector3 } from 'three'
import { bronchioles,bronchiolePoint } from '../../src/viewer/chest/branches.ts'
import { respiratoryPath } from '../../src/viewer/chest/bronchus.ts'
import type { AcinarSite } from '../../src/viewer/chest/connection.ts'
import type { Airway } from '../../src/viewer/chest/fit.ts'
import { taper } from '../../src/viewer/flow/taper.ts'
import { triangles,surface } from '../alignment/surface.ts'

export function reserve(rows:number[],airways:Airway[],tap:AcinarSite,blood:ReturnType<typeof surface>){
  const {side,route,radiusRatio}=tap
  const p=new Vector3(),q=new Vector3(),d=new Vector3(),normal=new Vector3()
  const data=()=>Buffer.from(Int16Array.from(rows).buffer).toString('base64')
  const decode=()=>bronchioles(airways,data(),side,route,radiusRatio)
  const branches=decode()
  const root=branches.find(b=>b.root===airways[route]&&b.parent<0)!
  const {curve,radius,reach}=respiratoryPath(tap,root.a,root.control)
  const tube=new Mesh(taper(curve,t=>radius(t*reach),106,20,1.1))
  const distal=surface(triangles(tube))
  tube.geometry.dispose()
  for(const m of [tube.material].flat())m.dispose()
  const skin=tap.site.clone().multiplyScalar(1000)
  const sampled=branches.flatMap((b,i)=>{
    if(b===root)return []
    const length=b.a.distanceTo(b.b)*1000
    if(p.copy(b.a).multiplyScalar(1000).distanceTo(skin)>32+length)return []
    return [i]
  })
  const fixed=branches.indexOf(root)
  const unit=branches.map(b=>b.b.clone().multiplyScalar(1000))
  for(let step=0;step<12;step++){
    let changed=false
    const current=decode()
    for(const i of sampled){
      const b=current[i]
      const n=Math.ceil(b.a.distanceTo(b.b)*1e4)
      for(let j=0;j<=n;j++){
        const t=j/n
        bronchiolePoint(b,t,p).multiplyScalar(1e3)
        const limit=1000*(b.radius+(b.tip-b.radius)*t)*1.1+.072
        for(const shell of [blood,distal]){
          const gap=shell.nearest(p,q,normal,limit)
          if(gap>=limit)continue
          d.subVectors(p,q)
          const sign=d.dot(normal)<0?-1:1
          const a=b.parent<0||b.parent===fixed?0:1-t
          const s=.24*(limit-sign*gap)/(a*a+t*t+.001)
          d.normalize().multiplyScalar(sign*s)
          if(a)unit[b.parent].addScaledVector(d,a)
          unit[i].addScaledVector(d,t)
        }
      }
    }
    for(const i of sampled){
      const v=unit[i]
      const next=[Math.round(v.x*100),Math.round(v.y*100)-120000,Math.round(v.z*100)]
      for(let j=0;j<3;j++){
        if(rows[7*i+j+2]!==next[j])changed=true
        rows[7*i+j+2]=next[j]
      }
    }
    if(!changed)break
  }
}
