import { test } from 'node:test'
import assert from 'node:assert/strict'
import { timeline, transport, session } from '#player'
import { directed } from '#events'
import { planFor } from '#assistant'

const coffee = directed('coffee')

const create = (settings: { focus?: string, minutes?: number } = {}) => session(coffee, planFor({ event: coffee.id, ...settings }, 'female'))

test('easing preserves scene boundaries and seeking in both directions',()=>{
  const cut=timeline([{id:'transit',chapter:'gut',to:8,weight:1,easeOut:.8}],14,1)
  assert.equal(cut.frame(0).minutes,1)
  assert.equal(cut.frame(14).minutes,8)
  assert.ok(cut.frame(7).minutes>4.5)
  for(const film of [.001,3,9,13.999,7,.1]){
    assert.ok(Math.abs(cut.seek(cut.frame(film).minutes)-film)<1e-8)
  }
  for(const easeOut of [-1,1.1,NaN]){
    assert.throws(()=>timeline([{id:'x',chapter:'gut',to:1,weight:1,easeOut}],1),/easing/)
  }
})

test('reference edit pins source anchors, including two hold shots', () => {
  const fresh=create()
  const saved=fresh.snapshot()
  const original={...saved,source:saved.source.replace(/-flow1$/,'')}
  const reference=session(coffee,original.plan,original)
  assert.deepEqual(reference.snapshot(),original)
  const {cut}=reference
  const f = coffee.referencePeak
  for (const [film, minutes] of [[0,0],[3.75,.1],[6.25,1],[9.75,8],[13,18],[16.5,f],[18,f],[19.99,f],[20,f],[24,120],[27.5,420],[30,480]])
    assert.equal(cut.frame(film).minutes, minutes)
  assert.equal(cut.seek(f), 16.5)
  assert.equal(cut.seek(f, 19.8), 19.8)
  assert.equal(cut.frame(19).shot.id, 'receptor')
  assert.equal(cut.frame(20.5).shot.hold, false)
  assert.ok(cut.frame(20.5).minutes > f)
})

test('every whole-minute window, reachable focus, monotonicity and inverse mapping', () => {
  for (let horizon = 60; horizon <= 1440; horizon++) {
    for (const focus of [null, ...coffee.focuses]) {
      const options = { horizon, seconds: 10 + horizon % 111, focus }
      if (focus === 'liver' && horizon <= 120) {
        assert.throws(() => coffee.direct(options))
        continue
      }
      const cut = coffee.direct(options)
      assert.equal(cut.frame(options.seconds).minutes, horizon)
      let previous = 0
      for (const shot of cut.intervals) {
        const film = (shot.start + shot.end) / 2
        const { minutes } = cut.frame(film)
        assert.ok(minutes >= previous)
        assert.ok(Math.abs(cut.frame(cut.seek(minutes)).minutes - minutes) < 1e-8)
        previous = minutes
      }
    }
  }
})

test('focus extends the selected shot without changing the model or endpoint', () => {
  const base = create()
  const brain = create({ focus: 'brain' })
  const duration = (p: ReturnType<typeof session>) => {
    const s = p.cut.intervals.find(s => s.id === 'brain')
    assert.ok(s)
    return s.end - s.start
  }
  assert.ok(duration(brain) > duration(base))
  for (const p of [base, brain]) {
    p.play(100)
    p.clock.tick(30100)
    assert.equal(p.clock.playing, false)
    assert.equal(p.current().minutes, 480)
  }
  assert.deepEqual(base.current().values, brain.current().values)
})

test('wall clock rebases on speed, pause, resume and backward seek', () => {
  const clock = transport(30)
  clock.play(100)
  assert.equal(clock.tick(1120), 1.02)
  clock.speed(2, 1600)
  assert.equal(clock.tick(2600), 3.5)
  clock.pause()
  assert.equal(clock.tick(30000), 3.5)
  clock.seek(1)
  clock.play(31000)
  assert.equal(clock.tick(31500), 2)
  assert.throws(() => clock.seek(31))
  assert.throws(() => timeline([{ id: 'a', chapter: 'a', weight: 1, to: 1 }, { id: 'b', chapter: 'b', weight: 1, to: 0 }], 30))
})

