import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { slide } from '../../src/viewer/micro/slide.ts'
import { leukocyte } from '../../src/viewer/micro/leukocyte.ts'
import { vesselSurface } from '../../src/viewer/micro/endothelium.ts'
import { axialScale,erythrocyte,redHeight,redRadius } from '../../src/viewer/flow/erythrocyte.ts'
import { cellSites,plasmaSites,proteinPosition } from '../../src/viewer/molecular/crowding.ts'
import { capacity,plasmaGap,suspension,wallRadius } from '../../src/viewer/micro/suspension.ts'

test('the full red cell profile fits inside the available capillary clearance at every tilt',()=>{
  for(let w=0;w<=128;w++){
    const width=.6+.4*w/128
    const length=axialScale(width)
    for(let k=0;k<=512;k++){
      const t=k/512
      assert.ok(Math.hypot(width*redRadius*t,length*redHeight(t))<=width*redRadius+1e-12)
    }
  }
})

test('the two halves of the vessel share a surface around every plasma lane',()=>{
  const step=Math.PI*2
  for(let x=-98;x<=98;x+=.71)for(let i=0;i<180;i++){
    const angle=i*step/180
    const radius=vesselSurface(x,angle)
    assert.ok(Math.abs(radius-vesselSurface(x,angle-step))<1e-9)
    assert.ok(radius>wallRadius-1.22)
  }
})

test('the disc profile and its surface normals meet smoothly across the rim and seam',()=>{
  for(const detail of [10,15,26,38]){
    const disc=erythrocyte(detail)
    const {normal,position}=disc.attributes
    const p=new Vector3(),n=new Vector3()
    for(let i=0;i<position.count;i++){
      p.fromBufferAttribute(position,i)
      n.fromBufferAttribute(normal,i)
      assert.ok(Math.abs(n.length()-1)<1e-6)
      const radius=Math.hypot(p.x,p.z)/redRadius
      assert.ok(Math.abs(redHeight(radius)-Math.abs(p.y))<.0015)
      if(radius<.5)assert.ok(n.y*p.y>.2)
      if(radius>.99)assert.ok(n.dot(p)>3)
      if(i<detail+1)assert.ok(n.distanceTo(p.fromBufferAttribute(normal,position.count-detail-1+i))<1e-5)
    }
    disc.dispose()
  }
})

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
    assert.ok(Math.hypot(p.y,p.z)+1<vesselSurface(p.x,Math.atan2(p.y,-p.z)))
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
