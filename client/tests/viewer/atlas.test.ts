import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { archive } from '#data'
import { corpuscle } from '../../scripts/renal/corpuscle.ts'
import details from '../../../studio/assets/interiors/manifest.json' with { type: 'json' }
import interiors from '../../assets/interiors.json' with { type: 'json' }
import atlas from '../../assets/atlas.json' with { type: 'json' }
import { restore,retain,type AtlasFile } from '../../src/viewer/atlas/restore.ts'
import { packCortex } from '../../scripts/pial/pack.ts'
import { aligned } from '../../scripts/alignment/pack.ts'
import { installMuscles, prepare } from '../../src/viewer/atlas/assets.ts'
import { splitSurfaces } from '../../scripts/surfaces.ts'
import { layer } from '../../src/viewer/atlas/layers.ts'
import { muscleLayers, structures } from '../../src/viewer/atlas/catalog.ts'
import { baseline, motion } from '../../src/viewer/atlas/tissue.ts'
import { destination } from '../../src/viewer/atlas/request.ts'
import { goBack, inspect, level, overview, selectSystem, setView, view, visit } from '../../src/viewer/atlas/state.ts'
import source from '../../../studio/assets/atlas/manifest.json' with { type: 'json' }

const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')

function decode(payload:Buffer,record:AtlasFile,overview?:Uint8Array[]){
  assert.equal(payload.length,record.transfer)
  assert.equal(sha(payload),record.sha256)
  const input=Uint8Array.from(gunzipSync(payload))
  return Buffer.from(restore(input.buffer,record,overview))
}

test('reconstruction rejects truncated and overlapping geometry ranges',()=>{
  const buffer=new ArrayBuffer(128)
  for(const columns of [[[0,8,3,4],[64,12,1,4]],[[96,15,1,4]],[[1,3,1,2]],[[0,1,1,8]],[[0,2,0,2]]])
    assert.throws(()=>restore(buffer,{bytes:128,columns}),/column/)
  assert.throws(()=>restore(buffer,{bytes:160}),/Incomplete/)
  assert.throws(()=>retain(buffer,[[0,4,126]]),/overview range/)
  const shared=[[0,16,64],[8,16,80]],parts=retain(buffer,shared)
  assert.throws(()=>restore(buffer,{bytes:128,shared},parts),/shared geometry/)
  assert.throws(()=>restore(buffer,{bytes:128,shared:[[4,16,64]],columns:[[0,8,1,4]]},[parts[0]]),/Overlapping/)
})

test('published interior packs match the source inventory and prepared geometry',()=>{
  assert.deepEqual(Object.keys(interiors).sort(),Object.keys(details).sort())
  for(const [id,record]of Object.entries(interiors)){
    const ext=id==='tract'?'vtk':id==='kidney'||id==='cortex'?'vol':'glb'
    const source=readFileSync('../studio/assets/interiors/'+id+'.'+ext)
    assert.equal(sha(source),details[id as keyof typeof details])
    const packed=readFileSync('dist/models/'+id+'.'+record.sha256+'.bin')
    const restored=decode(packed,record)
    assert.ok(restored.equals(gunzipSync(readFileSync('assets/'+id+'.bin.gz'))),id)
  }
})