test('return restores camera, time, chart, signal, branch, body and rate and stays paused', () => {
  const p = create()
  p.seek(19.25)
  p.signal('plasma')
  p.orbit(0.28, -0.15, 1.4)
  p.chart(true)
  p.clock.speed(2, 0)
  const before = p.current()
  p.inspect('surface')
  p.compare(8)
  p.reference('male')
  assert.equal(p.current().minutes, before.minutes)
  assert.deepEqual(p.current().values, before.values)
  assert.deepEqual(p.current().other, coffee.model(8).at(before.minutes))
  p.seek(0)
  p.replay('brain', 0.5, 500)
  p.clock.tick(17500)
  assert.equal(p.current().view, 'receptor')
  p.clock.tick(22500)
  assert.equal(p.current().film, p.cut.intervals.find(s=>s.id==='receptor')!.end)
  assert.equal(p.current().view, 'receptor')
  assert.equal(p.current().shot.hold, true)
  assert.equal(p.clock.playing, false)
  p.restore()
  assert.deepEqual(p.current(), before)
  assert.equal(p.marked, false)
})

test('inspection on a playing run restores the displayed frame paused; chart shares the 2 h cursor', () => {
  const p = create()
  p.play(0)
  p.clock.tick(p.cut.seek(120)*1000)
  p.chart(true)
  const chart = p.current()
  assert.equal(chart.minutes, 120)
  assert.ok(chart.values.systemic!>0)
  assert.equal(chart.values.systemic, chart.run.at(120).systemic)
  p.chart(false)
  assert.deepEqual(p.current().values, chart.values)
  p.inspect('cell')
  p.jump(1)
  p.restore()
  assert.equal(p.current().minutes, 120)
  assert.equal(p.clock.playing, false)
})

test('manual inspection centers the requested organ even while the directed shot is moving', () => {
  const p = create()
  p.seek(1.9)
  const directed = coffee.lens(p.current())
  p.inspect('body')
  const centered = coffee.lens(p.current())
  assert.ok(centered[3] > 1.6)
  p.restore()
  assert.deepEqual(coffee.lens(p.current()), directed)
})

test('a two-hour edit omits the liver chapter and invalid windows cannot create a cut', () => {
  const player = create({ minutes: 120 })
  assert.equal(player.cut.intervals.some(s => s.id === 'liver'), false)
  assert.equal(player.cut.frame(30).minutes, 120)
  for (const horizon of [-1, 0, 59, 90.5, 1441, NaN])
    assert.throws(() => coffee.direct({ horizon, seconds: 30 }), RangeError)
})

test('render stalls cannot skip short coffee cues, normal speed and explicit seeks remain exact',()=>{
  const p=create({ focus: 'brain' })
  const cap=p.cut.seconds/60
  p.clock.play(0)
  for (let i=1;i<=3;i++) p.clock.tick(i*2000,cap)
  assert.equal(p.current().view,'body')
  assert.equal(p.current().progress,3*cap/p.cut.intervals[0].end)
  assert.ok(p.current().progress>0 && p.current().progress<1)
  const before=p.clock.film
  assert.equal(p.clock.tick(6125,cap),before+.125*1.5)
  p.seek(18)
  assert.equal(p.clock.film,18)
  p.clock.play(9000,18.8)
  p.clock.tick(9200,cap)
  p.clock.tick(9400,cap)
  p.clock.tick(9600,cap)
  p.clock.tick(9900,cap)
  assert.equal(p.clock.film,18.8)
  assert.equal(p.clock.playing,false)
})

