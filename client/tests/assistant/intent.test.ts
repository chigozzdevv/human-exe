import { test } from 'node:test'
import assert from 'node:assert/strict'
import { context, execute, planFor, type Intent, type Issue, type Operation } from '#assistant'
import { direct } from '../../src/assistant/boundless.ts'
import { validate } from '../../src/assistant/validate.ts'
import { marks, replaceMark, revisedMarks, suggestions } from '../../src/assistant/corrections.ts'
import { directed, library, resolve } from '#events'
import { session } from '#player'

const coffee = directed('coffee')
const start = { op: 'start', event: 'coffee', minutes: 480, seconds: 30, focus: 'brain' } as const
const open = () => session(coffee, planFor({ event: coffee.id }, 'female'))

test('a structured start preserves the selected reference, simulated duration and camera emphasis', () => {
  for (const body of ['female', 'male'] as const) {
    assert.deepEqual(planFor(start, body), {
      body, event: 'coffee', route: 'oral', halfLife: 5, horizon: 480, seconds: 30, focus: 'brain',
    })
    const duration = (focus?: string) => {
      const cut = coffee.direct(planFor({event: coffee.id, focus}, body))
      const section = cut.intervals.find(s => s.id === 'blood')!
      return section.end - section.start
    }
    assert.ok(duration('blood') > duration())
    for (const [minutes, seconds] of [[60,10], [1440,120]]) {
      assert.ok(validate({op:'start', event:coffee.id, minutes, seconds}, body))
    }
  }
})

test('commands only accept supported IDs, argument combinations, clocks and chapter ranges', () => {
  const player = open()
  const before = player.snapshot()
  const scene = context(player)
  for (const command of [
    { op: 'start' }, { op: 'start', event: 'coffee and aspirin' }, { op: 'delete' }, { op: 'toString' },
    ...[59, 1441, 60.5, -1].map(minutes => ({...start, minutes})),
    ...[0, 9, 121, 30.1].map(seconds => ({...start, seconds})),
    { ...start, focus: 'invalid' }, { ...start, minutes: 120, focus: 'liver' },
    { ...start, target: 'kidney', minutes: 60 }, { ...start, from: 'gut' },
    { ...start, dose: 200 }, { ...start, route: 'IV' }, { ...start, event: 'exercise' },
    { ...start, selection: 2 }, { op: 'anatomy', target: '__proto__' },
    { op: 'inspect', target: 'ghost' }, { op: 'inspect', target: 'brain', signal: 'no-channel' },
    { op: 'speed' }, { op: 'resume', rate: 2 }, { op: 'pause', target: 'brain' },
    { op: 'speed', rate: 7 }, { op: 'seek', amount: -1, unit: 'hours' }, { op: 'seek', amount: 1 },
    { op: 'follow', through: true }, { op: 'follow', target: 'brain', from: 'invalid' },
    { op: 'location', species: 'unknown' }, { op: 'single', target: 'missing' },
    { op: 'sample', target: 'missing' }, { op: 'count', local: 1 },
    { op: 'signal', target: 'constructor' }, { op: 'compare' }, { op: 'restore' },
  ]) assert.equal(validate(command as Intent, 'female', scene), false, JSON.stringify(command))
  assert.ok(validate({ ...start, from: 'gut', target: 'brain', rate: .5 }, 'female'))
  assert.ok(validate({ op: 'anatomy', target: 'brain' }, 'female'))
  assert.equal(validate({op: 'resume'}, 'female'), false)
  assert.throws(() => session(coffee, { ...before.plan, route: 'IV' }))
  assert.deepEqual(player.snapshot(), before)
})

test('answers are computed at the actual time and keep the bookmark through speed changes', () => {
  const player = open()
  player.seek(30)
  const ask = (intent: Intent) => execute(player, intent, 0)
  const change = () => ask({op:'change', amount:30, unit:'minutes'})
  const endpoint = player.current().run.at(480).systemic!
  assert.ok(ask({op:'location'}).startsWith(endpoint.toFixed(2) + ' mg systemic'))
  assert.match(change(), /-2.24 mg/)
  ask({op:'seek',amount:2,unit:'hours'})
  assert.equal(player.current().minutes, 120)
  ask({op:'inspect',target:'surface'})
  assert.equal(player.current().view, 'surface')
  ask({op:'slower'})
  assert.equal(player.current().comparison!.halfLife, 8)
  ask({op:'replay',target:'brain',rate:.5})
  assert.equal(player.current().rate, 0.5)
  player.restore()
  assert.equal(player.current().minutes, 480)
  player.seek(0)
  assert.match(change(), /before intake/)
  player.jump(.01)
  assert.match(change(), /0\.6 s since intake/)
  player.jump(12)
  const position=player.snapshot()
  const part=change()
  assert.match(part, /12 min since intake/)
  assert.ok(part.includes('changed from 0.00 to '+player.current().values.systemic!.toFixed(2)))
  assert.deepEqual(player.snapshot(),position)
  player.inspect('brain')
  assert.match(ask({op:'explain'}), /brain/i)
  const time = player.current().source
  assert.match(ask({op:'inspect',target:'cell'}), /H01/)
  assert.equal(player.current().view, 'cell')
  assert.equal(player.current().source, time)
})

