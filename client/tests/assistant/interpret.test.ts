import { test } from 'node:test'
import assert from 'node:assert/strict'
import { interpret, reply } from '#assistant'
import { directed } from '#events'
import { session } from '#player'

const coffee = directed('coffee')

test('a request to slow down through the chest gives circulation extra time',()=>{
  const baseline=interpret('Coffee','male').plan!
  const duration=(p:typeof baseline)=>{
    const section=session(coffee,p).cut.intervals.find(s=>s.id==='blood')!
    return section.end-section.start
  }
  for(const place of ['heart','lungs','heart and lungs','pulmonary circulation']){
    const {plan}=interpret('Coffee in 30 seconds, slow down at the '+place,'male')
    assert.equal(plan?.focus,'blood')
    assert.ok(duration(plan!)>duration(baseline))
  }
})

test('the full request keeps the chosen reference and edit for either body phrasing', () => {
  for (const body of ['female','male']) {
    const request = 'Show me what happens inside my body after drinking coffee. Compress eight hours into 30 seconds and slow down at the brain.'
    const { plan } = interpret(request,body)
    assert.deepEqual(plan,interpret(request.replace('my body','the human body'),body).plan)
    assert.deepEqual(plan,{ body,event:'coffee',route:'oral',halfLife:5,horizon:480,seconds:30,focus:'brain' })
  }
})

test('plain English examples, aliases and duration bounds', () => {
  for (const request of [
    'Show me what happens after a cup of coffee. Fit eight hours into 30 seconds and slow down at the brain.',
    'Follow coffee for eight hours in thirty seconds. Slow down at the brain.',
    'Show me what happens inside the human body after drinking coffee. Compress the next eight hours into 30 seconds, but slow down when we reach the brain.',
    'espresso 480 min in 30s focus on brain',
    'What happens if I drink a cup of coffee? Focus on the brain.',
  ]) {
    const { plan } = interpret(request, 'female')
    assert.ok(plan)
    assert.equal(plan.horizon, 480)
    assert.equal(plan.seconds, 30)
    assert.equal(plan.focus, 'brain')
  }
  assert.equal(interpret('coffee for twenty-four hours in 120 seconds', 'male').plan!.horizon, 1440)
  assert.equal(interpret('100 mg caffeine 60 min in 10 s', 'male').plan!.seconds, 10)
  const dose=coffee.parameters.dose
  assert.equal(interpret('Follow '+dose+'mg of caffeine through my body','female').plan?.event,coffee.id)
  assert.equal(interpret('Follow '+(dose+1)+' mg of caffeine through my body','male').plan,undefined)
})

test('unsupported inputs never produce a runnable plan', () => {
  for (const raw of ['', 'paracetamol and aspirin', 'coffee + exercise', 'coffee and aspirin', 'coffee with subtitles',
    'coffee -8h', 'coffee −8h', 'coffee 25h', 'coffee 8.5h', 'coffee 59 min', 'coffee 9s', 'coffee 121s',
    '200 mg caffeine', '2 cups of coffee', 'coffee IV', 'coffee then tea', 'coffee focus on liver and brain',
    'coffee 2h focus on liver', 'coffee. Predict alertness', 'coffee or espresso', 'decaf coffee']) {
    assert.ok(interpret(raw, 'male').error, raw)
  }
  assert.throws(() => session(coffee, { ...interpret('coffee', 'male').plan!, route: 'IV' }))
})

test('local answers use the selected model and distinguish an explanation from a measurement', () => {
  const player = session(coffee, interpret('coffee', 'female').plan!)
  player.seek(30)
  const ask = (request: string) => reply(player, request, 0)
  const endpoint = player.current().run.at(480).systemic!
  assert.ok(ask('Where is the caffeine now?').startsWith(endpoint.toFixed(2) + ' mg systemic'))
  assert.match(ask('What changed in the last 30 minutes?'), /-2.24 mg/)
  assert.match(ask('Why is the brain highlighted?'), /no brain concentration/)
  assert.match(ask('How much is inside that neuron?'), /no caffeine reading/)
  ask('Go to two hours')
  assert.equal(player.current().minutes, 120)
  ask('Show me the cell surface')
  assert.equal(player.current().view, 'surface')
  ask('What if it cleared more slowly?')
  assert.equal(player.current().comparison!.halfLife, 8)
  ask('Replay brain 0.5×')
  assert.equal(player.current().rate, 0.5)
  player.restore()
  assert.equal(player.current().minutes, 480)
  player.seek(0)
  assert.match(ask('What changed in the last 30 minutes?'), /before intake/)
  player.jump(.01)
  assert.match(ask('What changed in the last 30 minutes?'),/0\.6 s since intake/)
  player.jump(12)
  const position=player.snapshot()
  const part=ask('What changed in the last 30 minutes?')
  assert.match(part,/12 min since intake/)
  assert.ok(part.includes('changed from 0.00 to '+player.current().values.systemic!.toFixed(2)))
  assert.deepEqual(player.snapshot(),position)
})

test('clinical terms and scene references resolve to the current teaching example', () => {
  const result = interpret('Show me what happens after I take paracetamol.', 'female')
  assert.equal(result.plan?.event, 'paracetamol')
  const plan = interpret('Coffee', 'female').plan!
  const player = session(coffee, plan)
  player.inspect('brain')
  assert.match(reply(player, 'Why is this organ highlighted?', 0), /brain/i)
  const time = player.current().source
  assert.match(reply(player, "Show me what's happening at the cellular level.", 0), /H01/)
  assert.equal(player.current().view, 'cell')
  assert.equal(player.current().source, time)
})

test('actions respect the route of the selected reference run',()=>{
  assert.equal(interpret('Inhale salbutamol in 30 seconds','male').plan?.event,'salbutamol')
  assert.equal(interpret('What happens after I use my albuterol inhaler?','female').plan?.event,'salbutamol')
  assert.equal(interpret('Show me what happens after inhaling albuterol','female').plan?.event,'salbutamol')
  assert.equal(interpret('Apply a nicotine patch','female').plan?.event,'nicotine-patch')
  for(const term of ['inhale metformin','apply nicotine gum','inject salbutamol','drink paracetamol'])
    assert.ok(interpret(term,'male').error,term)
})

test('first person requests reuse the selected preparation, body and timeline',()=>{
  for(const body of ['female','male'])for(const [request,event]of [
    ['I just took paracetamol','paracetamol'],
    ['What happens in my body when I take paracetamol?','paracetamol'],
    ['I swallowed a losartan','losartan'],
    ['Can you show me the effects of exercise?','exercise'],
    ['What happens if I take a deep breath?','breath'],
    ['I just ate some rice','rice'],
    ['I drank alcohol','ethanol'],
    ['I have just inhaled salbutamol','salbutamol'],
    ['I applied a nicotine patch','nicotine-patch'],
    ['What would happen to my body if I drank a cup of coffee?','coffee'],
    ["I’m drinking coffee",'coffee'],
  ]){
    const original=interpret(event,body)
    assert.ok(original.plan)
    assert.deepEqual(interpret(request,body).plan,original.plan,request)
  }
  assert.equal(interpret('I just took paracetamol in 25 seconds','male',1).plan?.selection,1)
  for(const request of [
    'I drank paracetamol','I swallowed semaglutide','I injected aspirin','I took coffee and aspirin',
    'I just took twice the dose of paracetamol','Can you show me the effects of coffee or alcohol?',
    'I just swallowed 1000 mg of paracetamol','I took ibuprofen with alcohol',
  ])assert.ok(interpret(request,'male').error,request)
})
