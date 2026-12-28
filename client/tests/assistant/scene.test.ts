import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resolve,library } from '#events'
import { session,type Body } from '#player'
import { interpret,reply } from '#assistant'
import { directedView } from '../../src/assistant/reply.ts'
import { context } from '../../src/assistant/boundless.ts'

function open(name:string,i=0,body:Body='female'){
  const event=resolve(name,i)
  const {plan}=interpret(name,body,i)
  assert.ok(plan)
  const player=session(event,plan)
  player.seek(13.41)
  return player
}

test('a named structure opens the correct subunit and preserves the original run and signal on return',()=>{
  const seen=new Set<string>()
  for(const [id,entry] of library)for(const i of entry.tracks.keys())for(const body of ['female','male'] as const){
    const p=open(id,i,body)
    const d=p.event.depiction
    const state=d?.sample(p.current())
    const site=state?.medicine?.binding??state?.binding
    const sites=p.event.journey?['2YDO','5MZP','2HI4']:[site?.id,...Array.from(d?.bindingSignals?.values()??[],v=>v.id)]
    const saved=p.snapshot()
    for(const key of new Set(sites)){
      if(!key)continue
      seen.add(key)
      reply(p,'Show me PDB '+key,0)
      const source=reply(p,'Is this human?',0)
      assert.ok(source.includes('PDB '+key),id+' · '+source)
      assert.match(source,/Å by (?:electron microscopy|X-ray diffraction)/)
      if(key==='8FD7')assert.match(source,/rabbit.*human/)
      if(key==='4PH9')assert.match(source,/mouse/)
      if(key==='5MZP')assert.match(source,/human.*Escherichia coli/)
      reply(p,'Go back',0)
      assert.deepEqual(p.snapshot(),saved)
      assert.match(reply(p,'Replay PDB '+key+' at half speed',0),/^Replaying/)
      assert.equal(p.current().rate,.5)
      reply(p,'Go back',0)
      assert.deepEqual(p.snapshot(),saved)
    }
  }
  assert.equal(seen.size,47)
})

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

