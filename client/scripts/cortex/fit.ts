import { Vector3 } from 'three'
import { exchangeBed,type Station } from '../../src/viewer/flow/capillaries.ts'

// A fitted fork needs room for three separate openings even where the mask merges two nearby branches.
export function spread(paths:Station[][]){
  const {nodes,degree}=exchangeBed(paths)
  const limit=1.22
  for(let j=2;j<nodes.length;j++){
    const center=nodes[j]
    const limbs=degree[j].map(c=>c.start===j?c.nodes:[...c.nodes].reverse())
    const v=center.v
    const axes=limbs.map(a=>{
      const next=a.find(p=>p.v.distanceTo(v)>1.6*center.r)!
      return next.v.clone().sub(v).normalize()
    })
    for(let i=0;i<limbs.length;i++){
      const k=(i+1)%limbs.length
      const a=axes[i],b=axes[k]
      const theta=a.angleTo(b)
      if(theta>=limit)continue
      const middle=a.clone().add(b).normalize(),side=a.clone().sub(b).normalize()
      for(const index of [i,k]){
        const arm=limbs[index]
        const reach=Math.min(center.r*13.5,v.distanceTo(arm.at(-1)!.v))
        const q=new Vector3()
        let distance=0,last=v
        for(const n of arm.slice(1,-1)){
          distance+=n.v.distanceTo(last)
          last=n.v.clone()
          const d=q.copy(n.v).sub(v).length()
          if(distance>reach)break
          const sign=index===i?1:-1
          const gap=Math.min(n.r*.73,Math.max(0,Math.min(d*Math.sin(limit*.5),n.r*1.48)-sign*q.dot(side)))
          const fade=Math.min(1,2.7*(1-distance/reach))
          n.v.addScaledVector(side,gap*sign*fade).addScaledVector(middle,-gap*.18*fade)
        }
      }
    }
  }
}
