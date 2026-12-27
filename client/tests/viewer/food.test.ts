import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { Mesh,Vector3 } from 'three'
import { find,library,resolve } from '#events'
import { interpret,reply } from '#assistant'
import { session } from '#player'
import { surface,triangles } from '../../scripts/alignment/surface.ts'
import { prepare } from '../../src/viewer/atlas/assets.ts'
import { unpack } from '../../src/viewer/gut/format.ts'
import { gastric } from '../../src/viewer/gut/pour.ts'
import { reservoirVolume } from '../../src/viewer/gut/storage.ts'
import { decodeNode } from '../../src/viewer/lymph/fit.ts'
import { connections } from '../../src/viewer/gut/return.ts'
import { channels } from '../../src/viewer/lymph/index.ts'
import { composition } from '../../src/simulation/food/composition.ts'
import { nutrientAt } from '../../src/simulation/food/kernel.ts'
import { models } from '../../src/simulation/circulation.ts'

const bytes=(name:string)=>Uint8Array.from(gunzipSync(readFileSync('assets/'+name+'.bin.gz'))).buffer
const close=(a:number,b:number,tol=1e-7)=>assert.ok(Math.abs(a-b)<tol,a+' vs '+b)
const yam=find('yam')
assert.ok(yam.kind==='recorded'&&yam.portions?.length)
const example=composition(yam.portions[0])

test('every food preparation conserves nutrient equivalents through eight hours',()=>{
  let count=0
  for(const [id,entry] of library){
    const definition=find(id)
    if(definition.kind!=='recorded'||definition.model!=='meal')continue
    assert.equal(definition.portions?.length,entry.tracks.length)
    for(const [i,part] of definition.portions!.entries()) {
      const food=composition(part),event=resolve(id,i)
      assert.ok(event.depiction&&event.track)
      assert.equal(event.track.time.at(-1),480)
      for(const seconds of [0,.1,3,6,6.5,9,22,76.5,80,122,3600,4500,8000,28800]) {
        const s=nutrientAt(food,seconds)
        const {carb:c,protein:p,fat:f}=s
        close(s.waiting+s.throat+100*s.delivered,100)
        close(s.boluses.reduce((n,v)=>n+v.volume,0),s.throat)
        close(c.pending+c.stomach+c.gut+c.appeared+c.other,c.dose)
        close(p.pending+p.stomach+p.gut+p.appeared,p.dose)
        close(f.pending+f.stomach+f.intestinal+f.stored+f.packaged+f.plasma+f.used,f.dose)
        assert.ok(s.gastric>=0&&s.gastric<=100)
        if(seconds<=6)assert.equal(c.appeared+p.appeared+f.plasma+s.outflow,0)
      }
      count++
    }
  }
  assert.equal(count,22)
  assert.throws(()=>nutrientAt(example,28800.01))
  assert.throws(()=>composition({...example.portion,ingredients:[-1]}))
})

for(const body of ['female','male'] as const) {
  test(body+' ingestion changes gastric volume and the portal signal follows intestinal return',async()=>{
    const plan=interpret('Eat boiled yam in 30 seconds',body).plan!
    assert.equal(plan.event,'yam')
    const event=resolve(plan.event),player=session(event,plan)
    const at=(seconds:number)=>{
      player.seek(player.cut.seek(seconds/60))
      return event.depiction!.sample(player.current())
    }
    const early=at(7)
    const blood=models[body]
    const mesh=blood.find(e=>e.from==='gut')!,portal=blood.find(e=>e.from==='portal')!
    assert.ok(early.colorant!.levels[mesh.index]>0)
    assert.equal(early.colorant!.levels[portal.index],0)
    const later=at(2400+mesh.transit)
    const before=at(2400)
    close(before.colorant!.levels[mesh.index]*mesh.flow,later.colorant!.levels[portal.index]*portal.flow,.001)
    assert.deepEqual(at(7),early)
    assert.match(reply(player,'Show me the thoracic duct',0),/duct|fat/i)
    const id='anatomy-'+body
    const a=await prepare(bytes(id),id,unpack(bytes('tract')))
    try{
      const tract=a.digestive!
      for(const seconds of [6.1,6.45,7.04,7.31,16.25,76.89]){
        const s=nutrientAt(example,seconds)
        const fill=gastric(tract,{gastricMl:s.gastric,freshMl:s.gastric},s)
        close(reservoirVolume(tract.storage.moved,tract.storage.index,fill.level)+fill.volume,s.gastric,.002)
        assert.equal(fill.volume>0,seconds!==7.31)
      }
    }finally{a.dispose()}
  })

  test(body+' lacteal drains through the node into the left venous junction',async()=>{
    for(const tier of ['overview','anatomy']) {
      const id=tier+'-'+body
      const a=await prepare(bytes(id),id,unpack(bytes('tract')))
      const n=await decodeNode(bytes('lymph-'+body),a)
      const parts=channels(n)
      const ports=connections(n.tap)
      try{
        assert.equal(n.layers.size,7)
        assert.equal(n.vein.from,'lConfluence')
        assert.equal(n.vein.to,'svc')
        close(n.tap.lacteal.getPoint(0).applyMatrix4(n.tap.world).distanceTo(n.feeder.getPoint(0)),0)
        for(const p of n.plexus){
          close(n.feeder.getPoint(1).distanceTo(p.getPoint(0)),0)
          close(n.discharge.getPoint(0).distanceTo(p.getPoint(1)),0)
        }
        close(n.discharge.getPoint(1).distanceTo(n.duct.getPoint(0)),0)
        const end=new Vector3()
        n.vein.sample(0,end)
        close(n.duct.getPoint(1).distanceTo(end),0)
        const mesh=new Mesh(parts.duct)
        const duct=surface(triangles(mesh))
        for(const material of [mesh.material].flat())material.dispose()
        for(const k of ['spine_lumbar','spine_thoracic','spine_cervical','lung_l','lung_r','heart','esophagus','trachea','aorta','clavicle_l'])
          assert.equal(triangles(a.parts.get(k)!).some(duct.intersects),false,id+' '+k)
        const walls=triangles(a.vessels!.fluid)
        const mask=surface(triangles(new Mesh(parts.afferent,mesh.material)))
        const exit=surface(triangles(new Mesh(parts.efferent,mesh.material)))
        assert.ok(!walls.some(mask.intersects)&&!walls.some(exit.intersects))
        for(const g of [ports.into,ports.out]){
          const neck=triangles(new Mesh(g.applyMatrix4(n.tap.world),mesh.material))
          assert.ok(!neck.some(mask.intersects))
        }
        const joins=walls.filter(duct.intersects)
        assert.ok(joins.length>0)
        assert.ok(joins.every(t=>t.a.distanceTo(end.clone().multiplyScalar(1000))<8))
      }finally{
        for(const g of [...Object.values(parts),...Object.values(ports)])g.dispose()
        n.dispose()
        a.dispose()
      }
    }
  })
}
