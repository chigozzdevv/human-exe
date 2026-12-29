import assert from 'node:assert/strict'
import { Matrix4,OrthographicCamera,Quaternion,Triangle,Vector3,type BufferGeometry } from 'three'
import { surface } from '../../scripts/alignment/surface.ts'
import { descent,withdrawal } from '../../src/viewer/flow/descent.ts'
import { cellDepth,soluteIndex,corticalSolutes,soluteFade,soluteDepth } from '../../src/viewer/flow/transit.ts'
import { sampleSolute } from '../../src/viewer/flow/particles.ts'
import { corticalFlow } from '../../src/viewer/flow/exchange.ts'
import { bridgeCamera } from '../../src/viewer/micro/barrier.ts'
import { closeup } from '../../src/viewer/flow/windows.ts'
import { cranialExit,frameCamera,tourDepth } from '../../src/viewer/atlas/journey.ts'
import type { cerebral } from '../../src/viewer/flow/cerebral.ts'
import type { capillaryMarkers } from '../../src/viewer/flow/markers.ts'

export function checkExchange(g:BufferGeometry,world:Matrix4,markers:ReturnType<typeof capillaryMarkers>){
  const {graph,lines}=markers
  const {pressure,channels,degree}=graph
  const pos=g.attributes.position
  const at=Array.from({length:pos.count},(_,i)=>new Vector3().fromBufferAttribute(pos,i))
  const triangles:Triangle[]=[],indices=g.index!.array
  for(let i=0;i<indices.length;i+=3)triangles.push(new Triangle(at[indices[i]],at[indices[i+1]],at[indices[i+2]]))
  const shell=surface(triangles)
  const transform=world.clone().premultiply(new Matrix4().makeScale(1e6,1e6,1e6))
  const p=new Vector3()
  assert.equal(pressure.length,44)
  assert.equal(channels.length,64)
  assert.equal(pressure[0],1)
  assert.equal(pressure[1],0)
  for(const [i,edges] of degree.entries()){
    const transfer=edges.reduce((sum,c)=>sum+(c.start===i?c.flow:-c.flow),0)
    assert.equal(edges.length,i<2?1:3)
    assert.ok(Math.abs(transfer-(i===0?1:i===1?-1:0))<1e-7)
  }
  for(const c of channels){
    const amount=lines.reduce((sum,line)=>sum+(line.channels.includes(c)?line.fraction:0),0)
    assert.ok(amount>0&&Math.abs(amount-Math.abs(c.flow))<1e-7)
    assert.ok((pressure[c.start]-pressure[c.end])*c.flow>0)
    if(!c.path)assert.ok(c.flow>0)
    for(let j=1;j<c.nodes.length;j++)for(let k=0;k<6;k++){
      p.lerpVectors(c.nodes[j-1].v,c.nodes[j].v,k/6).applyMatrix4(transform)
      assert.ok(shell.inside(p),'Tracer outside the cortical wall at '+p.toArray())
    }
  }
  for(const line of lines){
    assert.ok(line.duration>0)
    assert.equal(line.route[0],graph.nodes[0])
    assert.equal(line.route.at(-1),graph.nodes[1])
    for(const t of [0,.125,.5,.78,1]){
      assert.ok(line.sample(t,p)>0)
      const q=p.clone()
      line.sample(.214,p)
      line.sample(t,p)
      assert.ok(p.equals(q))
    }
  }
}