test('an arbitrary prompt goes to the server unchanged, with the active scene and four recent operations', async t => {
  const prompt = '🎬 Proche de là, un peu moins vite…'
  const player = open()
  player.inspect('heart')
  const scene = context(player)
  const decision = {intent: {op:'follow',target:'brain',rate:.5}}
  const fetch = t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, '/api/assistant')
    assert.equal(init.method, 'POST')
    assert.deepEqual(JSON.parse(String(init.body)), {prompt, body:'female', view:'heart', scene,
      previous:['current','inspect','explain','position']})
    return Response.json(decision)
  })
  const result = await direct(prompt, 'female', 'heart', player, ['start','current','inspect','explain','position'], new AbortController().signal)
  assert.deepEqual(result, decision)
  assert.equal(fetch.mock.callCount(), 1)
  assert.equal(player.current().view, 'heart')
})

test('familiar commands never bypass the server, including on invalid replies or outages', async t => {
  let response = Response.json({intent:start})
  const fetch = t.mock.method(globalThis, 'fetch', async () => response)
  const submit = () => direct('coffee', 'female', 'all', undefined, [], new AbortController().signal)
  assert.deepEqual(await submit(), {intent:start})
  for (const status of [422, 429, 503]) {
    response = new Response(null, {status})
    await assert.rejects(submit())
  }
  for (const payload of [
    {intent:{op:'resume'}}, {intent:{...start, dose:200}}, {issues:[]},
    {intent:start, issues:[{text:'coffee',kind:'event',options:[]}]},
    {issues:[{text:'absent',kind:'event',options:[]}]},
    {issues:[{text:'coffee',kind:'unknown',options:[]}]},
  ]) {
    response = Response.json(payload)
    await assert.rejects(submit())
  }
  assert.equal(fetch.mock.callCount(), 10)
})

test('only exact unsupported fragments are underlined and each edit keeps the other marks aligned', () => {
  const prompt = '☕ Kombucha now, then Kombucha in 5 seconds.'
  const issue: Issue = {text:'Kombucha',kind:'event',categories:['Drinks'],options:['coffee','fake','water','coffee']}
  const duration: Issue = {text:'5 seconds',kind:'seconds',options:[]}
  const spans = marks(prompt, [duration,issue,issue])
  assert.deepEqual(spans.map(s=>prompt.slice(s.start,s.end)), ['Kombucha','Kombucha','5 seconds'])
  assert.equal(marks(prompt, [issue, { ...issue, text:'☕ Kombucha' }]).length, 1)
  const choices = suggestions(issue, 'female')
  assert.deepEqual(choices.map(s=>s.key), ['coffee','water'])
  const first = replaceMark(prompt, spans, spans[0], choices[0].value)
  assert.equal(first.value, '☕ Coffee now, then Kombucha in 5 seconds.')
  assert.equal(first.caret, '☕ Coffee'.length)
  const last = replaceMark(first.value, first.remaining, first.remaining[1], '30 seconds')
  assert.equal(last.value, '☕ Coffee now, then Kombucha in 30 seconds.')
  assert.equal(last.remaining.length, 1)
  assert.equal(last.value.slice(last.remaining[0].start,last.remaining[0].end), 'Kombucha')
})