test('the streamed atlas and its muscle layers preserve all six registered references', async () => {
  assert.equal(Object.keys(source).length, 6)
  const expected = Object.keys(source).flatMap(id => /^(overview|anatomy)-/.test(id) ? [id, 'layers-' + id] : [id])
  assert.deepEqual(Object.keys(atlas).sort(), expected.sort())
  const glomerulus=readFileSync('../studio/assets/interiors/glomerulus.glb')
  assert.equal(sha(glomerulus),details.glomerulus)
  const renal=await corpuscle(glomerulus)
  const triangles = new Map<string, number>()
  for (const [id, hash] of Object.entries(source)) {
    const record:AtlasFile=atlas[id as keyof typeof atlas]
    const bytes=readFileSync('dist/models/'+id+'.'+record.sha256+'.bin')
    const overview=id.replace('anatomy-','overview-') as keyof typeof atlas
    const base=atlas[overview]
    const shared=record.shared&&retain(Uint8Array.from(decode(readFileSync('dist/models/'+overview+'.'+base.sha256+'.bin'),base)).buffer,record.shared)
    if(id.startsWith('anatomy-')){
      assert.ok(shared&&shared.length>0)
      assert.throws(()=>decode(bytes,record),/Missing overview/)
    }
    const raw = decode(bytes,record,shared)
    const input = readFileSync('../studio/assets/atlas/' + id + '.glb')
    assert.equal(sha(input), hash)
    const registered = id==='brain' ? await packCortex(input) : /^(overview|anatomy)-/.test(id) ? aligned(input,id,hash,{renal}) : input
    const split = /^(overview|anatomy)-/.test(id)
    const model = await prepare(Uint8Array.from(raw).buffer, id, undefined, { core:split })
    if (split) {
      const { core, muscles } = splitSurfaces(registered)
      assert.equal(sha(raw), sha(core))
      const extra: AtlasFile = atlas[('layers-' + id) as keyof typeof atlas]
      const packet = readFileSync('dist/models/layers-' + id + '.' + extra.sha256 + '.bin')
      const extension = decode(packet, extra, extra.shared && retain(Uint8Array.from(raw).buffer,extra.shared))
      assert.equal(sha(extension), sha(muscles))
      assert.ok(model.vessels && !model.muscles)
      assert.ok([...muscleLayers].every(key => !model.parts.has(key)))
      for (const key of ['diaphragm', 'pelvic_floor', 'abdominal_muscles']) assert.ok(model.parts.has(key))
      const complete = await prepare(Uint8Array.from(registered).buffer, id)
      const network = model.vessels
      assert.ok(model.box.equals(complete.box))
      assert.ok([...muscleLayers].every(key => !layer(key, complete, { ...view(), focus:null, system:'all', surface:'glass' })))
      await installMuscles(model, Uint8Array.from(extension).buffer)
      assert.equal(model.vessels, network)
      assert.ok(model.muscles)
      for (const [key, ref] of complete.parts) {
        const part = model.parts.get(key)!
        assert.ok(ref.matrix.equals(part.matrix), id + '/' + key)
        assert.ok(complete.bounds.get(key)!.equals(model.bounds.get(key)!), id + '/' + key)
        const bytes = (v: ArrayBufferView) => Buffer.from(v.buffer, v.byteOffset, v.byteLength)
        assert.ok(bytes(ref.geometry.index!.array).equals(bytes(part.geometry.index!.array)), key)
        for (const name of Object.keys(ref.geometry.attributes))
          assert.ok(bytes(ref.geometry.attributes[name].array).equals(bytes(part.geometry.attributes[name].array)), key + '/' + name)
      }
      complete.dispose()
    } else assert.equal(sha(raw), sha(registered))
    const keys = structures(id.endsWith('female') ? 'female' : 'male', model.scale)
    assert.deepEqual(new Set(model.parts.keys()), new Set(keys.map(k => k.key)))
    const n = id === 'brain' ? 12 : id === 'cortical' ? 2 : id.endsWith('female') ? 136 : 137
    assert.equal(model.parts.size, n)
    let total = 0
    for (const [key, m] of model.parts) {
      assert.ok(m.geometry.getAttribute('normal').count)
      assert.ok(!model.bounds.get(key)!.isEmpty())
      total += m.geometry.index!.count / 3
    }
    triangles.set(id, total)
    if (model.scale === 'body') {
      const endpoints = ({ from, to }: { from: string, to: string }) => [from, to]
      const anchors = model.parts.get('aorta')!.geometry.userData.anchors
      assert.deepEqual(anchors.map(endpoints), archive.vessels[id].map(endpoints), id)
      assert.ok(model.box.max.y > 1.5 && model.box.max.y < 1.9)
      const larynx=model.bounds.get('larynx')!
      const cartilage=model.bounds.get('costal_cartilage')!
      assert.ok(cartilage.max.y<larynx.min.y)
      assert.ok(larynx.intersectsBox(model.bounds.get('trachea')!))
      assert.ok(cartilage.intersectsBox(model.bounds.get('sternum')!))
      for(const side of ['l','r'])assert.ok(cartilage.intersectsBox(model.bounds.get('ribs_'+side)!))
      selectSystem('skeleton')
      assert.equal(layer('costal_cartilage',model,view()),'inner')
      assert.equal(layer('larynx',model,view()),null)
      selectSystem('vessels')
      assert.equal(layer('heart', model, view()), 'inner')
      assert.equal(layer('aorta', model, view()), 'inner')
      assert.equal(layer('skin', model, view()), 'shell')
      assert.equal(layer('liver', model, view()), null)
      inspect('heart')
      assert.equal(layer('aorta', model, view()), null)
      setView({ surface: 'slice' })
      assert.equal(layer('heart', model, view()), 'inner')
    }
    model.dispose()
  }
  for (const body of ['female', 'male']) assert.ok(triangles.get('anatomy-' + body)! > triangles.get('overview-' + body)!)
  assert.equal(triangles.get('brain'), 652562)
})

