import assert from 'node:assert/strict'
import { Matrix4,OrthographicCamera,Quaternion,Triangle,Vector3,type BufferGeometry } from 'three'
import { surface } from '../../scripts/alignment/surface.ts'
import { descent,withdrawal } from '../../src/viewer/flow/descent.ts'
import { bridgeCamera } from '../../src/viewer/micro/barrier.ts'
import { closeup } from '../../src/viewer/flow/windows.ts'
import { frameCamera,tourDepth } from '../../src/viewer/atlas/journey.ts'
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
