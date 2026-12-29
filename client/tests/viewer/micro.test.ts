
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { Vector3, Raycaster, DoubleSide } from 'three'
import { resolve } from '#events'
import { planFor, execute } from '#assistant'
import { session } from '#player'
import { prepare } from '../../src/viewer/atlas/assets.ts'
import { liverUnit, liverSample, route } from '../../src/viewer/liver/lobule.ts'
import { pulse } from '../../src/viewer/micro/artery.ts'
import { circulationAt } from '../../src/simulation/vitals.ts'

const load=(id:string)=>Uint8Array.from(gunzipSync(readFileSync('assets/'+id+'.bin.gz'))).buffer

for(const body of ['female','male'] as const) {
  test(body+' dual liver supply and sinusoidal return remain continuous inside each liver surface',async()=>{
    let landmark:Vector3|undefined
    for(const scale of ['overview','anatomy']){
      const id=scale+'-'+body
      const a=await prepare(load(id),id)
      const mesh=a.parts.get('liver')!
      const unit=liverUnit(a.vessels!)
      mesh.material.side=DoubleSide
      const direction=new Vector3(.315,.541,-.436).normalize()
      for(const {a} of unit.links.filter((_,i)=>!(i%5))){
        const origin=a.clone().applyMatrix4(unit.world)
        const ray=new Raycaster(origin,direction)
        assert.equal(ray.intersectObject(mesh).length%2,1)
      }
      if(landmark)assert.ok(landmark.distanceTo(unit.origin)<.0005)
      landmark=unit.origin
      assert.equal(unit.through,unit.supply.reduce((s,e)=>s+e.flow,0))
      assert.equal(unit.through,unit.rows.reduce((s,e)=>s+e.flow,0))
      let share=0
      for(const [i,entry] of unit.supply.entries())for(const [j,lane] of unit.rows.entries()) {
        const route1=route(unit,i,j)
        share+=route1.share
        assert.deepEqual(entry.stations.at(-1)!.p,lane.stations[0].p)
        assert.deepEqual(unit.returnVein.stations[0].p,lane.stations.at(-1)!.p)
        const p=new Vector3(),q=new Vector3()
        for(const t of [route1.entry,route1.exit]){
          assert.ok(route1.travel(t-1e-7,p)>3.8)
          assert.ok(route1.travel(t+1e-7,q)>3.8)
          assert.ok(p.distanceTo(q)<.001)
        }
      }
      assert.ok(Math.abs(1-share)<1e-8)
      a.dispose()
    }
  })
}

test('replaying or inspecting the hepatic exchange keeps intake, metabolism and drainage on the same clock',()=>{
  const event=resolve('coffee')
  const player=session(event,planFor({ event: 'coffee' }, 'male'))
  const source=event.journey!
  player.jump(0)
  assert.equal(liverSample(source.sample(player.current())).formation,0)
  player.jump(120)
  const first=liverSample(source.sample(player.current()))
  assert.ok(first.formation>0&&first.outgoing[1]>0)
  assert.match(execute(player, { op: 'inspect', target: 'sinusoid' }, 0),/Portal and arterial blood/)
  assert.equal(player.current().view,'sinusoid')
  assert.deepEqual(liverSample(source.sample(player.current())),first)
  player.restore()
  assert.match(execute(player, { op: 'replay', target: 'sinusoid', rate: .5 }, 0),/replay/i)
  assert.equal(player.current().clip?.chapter,'sinusoid')
})

test('pressure motion preserves the arterial wall area and never exceeds the recorded endpoints',()=>{
  for(const [high,low] of [[121,80],[96,65],[161,78]]){
    let peak=0,floor=Infinity
    for(let i=0;i<=256;i++){
      const h=circulationAt(i/256)
      const {pressure,width,outer}=pulse(high,low,h.pressure[6])
      assert.ok(pressure>=low&&pressure<=high)
      assert.ok(Math.abs(outer**2-width**2-(46**2-32**2))<1e-8)
      peak=Math.max(peak,pressure)
      floor=Math.min(floor,pressure)
    }
    assert.ok(high-peak<.08&&floor-low<.08)
  }
  assert.throws(()=>pulse(60,70,90))
})

test('motor block changes transmission separately from the natural transmitter structure',async()=>{
  const {transmission}=await import('../../src/viewer/micro/junction.ts')
  const {default:channel}=await import('../../../data/parameters/channel.json',{with:{type:'json'}})
  assert.equal(channel.subunits.length,5)
  assert.equal(channel.subunits.flat(2).length,2046)
  assert.equal(channel.id,'9DMH')
  for(const ligand of channel.bound){
    assert.equal(ligand.length,10)
    assert.ok(ligand.every(p=>p[1]>40))
  }
  assert.throws(()=>transmission(1.01))
  for(const id of ['rocuronium','succinylcholine']){
    const ref=resolve(id)
    const p=session(ref,planFor({ event: id }, 'female'))
    p.jump(0)
    const sample=()=>ref.depiction!.sample(p.current()).medicine!
    assert.equal(transmission(sample().at.block),1)
    assert.equal(sample().mechanism,id==='rocuronium'?'competitive':'depolarizing')
    p.jump(250)
    const current=sample()
    assert.ok(transmission(current.at.block)<.9)
    assert.match(execute(p, { op: 'inspect', target: 'channel' }, 0),/natural transmitter/)
    assert.equal(p.current().view,'channel')
    assert.deepEqual(sample().at,current.at)
    assert.match(execute(p, { op: 'replay', target: 'junction', rate: .5 }, 0),/replay/i)
    assert.equal(p.current().clip?.chapter,'junction')
  }
})

test('21 liver sections retain depth, shared scale and a surface point on the reticulum',async()=>{
  const {liverSection}=await import('../../src/viewer/liver/reticulum.ts')
  const slice=await liverSection(load('hepatocyte'))
  let near=Infinity
  assert.ok(slice.axis.z>.86)
  for(const g of [slice.network,slice.mitochondria]){
    const planes=new Set<number>()
    const v=new Vector3()
    for(let i=0;i<g.attributes.position.count;i++){
      v.fromBufferAttribute(g.attributes.position,i)
      assert.ok(v.z<.026&&v.z> -1.026&&Math.hypot(v.x,v.y)<slice.radius)
      planes.add(Math.min(20,Math.max(0,Math.round(-v.z/.05))))
      if(g===slice.network)near=Math.min(near,v.distanceTo(slice.location))
    }
    assert.equal(planes.size,21)
  }
  assert.equal(near,0)
  slice.dispose()
})

test('the enzyme view is separate from the molecular comparison and preserves the original clock',()=>{
  const event=resolve('coffee')!
  const p=session(event,planFor({ event: 'coffee' }, 'female'))
  p.seek(p.cut.seek(126))
  const frame=p.current()
  for(const [name,view,hint] of [
    ['a liver cell','hepatocyte',/mitochondria/],['CYP1A2','cyp',/2HI4/],['paraxanthine','conversion',/products/],
  ] as const){
    assert.match(execute(p, { op: 'inspect', target: view }, 0),hint,name)
    const current=p.current()
    assert.equal(current.view,view)
    assert.deepEqual(current.values,frame.values)
    assert.equal(current.minutes,frame.minutes)
    p.restore()
    assert.equal(p.current().view,frame.view)
  }
  assert.match(execute(p, { op: 'replay', target: 'transformation', rate: .5 }, 0),/replay/i)
  assert.equal(p.current().clip?.chapter,'transformation')
  assert.equal(p.current().rate,.5)
})
