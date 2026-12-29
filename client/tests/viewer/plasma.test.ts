import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { slide } from '../../src/viewer/micro/slide.ts'
import { leukocyte } from '../../src/viewer/micro/leukocyte.ts'
import { redHeight,redRadius } from '../../src/viewer/flow/erythrocyte.ts'
import { cellSites,plasmaSites,proteinPosition } from '../../src/viewer/molecular/crowding.ts'
import { capacity,plasmaGap,suspension } from '../../src/viewer/micro/suspension.ts'

test('a white-cell sampling volume clears the nucleus, granules and rotating membrane',()=>{
  const s=slide(0),white=leukocyte(s)
  const radius=Math.cbrt(3*2/(4*Math.PI))
  try{
    assert.ok(white.clearance>radius)
    for(let i=0;i<=111;i++){
      const {cell,cytosol}=white
      cell.rotation.set(.22*i,.48*i,.12*i)
      cell.position.z=15.8
      const target=cytosol.clone().applyQuaternion(cell.quaternion).add(cell.position)
      assert.ok(target.distanceTo(cell.position)+radius<5.42)
      assert.ok(cell.worldToLocal(target).distanceTo(cytosol)<1e-9)
    }
  }finally{white.dispose();s.dispose()}
})

test('the plasma lens samples fluid between the moving cells without entering a cell',()=>{
  const stream=suspension(),p=new Vector3()
  let gap=Infinity
  for(let i=0;i<1480;i++){
    const t=i*.25+.221,x=15*Math.sin(.41*i)
    const cells=stream.update(t,false)
    plasmaGap(t,x,p)
    for(const cell of [...cells,...stream.platelets]){
      gap=Math.min(gap,Math.hypot(p.x-cell.x,p.y-cell.y,p.z-cell.z)-cell.radius)
    }
  }
  assert.ok(gap>1)
})

test('the sampling ray stays inside clear fluid and passes through a gap between the near cells',()=>{
  const stream=suspension(),p=new Vector3()
  const phase=.46
  const ray=new Vector3().setFromSphericalCoords(1,Math.PI/2+.113-.197*phase,.71*(phase-.5))
  let margin=Infinity,ahead=Infinity
  const delta=new Vector3()
  for(let i=0;i<1480;i++){
    const time=i*.25+.221
    const cells=stream.update(time,false)
    stream.sampleWindow(time,(phase-.5)*27,p)
    assert.ok(Math.hypot(p.y,p.z)+1<24.8-1.02-.43)
    for(const c of [...cells,...stream.platelets]){
      delta.set(c.x,c.y,c.z).sub(p)
      const depth=delta.dot(ray)
      delta.addScaledVector(ray,-Math.max(0,depth))
      margin=Math.min(margin,delta.length()-c.radius)
      if(depth<0)delta.addScaledVector(ray,Math.min(5,-depth))
      ahead=Math.min(ahead,delta.length()-c.radius)
    }
  }
  assert.ok(margin>1,'camera clearance '+margin)
  assert.ok(ahead>.2,'focus clearance '+ahead)
})

for(const white of [false,true])test('blood cells stay separate and clear the wall '+(white?'around a leukocyte':'in plasma'),()=>{
  const stream=suspension()
  const reference=structuredClone([...stream.update(4.29,white),...stream.platelets])
  let previous:number[]=[]
  let nearest=Infinity,outer=0,inactive=0,slow=Infinity,fast=0
  for(let i=0;i<=256;i++){
    const cells=stream.update(i/8,white)
    const particles=[...cells,...stream.platelets]
    assert.equal(cells.length,capacity)
    if(!i)inactive=particles.filter(c=>!c.radius).length
    assert.equal(particles.filter(c=>!c.radius).length,inactive)
    for(const [n,c] of particles.entries()){
      if(!c.radius)continue
      outer=Math.max(outer,Math.hypot(c.y,c.z)+c.radius)
      if(white)nearest=Math.min(nearest,Math.hypot(c.x,c.y,c.z-stream.leukocyte)-c.radius-6.61)
      assert.ok(Math.abs(c.x)<=83)
      if(i){
        const dx=(c.x-previous[n]+166)%166
        slow=Math.min(slow,dx)
        fast=Math.max(fast,dx)
      }
      for(let j=0;j<n;j++){
        const b=particles[j]
        if(!b.radius||Math.abs(c.x-b.x)>8)continue
        nearest=Math.min(nearest,Math.hypot(c.x-b.x,c.y-b.y,c.z-b.z)-b.radius-c.radius)
      }
    }
    const cell=cells[0]
    assert.equal(stream.clearance(cell.x,cell.y,cell.z,.87),0)
    if(white)assert.equal(stream.clearance(0,0,stream.leukocyte,.89),0)
    previous=particles.map(c=>c.x)
  }
  assert.ok(nearest>.25)
  assert.ok(outer<22.1)
  assert.ok(slow>2&&fast<5.5&&fast>slow*1.75)
  assert.deepEqual([...stream.update(4.29,white),...stream.platelets],reference)
})

test('protein positions stay in the biconcave interior or the clear plasma volume as the lens approaches',()=>{
  const p=new Vector3()
  const wobble=Math.sqrt(3)*.0014
  for(let i=0;i<plasmaSites;i++){
    proteinPosition(i,false,p)
    assert.ok(p.length()+wobble+.0045<1)
  }
  for(let i=0;i<cellSites;i++){
    proteinPosition(i,true,p)
    const radial=Math.hypot(p.x,p.z)/redRadius
    const margin=wobble+.0033
    assert.ok(radial+margin/redRadius<1)
    const near=redHeight(radial-margin/redRadius),far=redHeight(radial+margin/redRadius)
    assert.ok(Math.abs(p.y)+margin<Math.min(near,far))
  }
})
