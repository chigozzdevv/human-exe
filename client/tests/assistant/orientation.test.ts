import assert from 'node:assert/strict'
import test from 'node:test'
import { interpret,reply } from '#assistant'
import { library,resolve } from '#events'
import { session,type Body } from '#player'

function open(id:string,body:Body='female',seq=0){
  return session(resolve(id,seq),interpret(id,body,seq).plan!)
}

test('asking where the camera is reads the current host and leaves every run intact',()=>{
  let count=0,views=0
  for(const [id,entry] of library)for(const seq of entry.tracks.keys())for(const body of ['female','male'] as const){
    const p=open(id,body,seq)
    const windows=Object.entries(p.event.depiction?.clips??{}).filter(([key])=>/^molecule\d*$/.test(key))
    const points=[0,.072,.259,.49,.721,.964,1,...windows.map(([,range])=>.5*(range[0]+range[1]))]
    for(const u of points){
      p.seek(u*p.cut.seconds)
      const frame=p.current(),state=p.event.depiction?.sample(frame)
      const before=p.snapshot()
      const answer=reply(p,'Where am I?',0)
      assert.equal(answer,reply(p,'What am I looking at?',0))
      assert.doesNotMatch(answer,/undefined|NaN|Infinity|Ask for the current value|[0-9]e-\d+ (s|min|h)\b/,id)
      assert.ok(answer.length>6,id)
      const m=state?.molecular
      if(m&&m.weight>.5){
        assert.ok(answer.includes(m.script.section),id+' '+answer)
        views++
      }
      if(p.event.journey)assert.ok(answer.includes(p.event.journey.cue(frame)),id)
      assert.deepEqual(p.snapshot(),before,id)
    }
    count++
  }
  assert.equal(count,292)
  assert.ok(views>=500)
})

test('the same colour can denote a tracer in blood or an atom at higher magnification',()=>{
  const p=open('coffee')
  p.inspect('blood')
  assert.match(reply(p,"What's that gold-like stuff?",0),/Gold tracks caffeine/)
  p.inspect('receptor')
  assert.match(reply(p,'What do the colours mean?',0),/oxygen/i)
  assert.doesNotMatch(reply(p,'What are those gold particles?',0),/Gold tracks caffeine/)
  p.restore()
  const meal=open('rice')
  meal.inspect('portal')
  assert.match(reply(meal,'What do the markers represent?',0),/carbohydrate and protein/)
  const drink=open('ethanol','male')
  drink.inspect('barrier')
  assert.match(reply(drink,'What are the red discs?',0),/red blood cells/)
  assert.match(reply(drink,'What do the colours mean?',0),/acetaldehyde/i)
})

test('a request for molecular detail follows the current organ and preserves the exact bookmark',()=>{
  for(const body of ['female','male'] as const){
    const p=open('paracetamol',body)
    const d=p.event.depiction!
    const [a,b]=d.clips!.protein6
    p.seek(.5*(a+b)*p.cut.seconds)
    const before=p.snapshot()
    for(const question of ['Show me what happens at the molecular level','Show me the enzyme','Show me the closest atoms']){
      reply(p,question,0)
      const step=d.sample(p.current()).molecular!
      assert.equal(step.host,'tubule')
      assert.equal(step.id,'conjugate-efflux')
      reply(p,'Go back',0)
      assert.deepEqual(p.snapshot(),before)
    }
    reply(p,'Replay the molecular level at half speed',0)
    assert.equal(p.current().clip?.chapter,'molecule2')
    reply(p,'Go back',0)
    p.seek(0)
    p.inspect('kidney')
    reply(p,'Show me the molecular level',0)
    assert.equal(d.sample(p.current()).molecular?.host,'tubule')
    const drink=open('coffee',body)
    drink.inspect('hepatocyte')
    reply(drink,'Show me the molecular level',0)
    assert.equal(drink.current().view,'cyp')
    reply(drink,'Replay the molecular level',0)
    assert.equal(drink.current().clip?.chapter,'transformation')
  }
})

test('a standalone sample keeps its own identity and returns to the same location',()=>{
  const p=open('paracetamol')
  p.seek(8)
  const before=reply(p,'Where are we now?',0)
  reply(p,'Show me a single molecule',0)
  const title=reply(p,'Where am I?',0)
  assert.match(title,/representative structure/)
  assert.equal(reply(p,'Where are we now?',0),title)
  assert.equal(reply(p,'What scale is this?',0),title)
  reply(p,'Go back',0)
  assert.equal(reply(p,'Where am I?',0),before)
})
