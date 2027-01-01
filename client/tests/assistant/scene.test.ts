import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resolve,library } from '#events'
import { session,type Body } from '#player'
import { planFor, execute, context, type Intent } from '#assistant'
import { validate } from '../../src/assistant/validate.ts'

function open(name:string,i=0,body:Body='female'){
  const event=resolve(name,i)
  const plan = planFor({ event: name, selection: i }, body)
  assert.ok(plan)
  const player=session(event,plan)
  player.seek(13.41)
  return player
}

function binding(p: ReturnType<typeof open>, key: string, replay: boolean): Intent {
  const selection = context(p).structures[key]
  assert.ok(selection, key)
  const [view, signal] = selection.split(', signal ')
  return replay ? { op: 'replay', target: view === 'cyp' ? 'transformation' : 'binding', signal, rate: .5 } :
    { op: 'inspect', target: view, signal }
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
      execute(p, binding(p, key, false), 0)
      const source=execute(p, { op: 'reference' }, 0)
      assert.ok(source.includes('PDB '+key),id+' · '+source)
      assert.match(source,/Å by (?:electron microscopy|X-ray diffraction)/)
      if(key==='8FD7')assert.match(source,/rabbit.*human/)
      if(key==='4PH9')assert.match(source,/mouse/)
      if(key==='5MZP')assert.match(source,/human.*Escherichia coli/)
      execute(p, { op: 'restore' }, 0)
      assert.deepEqual(p.snapshot(),saved)
      assert.match(execute(p, binding(p, key, true), 0),/^Replaying/)
      assert.equal(p.current().rate,.5)
      execute(p, { op: 'restore' }, 0)
      assert.deepEqual(p.snapshot(),saved)
    }
  }
  assert.equal(seen.size,47)
})

test('the player locates material only in tracked compartments, with the original units',()=>{
  for(const [id,target,pattern]of [
    ['fluconazole','brain',/Cerebrospinal fluid [\d.]+ mg\/L.*separate from brain tissue/],
    ['digoxin','heart',/Heart [\d.]+ µg/],
    ['paracetamol','liver',/no separate reading/],
    ['famotidine',undefined,/Previous hour.*gastric pH.*cannot locate/],
    ['nicotine-gum',undefined,/Brain tissue .*Peripheral venous plasma .*own peak/],
    ['thc-oral',undefined,/THC .+ng\/mL/],
    ['furosemide','kidney',/left kidney .*µg\/L.*right kidney/],
    ['losartan',undefined,/portal .*µmol\/L.*E3174/],
    ['rice',undefined,/carbohydrate.*protein.*plasma/],
    ['naproxen',undefined,/pain score/],
    ['fexofenadine',undefined,/Whole blood concentration .*ng\/mL/],
    ['azithromycin','leukocyte',/White-cell cytosol [\d.]+ mg\/L/],
    ['ethanol','liver',/Liver ethanol .*mmol\/L.*Liver acetaldehyde .*µmol\/L/],
  ] as const){
    const p=open(id),saved=p.snapshot()
    const answer=execute(p, { op: 'location', target }, 0)
    assert.match(answer,pattern,id+' / '+answer)
    assert.deepEqual(p.snapshot(),saved)
  }
  const p=open('furosemide')
  p.seek(0)
  assert.match(execute(p, { op: 'location' }, 0),/starts .* at 30 s/)
})

