import { Color, DoubleSide, InstancedMesh, MeshStandardMaterial, Object3D, Vector3 } from 'three'
import type { VascularModel } from '../flow/routes.ts'
import { erythrocyte } from '../flow/erythrocyte.ts'
import { parcel, pathsByBody } from '../../simulation/perfusion.ts'
import type { Vitals } from '../../simulation/vitals.ts'
import { seed,suspension } from '../flow/particles.ts'
import { mixture,type Concentrations } from '../flow/markers.ts'
import { valves, type Fit } from './fit.ts'
import type { conduit } from './conduit.ts'

type Channel=ReturnType<typeof conduit>

export function trace(rig:Fit,channels:Channel[],network:VascularModel) {
  const paths=pathsByBody[network.body]
  const markers=paths.flatMap((loop,i)=>{
    const count=Math.ceil(loop.flow*loop.seconds/(60*3.2))
    return Array.from({length:count},(_,j)=>({loop,offset:loop.seconds*(j+seed(i))/count,order:i+j}))
  })
  const material=new MeshStandardMaterial({color:0xffffff,roughness:.34,side:DoubleSide,transparent:true})
  const near=erythrocyte(),far=erythrocyte(13)
  material.forceSinglePass=true
  const cells=new InstancedMesh(far,material,markers.length)
  const solute=suspension(markers.length)
  cells.frustumCulled=false
  cells.setColorAt(0,new Color())
  const dummy=new Object3D(), p=dummy.position
  const oxygenated=new Color(0xe32f20), returning=new Color(0x802336)
  const joins=[...rig.joins,...rig.returns]
  const routes=new Map<number,number[]>()
  joins.forEach((v,i)=>routes.set(v.branch,[...routes.get(v.branch)??[],i]))
  const spread=new Vector3(),offset=new Vector3()
  const atrium=.0036,ventricle=.0032,inlet=.00129,outlet=.00255
  function sample(edge:number,t:number,i:number,p:Vector3):number|undefined {
    const candidates=routes.get(edge)
    if(!candidates)return
    const selected=candidates[i%candidates.length]
    const j=joins[selected]
    const path=channels[selected]
    if (selected>=valves.length) {
      if(t<j.join){
        if(candidates.length<2)return
        const branch=network.branches[edge]
        const start=branch.phaseAt(j.station-1)
        if(t<start)return
        const u=(t-start)/(j.join-start)
        branch.sample(t,p)
        rig.follow(p).addScaledVector(offset.subVectors(j.end,j.cuff!.mid),u*u*(3-2*u))
        return 0
      }
      if(t>.83) {
        p.lerpVectors(j.center,rig.centers.get(j.index)!,(t-.83)/.17)
        return inlet+(atrium-inlet)*((t-.83)/.17)**2
      }
      const u=(.83-t)/(.83-j.join)
      path.along(u,p)
      return (1-u)*inlet
    }
    const center=rig.centers.get(j.index)!
    if(j.b) {
      const into=rig.centers.get(valves[selected].into!)!
      if(t<.4) p.lerpVectors(center,j.a.center,t/.4)
      else if(t<.6) path.along((t-.4)/.2,p)
      else if(t<.79) p.lerpVectors(j.b.center,into,(t-.6)/.19)
      else {
        const next=channels[selected+1]
        const u=(t-.79)/.21
        if(u<.94)p.lerpVectors(into,joins[selected+1].center,u/.94)
        else next.along((u-.94)/.06*next.gate,p)
      }
      if(t<.5)return .0016+(atrium-.0016)*Math.cos(Math.PI*t)**2
      return t<.79?.0016+(ventricle-.0016)*Math.sin((t-.5)*Math.PI/.58)
        :ventricle+(outlet-ventricle)*(t-.79)/.21
    }
    if(t>j.join)return
    const u=t/j.join
    path.along(path.gate+(1-path.gate)*u,p)
    return (outlet+.002*Math.sin(Math.PI*u))*(1-u)
  }
  function project(edge:number,t:number,i:number,time:number,p:Vector3) {
    const radius=sample(edge,t,i,p)
    if(radius==null)return
    const angle=i*1.341+time*.86
    spread.set(Math.cos(angle),Math.sin(angle),Math.sin(i*2.6)).normalize().multiplyScalar(radius*Math.sqrt(seed(i)))
    const valve=valves.findIndex(v=>v.branch===edge)
    if(valve>=0) {
      const out=joins[valve].b&&t>.79
      const normal=joins[out?valve+1:valve].axis
      const u=out?Math.min(1,(1-t)/.17):joins[valve].b?Math.min(1,Math.abs(t-.5)/.158):Math.min(1,t/.17)
      spread.addScaledVector(normal,-spread.dot(normal)*(1-u))
    }
    p.add(spread)
    return radius
  }
  function update(frame:Vitals,alpha:number,pixelsPerMeter=Infinity,dye?:Concentrations,height=1) {
    cells.geometry=pixelsPerMeter*.0021>24?near:far
    solute.begin(height,1,0,26,alpha)
    let count=0
    for(let i=0;i<markers.length;i++){
      const {loop,offset,order}=markers[i]
      if(dye){
        const edge=parcel(loop,frame.seconds+offset+.43*loop.seconds,frame)
        const room=project(edge.index,edge.fraction,order+31,frame.seconds,p)
        if(room){
          const fluid=mixture(dye,edge.index,edge.fraction)
          solute.add(p,room*.59,fluid.strength,fluid.fraction)
        }
      }
      const {index,fraction}=parcel(loop,frame.seconds+offset,frame)
      const radius=project(index,fraction,order,frame.seconds,p)
      if(!radius)continue
      const angle=i*1.341+frame.seconds*.86
      dummy.rotation.set(i*.75+frame.seconds*.8,angle,i*.73+frame.seconds)
      dummy.scale.setScalar(Math.min(.00027,radius*.14)*(.79+.24*seed(order)))
      dummy.updateMatrix()
      cells.setMatrixAt(count,dummy.matrix)
      cells.setColorAt(count++,index===8 || index===9 || index===4 || index===7 ? oxygenated : returning)
    }
    solute.end()
    cells.count=count
    material.opacity=alpha*.92
    for(const a of [cells.instanceMatrix,cells.instanceColor])if(a&&count){
      a.clearUpdateRanges()
      a.addUpdateRange(0,count*a.itemSize)
      a.needsUpdate=true
    }
  }
  return {cells,solute:solute.points,project,center:sample,update,dispose(){
    solute.dispose()
    cells.dispose()
    near.dispose()
    far.dispose()
    material.dispose()
  }}
}
