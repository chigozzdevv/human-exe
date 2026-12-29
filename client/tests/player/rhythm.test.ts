import assert from 'node:assert/strict'
import test from 'node:test'
import { resolve } from '#events'
import { session, type Body } from '#player'
import { planFor, execute, type Intent } from '#assistant'
import { models,bloodVolume } from '../../src/simulation/circulation.ts'
import source from '../../../data/parameters/hormones.json' with {type:'json'}

function example(id: string, body: Body, signal?: string) {
  const plan = planFor({ event: id, signal }, body)
  assert.ok(plan)
  const event = resolve(plan.event)
  const player = session(event, plan)
  const ask = (value: Intent) => execute(player, value, 0)
  const sample = () => event.depiction!.sample(player.current())
  return {plan, event, player, ask, sample}
}

test('the standardised days retain seven population medians and all three original units', () => {
  const {player,sample,ask} = example('menstrual-cycle','female')
  const phases = new Set<string>()
  assert.equal(player.cut.seconds,30)
  for (let day=0; day<=29; day++) {
    player.jump(day)
    const frame=player.current()
    assert.equal(frame.sampled,day)
    const j=source.cycle.range.findIndex(([a,b])=>day>=a && day<=b)
    assert.equal(sample().axis!.phase,source.cycle.phase[j])
    phases.add(sample().axis!.phase)
    for (const [i,ref] of source.cycle.medians.entries()) {
      const key=i+'-0'
      player.signal(key)
      const signal=sample()
      assert.equal(signal.axis!.value,ref.values[j])
      assert.equal(player.event.signals[key][1],ref.unit)
      assert.equal(signal.colorant!.levels.length,models.female.length)
      const expected=ref.values[j]/Math.max(...ref.values)
      const weighted=signal.colorant!.levels.reduce((sum,v,k)=>sum+v*models.female[k].ml,0)
      assert.ok(Math.abs(weighted/bloodVolume-expected)<1e-6)
      assert.equal(signal.axis!.incoming,i===1)
    }
  }
  assert.deepEqual([...phases],source.cycle.phase)
  assert.match(ask({op:'seek',unit:'days',amount:15}),/Day 15/)
  assert.match(ask({op:'phase'}),/Ovulatory/)
  assert.match(ask({op:'signal',target:'0-0'}),/817 pmol\/L/)
  assert.match(ask({op:'signal',target:'2-0'}),/1.59 nmol\/L/)
  assert.match(ask({op:'change',unit:'days',amount:7}),/0.21 at 8 d to 1.59 at 15 d/)
  assert.throws(()=>ask({op:'seek',unit:'days',amount:31}),/Outside/)
  assert.equal(player.current().source,15)
})

test('hormone selection, cellular inspection and a saved return preserve the same study day', () => {
  const {player,ask,plan,event,sample}=example('menstrual-cycle','female','2-0')
  player.seek(player.cut.seek(22))
  player.orbit(.43,.27,1.5,.3,.12)
  const prior=player.snapshot().position
  assert.match(ask({op:'inspect',target:'steroid'}),/luteal cells/)
  assert.equal(sample().visit!.site,'steroid')
  assert.ok(sample().axis!.luteal)
  assert.match(ask({op:'inspect',target:'binding'}),/1A28/)
  assert.equal(sample().binding!.name,'Progesterone')
  ask({op:'signal',target:'0-0'})
  assert.equal(sample().binding!.id,'1A52')
  assert.equal(player.current().source,22)
  const reload=session(event,plan,JSON.parse(JSON.stringify(player.snapshot())))
  reload.restore()
  assert.deepEqual(reload.snapshot().position,prior)
  assert.match(ask({op:'landmark'}),/day 15/)
  ask({op:'signal',target:'1-0'})
  assert.equal(sample().axis!.incoming,true)
  assert.match(ask({op:'inspect',target:'binding'}),/estradiol, not LH/)
  assert.equal(sample().axis!.value,24)
  assert.match(ask({op:'replay',target:'ovary',rate:.5}),/at 0.5/)
  assert.equal(player.current().rate,.5)
})

test('testosterone ratios use study clock time and two distinct age series', () => {
  const {player,sample,ask} = example('testosterone','male','0-1')
  assert.equal(player.current().signal,'0-1')
  assert.equal(player.current().source,8)
  assert.match(ask({op:'seek',unit:'hours',amount:12}),/12:00.*93 %/)
  assert.match(ask({op:'compare'}),/Age 30 · 85 %.*Age 70 · 93 %/)
  assert.match(ask({op:'seek',unit:'hours',amount:16}),/16:00.*89 %/)
  assert.match(ask({op:'seek',unit:'minutes',amount:575}),/09:35/)
  assert.throws(()=>ask({op:'seek',unit:'hours',amount:17}),/Outside/)
  assert.match(ask({op:'inspect',target:'steroid'}),/testosterone/)
  assert.equal(sample().visit!.site,'steroid')
  assert.equal(sample().axis!.matched,true)
  assert.equal(sample().binding!.id,'2AM9')
  assert.equal(player.current().source,9+35/60)
})

test('anatomy changes available structures and never rewrites a study', () => {
  for(const [text,body,other,target] of [
    ['menstrual-cycle','female','male','ovary'],
    ['testosterone','male','female','testis'],
  ] as const) {
    const {player,sample,ask}=example(text,body)
    for(let i=0; i<=120; i++) {
      player.seek(i/4)
      const a=sample()
      player.reference(other)
      const b=sample()
      assert.deepEqual(player.current().values,player.current().run.at(player.current().source))
      assert.equal(a.axis!.value,b.axis!.value)
      assert.equal(a.progress,b.progress)
      assert.equal(b.axis!.matched,false)
      assert.ok(!['ovary','testis','uterus','prostate','steroid'].includes(b.visit!.site))
      assert.ok(b.cue.length<90)
      player.reference(body)
    }
    player.reference(other)
    assert.throws(()=>ask({op:'inspect',target}))
    assert.equal(player.current().inspecting,false)
    assert.match(ask({op:'location',target:'blood'}),/Study serum/)
  }
})

test('the molecular carrier and its free hormone retain the chosen age or study day on either reference',()=>{
  for(const body of ['female','male'] as const){
    const {player,sample,ask}=example('menstrual-cycle',body,'2-0')
    player.seek(player.cut.seek(22))
    ask({op:'inspect',target:'protein3'})
    assert.equal(sample().molecular?.script.structure,'4BB2')
    assert.match(sample().detail,/cleaved form/)
    assert.equal(sample().axis?.value,player.current().values['2-0'])
    assert.equal(player.current().source,22)
    ask({op:'restore'})
    ask({op:'signal',target:'0-0'})
    assert.equal(player.current().signal,'0-0')
    ask({op:'inspect',target:'protein2'})
    assert.equal(sample().molecular?.script.structure,'1LHU')
    assert.match(sample().detail,/Estradiol .*pmol\/L/)
    const day=example('testosterone',body,'0-1')
    day.ask({op:'seek',unit:'hours',amount:12})
    day.ask({op:'inspect',target:'protein'})
    assert.match(day.sample().detail,/Age 70 93 %/)
    assert.equal(day.player.current().source,12)
  }
})