export function checkTransit(head:ReturnType<typeof cerebral>,shell:Pick<ReturnType<typeof surface>,'inside'>){
  const {stem,sampled,route:{projection,world}}=head
  const {transit}=stem
  const transform=world.clone().premultiply(new Matrix4().makeScale(1e6,1e6,1e6))
  assert.ok(sampled&&projection)
  assert.equal(transit.legs.length,22)
  for(const station of head.route.paths[0].slice(head.route.zoomRange[0],head.route.zoomRange[1])){
    assert.ok(station.clearance&&station.clearance>0&&station.clearance<=station.r+.001)
  }
  const exposure={strength:.23,product:.06,tissue:0,net:0}
  const p=new Vector3()
  for(const feed of transit.feeds){
    const weights=new Map<typeof transit.legs[number],number>()
    for(let i=-8192;i<8192;i++) {
      const leg=feed.track(i)
      assert.equal(leg.entry>=0,feed.core)
      weights.set(leg,(weights.get(leg)??0)+1)
    }
    for(const leg of transit.legs.filter(s=>(s.entry>=0)===feed.core)){
      const fraction=(weights.get(leg)??0)*feed.total/16384
      assert.ok(Math.abs(fraction-leg.line.fraction)<.001)
    }
  }
  for(const t of [0,12.318,.521,19.41]){
    const close:{p:Vector3,opacity:number,product:number}[]=[]
    corticalFlow(sampled,t,exposure,(q,_,opacity,product=0)=>{
      close.push({p:q.clone().applyMatrix4(projection),opacity,product})
    })
    for(const kind of ['cell','plasma'] as const){
      const seen=new Map<number,Vector3>()
      const slots=new Set<number>()
      transit.each(kind,t,(point,axis,r,id,near,index)=>{
        assert.ok(r>0&&Math.abs(axis.length()-1)<1e-5)
        assert.ok(!seen.has(id))
        seen.set(id,point.clone())
        assert.ok(shell.inside(p.copy(point).applyMatrix4(transform)),kind+' outside the connected lumen at '+point.toArray())
        if(!near)return
        assert.ok(!slots.has(index))
        slots.add(index)
        if(kind==='plasma'){
          const {weight,violet}=sampleSolute(exposure.strength,exposure.product,soluteIndex(id,index))
          assert.equal(close[index].product,violet)
          assert.equal(close[index].opacity,weight*soluteFade(soluteDepth(index,t)))
          assert.ok(close[index].p.distanceTo(point)<1e-7)
        }else{
          const h=2*cellDepth(index,t)+40
          const i=Math.min(79,Math.floor(h))
          p.lerpVectors(sampled.stations[i].center,sampled.stations[i+1].center,h-i).applyMatrix4(projection)
          assert.ok(p.distanceTo(point)<1e-7)
        }
      })
      if(kind==='plasma')assert.equal(slots.size,corticalSolutes)
      else assert.ok(slots.size>=4&&slots.size<=5)
      assert.ok(seen.size<transit.capacity(kind,1))
      let matches=0
      transit.each(kind,t+.0001,(point,_,__,id)=>{
        const before=seen.get(id)
        if(before){
          assert.ok(point.distanceTo(before)<1.6,'Discontinuous motion near '+point.toArray())
          matches++
        }
      })
      assert.ok(matches>=seen.size-2)
      let returned=0
      transit.each(kind,t,(v,_,__,id)=>{
        assert.ok(v.equals(seen.get(id)!))
        returned++
      },16)
      assert.ok(returned>seen.size/18)
    }
  }
}

export function checkDescent(head:ReturnType<typeof cerebral>){
  const camera=new OrthographicCamera()
  const {projection,world}=head.route
  const rotation=new Quaternion().setFromRotationMatrix(projection!)
  const matrix=new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(world))
  for(const aspect of [.46,1,1.6]){
    const view=(progress:number,wide:boolean)=>({view:wide?'wide' as const:'brain' as const,progress,inspecting:false})
    for(const wide of [false,true]){
      let last:ReturnType<typeof descent>
      for(let i=0;i<=1000;i++){
        const frame=view(i/1000,wide)
        const pose=descent(head,frame,tourDepth(frame),aspect)
        if(!pose)continue
        assert.ok(pose.span>0&&pose.fov>0&&pose.fov<90)
        if(last){
          assert.ok(pose.orientation.angleTo(last.orientation)<.05)
          assert.ok(pose.center.distanceTo(last.center)/pose.span<.076)
          assert.ok(Math.abs(Math.log(pose.span/last.span))<.066)
        }
        last=pose
      }
      const frame=view(wide?.106:.934,wide)
      const pose=descent(head,frame,tourDepth(frame),aspect)!
      const lens=bridgeCamera(head.sampled!,aspect,closeup(frame)!.phase)
      frameCamera(camera,lens,aspect,120)
      assert.ok(Math.abs(lens.span-pose.span)<1e-6)
      assert.ok(lens.center.applyMatrix4(projection!).distanceTo(pose.center)<1e-6)
      assert.ok(camera.quaternion.premultiply(rotation).angleTo(pose.orientation)<1e-6)
      assert.equal(descent(head,{...frame,inspecting:true},tourDepth(frame),aspect),undefined)
    }
    const resting={center:new Vector3(),span:.192/Math.min(1,aspect**.5),shift:0,yaw:1.3,pitch:0}
    let last=withdrawal(resting,cranialExit.blend[1],aspect,head)
    for(let i=Math.ceil(cranialExit.blend[1]*1000);i<=1000*cranialExit.whole;i++){
      const current=withdrawal(resting,i/1000,aspect,head)
      assert.ok(current.span>=last.span-1e-12&&current.span<=last.span*1.035)
      assert.ok(current.center.distanceTo(last.center)/current.span<.026)
      assert.equal(tourDepth(view(i/1000,true))>=1,true)
      last=current
    }
    assert.equal(last,resting)
    const frame=view(.53,true)
    const pose=descent(head,frame,tourDepth(frame),aspect)!
    const base={span:.002,center:new Vector3(),shift:0,yaw:0,pitch:0}
    const whole=withdrawal(base,frame.progress,aspect,head)
    frameCamera(camera,whole,aspect,.54)
    assert.ok(whole.center.distanceTo(pose.center.clone().applyMatrix4(world))<1e-9)
    assert.ok(Math.abs(whole.span*1e6-pose.span)<1e-6)
    assert.ok(camera.quaternion.angleTo(pose.orientation.premultiply(matrix))<1e-6)
  }
}
