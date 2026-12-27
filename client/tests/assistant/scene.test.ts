import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resolve,library,find } from '#events'
import { session } from '#player'
import { interpret,reply } from '#assistant'
import { directedView } from '../../src/assistant/reply.ts'
import { context } from '../../src/assistant/boundless.ts'

function open(name:string,i=0){
  const event=resolve(name,i)
  const {plan}=interpret(name,'female',i)
  assert.ok(plan)
  const player=session(event,plan)
  player.seek(13.41)
  return player
}

test('the offline assistant locates material only in tracked compartments, with the original units',()=>{
  for(const [id,question,pattern]of [
    ['fluconazole','How much fluconazole is in the brain now?',/Cerebrospinal fluid [\d.]+ mg\/L.*separate from brain tissue/],
    ['digoxin','How much of the drug is in my heart?',/Heart [\d.]+ µg/],
    ['paracetamol','How much paracetamol is in my liver?',/no separate reading/],
    ['famotidine','Where is it?',/Previous hour.*gastric pH.*cannot locate/],
    ['nicotine-gum','Where is the nicotine now?',/Brain tissue .*Peripheral venous plasma .*own peak/],
    ['thc-oral','Where’s the THC right now?',/THC .+ng\/mL/],
    ['furosemide','How much is in the kidney?',/left kidney .*µg\/L.*right kidney/],
    ['losartan','Where is the medicine now?',/portal .*µmol\/L.*E3174/],
    ['rice','Where is the food?',/carbohydrate.*protein.*plasma/],
    ['naproxen','Where is the drug?',/pain score/],
    ['fexofenadine','where is it now',/Whole blood concentration .*ng\/mL/],
    ['azithromycin','how much is in the white blood cells',/White-cell cytosol [\d.]+ mg\/L/],
    ['ethanol','how much alcohol is in the liver?',/Liver ethanol .*mmol\/L.*Liver acetaldehyde .*µmol\/L/],
  ] as const){
    const p=open(id),saved=p.snapshot()
    const answer=reply(p,question,0)
    assert.match(answer,pattern,id+' / '+answer)
    assert.deepEqual(p.snapshot(),saved)
  }
  const p=open('furosemide')
  p.seek(0)
  assert.match(reply(p,'where is furosemide',0),/starts .* at 30 s/)
})

test('every allowed remote inspect and replay command maps to a local action and an exact return',()=>{
  for(const {id,tracks} of library.values())for(let i=0;i<tracks.length;i++){
    if(i&&find(id).kind==='directed')continue
    const p=open(id,i)
    const scene=context(p)
    assert.equal(scene.time,p.current().source)
    assert.ok(scene.view&&scene.places.length<=48&&scene.chapters.length<=32&&scene.signals.length<=64,id)
    const old=p.snapshot()
    for(const key of scene.places){
      assert.match(key,/^[a-z0-9-]+$/i)
      reply(p,'inspect '+key,0)
      assert.equal(p.current().view,key,id+' / '+key)
      assert.equal(context(p).view,key,id)
      assert.match(reply(p,'Go back',0),/Returned/)
      assert.deepEqual(p.snapshot(),old)
    }
    for(const key of scene.chapters){
      const replyText=reply(p,'replay '+key+' at half speed',0)
      assert.ok(p.current().clip,id+' / '+key+' / '+replyText)
      assert.equal(p.current().clip?.chapter,key,id+' / '+key)
      reply(p,'return',0)
      assert.deepEqual(p.snapshot(),old)
    }
  }
})

test('both caffeine inputs share the model and clocks, with the drink appearance kept outside the body',()=>{
  const a=open('coffee'),b=open('energy-drink-caffeine')
  for(const t of [.85,4.55,6,12,14,18,23,28,30]){
    a.seek(t)
    b.seek(t)
    assert.equal(a.current().minutes,b.current().minutes)
    assert.deepEqual(a.current().values,b.current().values)
    assert.deepEqual(a.event.journey!.sample(a.current()).levels,b.event.journey!.sample(b.current()).levels)
    assert.notDeepEqual(a.event.journey!.sample(a.current()).liquid,b.event.journey!.sample(b.current()).liquid)
    assert.equal(reply(a,'Where is the caffeine now?',0),reply(b,'Where is it now?',0))
  }
  assert.equal(directedView(a,'Show me the brain'),'brain')
  assert.equal(directedView(a,'Show the oesophagus'),'swallow')
  reply(a,'Replay the stomach',0)
  assert.equal(a.current().view,'stomach')
  reply(a,'return to that moment',0)
  assert.equal(a.current().film,30)
})