for(const body of ['female','male'] as const)test(body+' inspect and replay commands restore every run after reopening',()=>{
  for(const {id,tracks} of library.values())for(let i=0;i<tracks.length;i++){
    const p=open(id,i,body)
    const scene=context(p)
    assert.equal(p.current().body,body)
    assert.equal(scene.time,p.current().source)
    assert.ok(scene.view&&scene.places.length<=64&&scene.chapters.length<=64&&scene.signals.length<=64,id)
    if(scene.labels){
      assert.deepEqual(Object.keys(scene.labels),scene.places)
      assert.ok(Object.values(scene.labels).every(label=>label&&[...label].length<=128),id)
    }
    if(id==='paracetamol'){
      assert.equal(scene.labels?.organelle,'Endoplasmic reticulum')
      assert.equal(scene.labels?.protein3,'Cytochrome P450 2E1')
      assert.equal(scene.labels?.protein4,'Glutathione conjugation')
      assert.equal(scene.labels?.protein5,'Mercapturic acid pathway')
      assert.equal(scene.labels?.protein6,'MRP4 transporter')
      assert.ok(scene.chapters.includes('molecule2'))
    }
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
      assert.equal(p.current().rate,.5,id+' / '+key)
      const saved=structuredClone(p.snapshot())
      const resumed=session(p.event,saved.plan,saved)
      assert.equal(resumed.current().clip?.chapter,key)
      assert.match(reply(resumed,'Go back',0),/Returned/)
      assert.deepEqual(resumed.snapshot(),old)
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

test('both caffeine journeys can explain the route to the brain and replay it in the requested edit',()=>{
  for(const body of ['female','male'] as const)for(const drink of ['coffee','energy drink']){
    const {plan}=interpret(drink+' focus on brain',body)
    assert.ok(plan)
    const p=session(resolve(plan.event),plan)
    p.seek(19.31)
    p.orbit(.2,.3,1.6)
    const saved=p.snapshot()
    const answer=reply(p,'How does caffeine reach my brain?',0)
    assert.match(answer,/intestinal capillaries.*portal vein.*right heart.*lungs.*left heart.*carotid.*blood–brain barrier/)
    assert.match(reply(p,'How does nicotine reach my brain?',0),/does not match/)
    assert.match(reply(p,'Replay from the arm to the brain',0),/outside this edit/)
    assert.deepEqual(p.snapshot(),saved)
    const gut=p.cut.intervals.find(v=>v.id==='gut')!
    const blood=p.cut.intervals.find(v=>v.id==='blood')!
    const cell=p.cut.intervals.find(v=>v.id==='cell')!
    for(const [text,chapter] of [
      ['Replay how it reaches the brain','gut-to-brain'],
      ['Follow caffeine from the small intestine to the brain','gut-to-brain'],
      ['Show me how caffeine gets from my heart to my brain','heart-to-brain'],
      ['Show how it crosses the blood-brain barrier','barrier'],
    ]){
      assert.match(reply(p,text+' at half speed',0),/0.5×/,text)
      const {film,clip}=p.current()
      assert.equal(clip?.chapter,chapter)
      if(chapter==='gut-to-brain')assert.equal(film,gut.start)
      if(chapter==='heart-to-brain')assert.ok(film>blood.start&&film<blood.end)
      assert.ok(clip!.end>cell.start&&clip!.end<cell.end)
      reply(p,'Go back',120)
      assert.deepEqual(p.snapshot(),saved)
    }
  }
  const {plan}=interpret('coffee for 1 hour','male')
  assert.ok(plan)
  const short=session(resolve(plan.event),plan)
  assert.match(reply(short,'Replay how it reaches the kidneys',0),/outside this edit/)
  assert.equal(short.marked,false)
})

test('a vascular replay follows the selected run and preserves an exact return through save and reopen',()=>{
  const requests=[
    ['paracetamol','Replay the blood sample','blood-sample'],
    ['eggs','Follow the blood from the arm to the muscle','arm-to-muscle'],
    ['nicotine-patch','Replay how it reaches the brain','arm-to-brain'],
    ['nicotine-patch','Show me how nicotine reaches the brain','arm-to-brain'],
    ['nicotine-patch','Show me how it gets from my arm to my brain','arm-to-brain'],
    ['cigarette-nicotine','Replay the aorta to the brain','artery-to-brain'],
    ['ethanol','Replay how it reaches the brain','heart-to-brain'],
    ['spironolactone','Replay how it gets to the kidneys','arm-to-kidney'],
    ['montelukast','Show me the venous return','venous-return'],
    ['metoprolol','Replay arm to heart','arm-to-heart'],
  ]
  for(const [id,question,expected] of requests){
    const p=open(id)
    p.reference('male')
    p.orbit(.22,-.195,2.2)
    const before=p.snapshot()
    assert.match(reply(p,question+' at half speed',0),/Replaying .* at 0.5×/,id+' / '+question)
    const [a,b]=p.event.depiction!.clips![expected]
    const frame=p.current()
    assert.equal(frame.clip!.chapter,expected)
    assert.equal(frame.clip!.end,b*p.cut.seconds)
    assert.equal(frame.film,a*p.cut.seconds)
    assert.equal(frame.rate,.5)
    p.clock.tick(190)
    const saved=structuredClone(p.snapshot())
    const resumed=session(resolve(id),saved.plan,saved)
    assert.equal(resumed.current().clip!.chapter,expected)
    assert.equal(resumed.current().film,p.current().film)
    assert.match(reply(resumed,'Go back',200),/Returned/)
    assert.deepEqual(resumed.snapshot(),before)
  }
  for(const [id,question] of [['paracetamol','Replay arm to brain'],['naproxen','Replay the blood sample']]){
    const p=open(id),before=p.snapshot()
    assert.match(reply(p,question,0),/outside this recording/)
    assert.deepEqual(p.snapshot(),before)
  }
})

test('a route explanation leaves the clock and camera alone and requires the right subject',()=>{
  const p=open('nicotine-patch'),start=p.snapshot()
  assert.match(reply(p,'How does nicotine reach my brain?',0),/right heart.*lungs.*left carotid/)
  assert.match(reply(p,'How does ibuprofen reach my brain?',0),/does not match/)
  assert.match(reply(p,'How did it get to my kidney?',0),/outside this recording/)
  assert.deepEqual(p.snapshot(),start)
})