test('scale changes drop old selections and restore the body system', () => {
  selectSystem('organs')
  inspect('heart')
  assert.equal(view().surface, 'slice')
  setView({ depth: 28 })
  inspect(null)
  assert.equal(view().surface, 'glass')
  assert.equal(view().depth, 50)
  inspect('brain')
  assert.equal(view().scale, 'brain')
  inspect('thalamus')
  assert.equal(view().focus, 'thalamus')
  level('cortical')
  assert.equal(view().focus, null)
  assert.equal(view().scale, 'cortical')
  level('body')
  assert.equal(view().system, 'organs')
  assert.equal(view().scale, 'body')
})

test('the prompt takes exact anatomy requests and leaves timed events to the player', () => {
  assert.equal(destination('Follow coffee for eight hours in thirty seconds. Slow down at the brain.', 'female'), undefined)
  assert.equal(destination('Exercise in 60 seconds', 'male'), undefined)
  assert.equal(destination('What happens if I drink coffee?', 'male'), undefined)
  assert.equal(destination('Heart rate after running', 'female'), undefined)
  assert.equal(destination('uterus', 'male'), undefined)
  assert.deepEqual(destination('kidney_l', 'female'), { scale: 'body', key: 'kidney_l' })
  for (const body of ['female', 'male'] as const) {
    for (const part of structures(body, 'body')) assert.ok(destination(part.key, body), part.label)
    selectSystem('all')
    visit(destination('heart', body)!)
    assert.equal(view().focus, 'heart')
    assert.equal(view().surface, 'slice')
    goBack()
    assert.ok(overview(view()))
    visit(destination('brain', body)!)
    assert.equal(view().scale, 'brain')
    goBack()
    assert.ok(overview(view()))
    visit(destination('vessels', body)!)
    assert.equal(view().system, 'vessels')
    goBack()
    assert.ok(overview(view()))
    visit(destination('all', body)!)
    assert.ok(!overview(view()))
    goBack()
    assert.ok(overview(view()))
  }
})

test('heart and lungs follow the separate resting rates of the Pulse reference', () => {
  assert.deepEqual(baseline, { pulse: 72.05, breaths: 11.9 })
  assert.equal(motion(0).beat, 0)
  assert.ok(motion(24 / baseline.pulse).beat > .9999)
  assert.ok(motion(60 / baseline.pulse).beat < .0001)
  assert.ok(motion(30 / baseline.breaths).breath > .9999)
  assert.ok(motion(60 / baseline.breaths).breath < .0001)
})