test('typing beside an unsupported phrase keeps separate underlines and adjusts their ranges', () => {
  const prompt = '🧊 Kombucha for 5 seconds'
  const spans = marks(prompt, [
    { text: 'Kombucha', kind: 'event', options: [] },
    { text: '5 seconds', kind: 'seconds', options: [] },
  ])
  function underlined(next: string) {
    return revisedMarks(prompt, next, spans).map(m => next.slice(m.start, m.end))
  }
  assert.deepEqual(underlined('Please play ' + prompt), ['Kombucha', '5 seconds'])
  assert.deepEqual(underlined(prompt + ' please'), ['Kombucha', '5 seconds'])
  assert.deepEqual(underlined(prompt.replace('Kombucha', 'Coffee')), ['5 seconds'])
  assert.deepEqual(underlined(prompt.replace('Kombucha', 'Kombuchas')), ['5 seconds'])
  assert.deepEqual(underlined(prompt.replace('5', '30')), ['Kombucha'])
  assert.deepEqual(underlined(''), [])
})

test('suggestions use the current preparation and body, including body-specific structures', () => {
  const target: Issue = {text:'mermaid',kind:'target',event:'testosterone',options:['prostate','pituitary','fake']}
  for (const body of ['male','female'] as const) {
    const player = session(resolve('testosterone'),planFor({event:'testosterone'},body))
    const available = suggestions(target, body, player).map(o=>o.key)
    assert.ok(available.includes('pituitary'))
    assert.equal(available.includes('prostate'), body === 'male')
    assert.ok(!available.includes('fake'))
  }
  assert.deepEqual(suggestions({text:'unknown',kind:'event',options:[]},'male'), [])
})

test('event suggestions keep the ranked category matches and never fall back to the catalogue', () => {
  const issue: Issue = { text:'pizza', kind:'event', categories:['Foods and meals'],
    options:['coffee','bread','paracetamol','bread','pasta','rice'] }
  for (const body of ['female','male'] as const) {
    assert.deepEqual(suggestions(issue, body).map(o=>o.key), ['bread','pasta','rice'])
    assert.deepEqual(suggestions({...issue, categories:[]}, body), [])
    assert.deepEqual(suggestions({...issue, options:['water','missing']}, body), [])
  }
})

test('combination corrections use a single quoted action and preserve the timing request', () => {
  const prompt = 'What happens if I drink coffee and take paracetamol together? Play it in 5 seconds.'
  const issue: Issue = { text:'drink coffee and take paracetamol together',kind:'combination',
    phrases:['drink coffee','take paracetamol'],options:['coffee','paracetamol'] }
  const ranges = marks(prompt, [issue, {text:'5 seconds',kind:'seconds',options:[]}])
  const choices = suggestions(issue, 'female')
  assert.deepEqual(choices.map(c=>c.value),issue.phrases)
  const edit = replaceMark(prompt, ranges, ranges[0], choices[1].value)
  assert.equal(edit.value,'What happens if I take paracetamol? Play it in 5 seconds.')
  assert.equal(edit.value.slice(edit.remaining[0].start,edit.remaining[0].end),'5 seconds')
})

test('action replacements come from the active scene and require no missing arguments', () => {
  const issue: Issue = {text:'open anything', kind:'operation', options:['resume','closer','seek','distance']}
  assert.deepEqual(suggestions(issue, 'male').map(o=>o.key), ['closer'])
  assert.deepEqual(suggestions(issue, 'female', open()).map(o=>o.key), ['resume','closer'])
})

test('fixed recordings only offer the recorded timeline for unsupported time ranges', () => {
  const issue: Issue = { text:'four days', kind:'minutes', options:[] }
  assert.deepEqual(suggestions({ ...issue, editOnly:true }, 'female'), [])
  const choices = (event: string) => suggestions({ ...issue, event }, 'male').map(o=>o.value)
  assert.deepEqual(choices('ethanol'), ['the recorded duration'])
  assert.ok(choices('coffee').includes('8 hours'))
})

test('each replacement resolves on its preparation and reference body', t => {
  let count = 0
  for (const [event, entry] of library) for (const selection of entry.tracks.keys()) for (const body of ['male','female'] as const) {
    const player = session(resolve(event, selection), planFor({event, selection}, body))
    const scene = context(player)
    for (const kind of ['view', 'chapter', 'focus', 'operation'] as const) {
      const options = suggestions({text:'unavailable', kind, options:[], event, selection}, body, player)
      assert.ok(options.length > 0)
      for (const {key} of options) {
        const command: Intent = kind === 'view' ? {op:'inspect', target:key} :
          kind === 'chapter' ? {op:'replay', target:key} :
          kind === 'focus' ? {op:'start', event, selection, focus:key} : {op:key as Operation}
        assert.ok(validate(command, body, scene), [event, selection, body, kind, key].join(' '))
        count++
      }
    }
  }
  t.diagnostic(count + ' supported replacements')
})