test('short stalls recover within the requested duration without an abrupt jump',()=>{
  const clock=transport(30)
  clock.play(0)
  assert.equal(clock.tick(1500,.5),.5)
  for(let t=1600;t<=30000;t+=100){
    const before=clock.film
    const now=clock.tick(t,.5)
    assert.ok(now>=before && now-before<=.150001)
    if(t>=3600) assert.equal(now,t/1000)
  }
  assert.equal(clock.film,30)
  assert.equal(clock.playing,false)
})

test('each playback speed bounds a dropped frame and recovers without moving a paused clock',()=>{
  for(const rate of [.5,1,2]) {
    const c=transport(30)
    c.speed(rate,0)
    c.play(0)
    assert.equal(c.advance(600),.11*rate)
    for(let i=61;i<=220;i++)c.advance(i*10)
    assert.equal(c.film,2.2*rate)
    c.pause()
    assert.equal(c.advance(5000),2.2*rate)
    c.seek(26.7)
    assert.equal(c.film,26.7)
  }
})

test('waiting for anatomy preserves a bounded replay and its rate across a long decode',()=>{
  const clock=transport(30)
  clock.seek(4)
  clock.play(100,6)
  clock.defer(120)
  clock.defer(4120)
  clock.speed(2,4121)
  clock.defer(4130)
  assert.equal(clock.tick(5550),4)
  assert.equal(clock.tick(5650),4.2)
  clock.defer(6550)
  clock.pause()
  assert.equal(clock.tick(9000),4.2)
  clock.play(9600,6)
  assert.equal(clock.tick(10500),6)
  assert.equal(clock.playing,false)
})

test('brain focus also slows the crossing and both structures while older bookmarks retain their timing',()=>{
  const plain=create()
  const brain=create({ focus: 'brain' })
  for(const id of ['brain','cell','receptor']){
    const duration=(p:typeof brain)=>{
      const shot=p.cut.intervals.find(i=>i.id===id)!
      return shot.end-shot.start
    }
    assert.ok(duration(brain)>duration(plain))
  }
  brain.seek(18.6)
  const current=brain.snapshot()
  assert.ok(current.source.endsWith('-brain2-flow1'))
  const second={...current,source:current.source.slice(0,-6)}
  const replay=session(coffee,second.plan,second)
  assert.deepEqual(replay.snapshot(),second)
  const cell=replay.cut.intervals.find(i=>i.id==='cell')!
  assert.ok(Math.abs(cell.start-30*18.125/33.5)<1e-7)
  const older={...second,source:second.source.slice(0,-7)}
  const restored=session(coffee,older.plan,older)
  const first=restored.cut.intervals.find(i=>i.id==='cell')!
  assert.ok(Math.abs(first.start-30*20/33.5)<1e-7)
  assert.deepEqual(restored.snapshot(),older)
  assert.deepEqual(session(coffee,current.plan,current).snapshot(),current)
  assert.notEqual(brain.current().view,restored.current().view)
  assert.equal(brain.current().minutes,restored.current().minutes)
})

test('clearance has time for both cardiac passages without changing the biological samples',()=>{
  const fresh=create()
  const {cut}=fresh
  const f=coffee.referencePeak
  for(const [film,minutes]of [[0,0],[3.25,.1],[5.625,1],[9.125,8],[12.375,18],[15.875,f],[17.625,f],[19.375,f],[22.625,120],[27.5,420],[30,480]])
    assert.equal(cut.frame(film).minutes,minutes)
  for(const subject of ['coffee','energy-drink-caffeine']){
    for(const focus of [undefined, 'brain']){
      const plan=planFor({ event: subject, focus }, 'female')
      const p=session(directed(plan.event),plan)
      const liver=p.cut.intervals.find(s=>s.id==='liver')!
      assert.ok(liver.end-liver.start>4.3)
      p.replay('recirculation',.5,0)
      const current=p.snapshot()
      assert.deepEqual(session(p.event,current.plan,current).snapshot(),current)
      assert.throws(()=>session(p.event,current.plan,{...current,source:current.source+'x'}),/changed/)
    }
  }
})