for(const body of ['female','male'] as const)test(body+' inspect and replay commands restore every run after reopening',()=>{
  for(const {id,tracks} of library.values())for(let i=0;i<tracks.length;i++){
    const p=open(id,i,body)
    const scene=context(p)
    assert.equal(p.current().body,body)
    assert.equal(scene.time,p.current().source)
    assert.ok(scene.view&&Object.keys(scene.labels).length<=64&&scene.chapters.length<=64&&Object.keys(scene.signals).length<=64,id)
    if(scene.labels){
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
    assert.equal(scene.operations.includes('passage'), Object.keys(scene.passages).length > 0)
    for (const [target, origins] of Object.entries(scene.passages)) {
      for (const from of [undefined, ...origins]) {
        const intent: Intent = { op:'passage', target, from }
        assert.ok(validate(intent, body, scene))
        assert.ok(execute(p, intent, 0)?.trim())
      }
    }
    assert.deepEqual(p.snapshot(), old)
    for(const key of Object.keys(scene.labels)){
      assert.match(key,/^[a-z0-9-]+$/i)
      execute(p, { op: 'inspect', target: key }, 0)
      assert.equal(p.current().view,key,id+' / '+key)
      assert.equal(context(p).view,key,id)
      assert.match(execute(p, { op: 'restore' }, 0),/Returned/)
      assert.deepEqual(p.snapshot(),old)
    }
    for(const key of scene.chapters){
      const replyText=execute(p, { op: 'replay', target: key, rate: .5 }, 0)
      assert.ok(p.current().clip,id+' / '+key+' / '+replyText)
      assert.equal(p.current().clip?.chapter,key,id+' / '+key)
      assert.equal(p.current().rate,.5,id+' / '+key)
      const saved=structuredClone(p.snapshot())
      const resumed=session(p.event,saved.plan,saved)
      assert.equal(resumed.current().clip?.chapter,key)
      assert.match(execute(resumed, { op: 'restore' }, 0),/Returned/)
      assert.deepEqual(resumed.snapshot(),old)
      execute(p, { op: 'restore' }, 0)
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
    assert.equal(execute(a, { op: 'location' }, 0),execute(b, { op: 'location' }, 0))
  }
  assert.equal(context(a).labels.brain,'Brain')
  assert.equal(context(a).labels.swallow,'Oesophagus')
  execute(a, { op: 'replay', target: 'stomach' }, 0)
  assert.equal(a.current().view,'stomach')
  execute(a, { op: 'restore' }, 0)
  assert.equal(a.current().film,30)
})

test('both caffeine journeys can explain the route to the brain and replay it in the requested edit',()=>{
  for(const body of ['female','male'] as const)for(const drink of ['coffee','energy-drink-caffeine']){
    const plan = planFor({ event: drink, focus: 'brain' }, body)
    assert.ok(plan)
    const p=session(resolve(plan.event),plan)
    p.seek(19.31)
    p.orbit(.2,.3,1.6)
    const saved=p.snapshot()
    const answer=execute(p, { op: 'passage', target: 'brain' }, 0)
    assert.match(answer,/intestinal capillaries.*portal vein.*right heart.*lungs.*left heart.*carotid.*blood–brain barrier/)
    assert.equal(validate({op:'passage',target:'brain',event:'aspirin'},body,context(p)),false)
    assert.throws(()=>execute(p, { op: 'replay', target: 'arm-to-brain' }, 0),/outside this edit/)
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
      assert.match(execute(p, { op: 'replay', target: chapter, rate: .5 }, 0),/0.5×/,text)
      const {film,clip}=p.current()
      assert.equal(clip?.chapter,chapter)
      if(chapter==='gut-to-brain')assert.equal(film,gut.start)
      if(chapter==='heart-to-brain')assert.ok(film>blood.start&&film<blood.end)
      assert.ok(clip!.end>cell.start&&clip!.end<cell.end)
      execute(p, { op: 'restore' }, 120)
      assert.deepEqual(p.snapshot(),saved)
    }
  }
  const plan = planFor({ event: 'coffee', minutes: 60 }, 'male')
  assert.ok(plan)
  const short=session(resolve(plan.event),plan)
  assert.throws(()=>execute(short, { op: 'replay', target: 'kidney' }, 0),/outside this edit/)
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
    assert.match(execute(p, { op: 'replay', target: expected, rate: .5 }, 0),/Replaying .* at 0.5×/,id+' / '+question)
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
    assert.match(execute(resumed, { op: 'restore' }, 200),/Returned/)
    assert.deepEqual(resumed.snapshot(),before)
  }
  for(const [id,target] of [['paracetamol','arm-to-brain'],['naproxen','blood-sample']]){
    const p=open(id),before=p.snapshot()
    assert.throws(()=>execute(p,{op:'replay',target},0),/outside this edit/)
    assert.deepEqual(p.snapshot(),before)
  }
})

test('a route explanation leaves the clock and camera alone and requires the right subject',()=>{
  const p=open('nicotine-patch'),start=p.snapshot()
  assert.match(execute(p, { op: 'passage', target: 'brain' }, 0),/right heart.*lungs.*left carotid/)
  assert.equal(validate({op:'passage',target:'kidney'},'female',context(p)), false)
  assert.equal(validate({op:'passage',target:'brain',event:'coffee'},'female',context(p)),false)
  assert.throws(()=>execute(p, { op: 'passage', target: 'kidney' }, 0),RangeError)
  assert.deepEqual(p.snapshot(),start)
})

test('the assistant only advertises readings the current view can return', () => {
  const read = new Set([
    'position','markers','redCells','colors','distance','reference','evidence','location',
    'current','phase','explain','products','method','allocation','balance','clearance','source',
  ])
  for (const [id, entry] of library) for (const i of entry.tracks.keys()) for (const body of ['female','male'] as const) {
    const player = open(id, i, body)
    for (const progress of [0, .42, .87]) {
      player.seek(progress * player.cut.seconds)
      const before = player.snapshot()
      const scene = context(player)
      for (const op of scene.operations.filter(op => read.has(op))) {
        const label = [id, body, i, progress, op].join('/')
        assert.ok(validate({op}, body, scene), label)
        assert.ok(execute(player, { op }, 0)?.trim(), label)
      }
      assert.deepEqual(player.snapshot(), before)
    }
    player.chart(true)
    const chart = context(player)
    assert.ok(!chart.operations.includes('redCells'))
    assert.ok(execute(player,{op:'position'},0))
  }
})
