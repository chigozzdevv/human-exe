import { test } from 'node:test'
import assert from 'node:assert/strict'
import { planFor } from '#assistant'
import { library,resolve } from '#events'
import { session,type Body } from '#player'
import type { Observation } from '../../src/simulation/activity.ts'
import { models,bloodVolume } from '../../src/simulation/circulation.ts'
import { boundaries,distribute,field,local,series,type Concentrations } from '../../src/simulation/regional.ts'
import { edgeIndex } from '../../src/simulation/transport.ts'

const bodies:Body[]=['female','male']
const index=(from:string)=>models.female.find(e=>e.from===from)!.index
const sum=(body:Body,d:Float32Array)=>models[body].reduce((m,e)=>m+d[e.index]*e.ml/bloodVolume,0)
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<2e-6,a+' vs '+b)

function physical(flow:Concentrations){
  assert.equal(flow.levels.length,models.female.length)
  if(flow.products)assert.equal(flow.products.length,flow.levels.length)
  for(let i=0;i<flow.levels.length;i++){
    const start=local(flow,i,0),end=local(flow,i,1)
    assert.ok(start.parent>=0&&end.parent>=0&&start.product>=0&&end.product>=0)
    near(.5*(start.parent+end.parent),flow.levels[i])
    near(.5*(start.product+end.product),flow.products?.[i]??0)
  }
}

for(const body of bodies){
  test(body+' regional transport conserves the reference and resolves separate entries through time',()=>{
    const times=[0,1,4,17,41,94,240,1850,1860]
    const trace=series(times,[0,.08,.3,.67,.61,.71,.44,.44,0])
    const product=series(times,[0,0,0,.04,.06,.21,.2,.02,.01])
    const input=series(times,[0,.11,.41,.69,.83,1,1,1,1])
    const at=(t:number)=>field(distribute(body,'gut',trace,t,input),distribute(body,'hepatic',product,t))
    const held=at(18.3)
    for(const t of [0,.026,.183,1.9,3,9,28,60.8,240,694,1849,1859.999,1860,4200]){
      const d=at(t)
      physical(d)
      near(sum(body,d.levels),trace.at(t)!)
      near(sum(body,d.products!),product.at(t)!)
    }
    assert.deepEqual(at(18.3),held)
    const early=at(2)
    assert.ok(early.levels[index('gut')]>early.levels[index('portal')])
    assert.ok(early.levels[index('portal')]>early.levels[index('liver')])
    assert.ok(early.levels[index('liver')]>early.levels[index('rBrain')])
    assert.ok(held.products![index('hepatic')]>held.products![index('portal')])
    assert.equal(early.products!.some(Boolean),false)
    const steady=at(1849)
    assert.ok(steady.levels.every(x=>Math.abs(x-.44)<1e-6))
    const lungs=distribute(body,['lAlveoli','rAlveoli'],trace,1).mean
    assert.ok(lungs[index('lAlveoli')]>lungs[index('rHand')]&&lungs[index('rAlveoli')]>lungs[index('gut')])
    near(sum(body,lungs),trace.at(1)!)
    for(const site of ['lPalm','lAnkle','lConfluence','lDrain','splenic']){
      const d=distribute(body,site,trace,.5)
      assert.equal(d.mean.indexOf(Math.max(...d.mean)),index(site))
      near(sum(body,d.mean),trace.at(.5)!)
    }
  })
  test(body+' measured blood boundaries preserve samples and mix the delayed feeder vessels by flow',()=>{
    const artery=series([0,30,60],[0,.36,.5])
    const portal=series([0,23,60],[0,.9,.66])
    const sample=boundaries(body,e=>e.from==='lv'?artery:e.from==='portal'?portal:undefined)
    const t=30,blood=field(sample(t))
    const liver=edgeIndex('liver','hepatic')
    const sources=models[body].filter(e=>e.to==='liver')
    const branch=models[body][liver]
    const time=t-branch.transit*.25
    const from=sample(time)
    near(blood.levels[index('lv')],.36)
    near(sample(23).mean[index('portal')],.9)
    near(local(blood,liver,0).parent,sources.reduce((total,e)=>{
      const value=e.from==='portal'?portal.at(time-e.transit)!:
        from.mean[e.index]+from.slope[e.index]*2
      return total+value*e.flow/branch.flow
    },0))
    assert.deepEqual(field(sample(t)),blood)
    assert.throws(()=>boundaries(body,()=>undefined),/Missing concentration boundary/)
  })
}

test('invalid clocks, missing history and absent readings cannot create tracer',()=>{
  assert.throws(()=>series([0],[0,.4]))
  assert.throws(()=>series([0,1,1],[0,.1,.2]))
  assert.throws(()=>series([0,1],[0,Infinity]))
  assert.throws(()=>series([0,1],[0,-1]))
  const gap=series([0,1,2,3],[0,.8,null,.99])
  assert.equal(gap.at(2.7),null)
  assert.ok(distribute('male','gut',gap,2.7).mean.every(v=>!v))
  assert.throws(()=>distribute('female','unknown',gap,.5),/Unknown vascular entry/)
})

test('plasma preparations use their own clock and never borrow a pain or pH value',()=>{
  for(const [id,study,count,peak,end,route] of [
    ['naproxen','pain study',22,55.95,72,'enteric'],
    ['famotidine','pH study',18,93.78,16,'tablet'],
    ['lansoprazole','pH study',22,321.46,24,'granules'],
    ['vonoprazan','pH study',15,16.9,48,'tablet'],
  ] as const)for(const body of bodies){
    const plan = planFor({ event: id }, body)
    assert.ok(plan)
    assert.equal(plan.selection,1)
    assert.equal(planFor({ event: id }, body)?.selection,1)
    assert.equal(planFor({ event: id, selection: 0 }, body)?.selection,0)
    const recording=resolve(id)
    assert.ok(recording.track)
    const p=session(recording,plan),run=recording.model()
    assert.equal(run.clock,'hours')
    assert.equal(run.time.length,count)
    assert.equal(run.horizon,end)
    assert.equal(Math.max(...run.fields[0].values.map(x=>x??0)),peak)
    for(const t of run.time){
      p.seek(p.cut.seek(t))
      const observation:Observation=recording.depiction!.sample(p.current())
      const blood=observation.colorant!
      const d=observation.exposure!
      assert.equal(d.spec.route,route)
      assert.equal(d.model,false)
      assert.equal(d.at.plasma,run.at(t)['0-0'])
      near(sum(body,blood.levels),d.at.plasma!/peak)
      if(t===run.time[1])assert.ok(blood.levels[index('gut')]>blood.levels[index('rBrain')])
    }
    const original=planFor({ event: id, selection: 0 }, body)
    assert.equal(original.selection,0)
    const studyRun=resolve(id,original.selection)
    const studyPlayer=session(studyRun,original)
    studyPlayer.seek(15)
    const saved=studyPlayer.snapshot()
    const restored=session(studyRun,saved.plan,saved)
    const old=studyRun.depiction!.sample(restored.current())
    assert.ok(old.exposure?.labels.ph||old.exposure?.labels.score)
    assert.ok(old.colorant?.unavailable&&old.colorant.levels.every(level=>!level))
  }
})

test('every preparation can seek and replay on both bodies without converting non-blood endpoints into blood levels',()=>{
  let total=0,withSignal=0
  const transport=new Set<string>(),responses:string[]=[]
  for(const [id,{tracks}]of library)for(const selection of tracks.keys()){
    const event=resolve(id,selection)
    const active=bodies.map(body=>{
      const plan = planFor({ event: id, selection }, body)
      assert.ok(plan,id)
      const player=session(event,plan)
      const at=(phase:number):Concentrations|undefined=>{
        player.seek(player.cut.seconds*phase)
        const frame=player.current()
        const journey=event.journey?.sample(frame)
        if(journey)return {levels:journey.levels,products:journey.field?.products}
        const sample=event.depiction?.sample(frame)
        return sample?.colorant??sample?.medicine
      }
      const initial=player.current().signal
      const saved=structuredClone(at(.43))
      const activity:Record<string,boolean>={}
      for(const signal of Object.keys(event.signals)){
        player.signal(signal)
        activity[signal]=false
        const before=structuredClone(at(.435))
        for(const t of [0,.0001,.05,.1,.2,.39,.46,.61,.75,.96,.9994,1]){
          const d=at(t)
          if(!d)continue
          physical(d)
          activity[signal] ||= d.levels.some(Boolean)
        }
        assert.deepEqual(at(.435),before,id+' '+body+' '+signal)
      }
      player.signal(initial)
      assert.deepEqual(at(.43),saved,id+' '+body)
      return activity
    })
    assert.deepEqual(active[0],active[1],id)
    if(Object.values(active[0]).some(Boolean)){
      withSignal++
      transport.add(id)
    }else responses.push(id+'/'+selection)
    total++
  }
  assert.equal(total,146)
  assert.equal(withSignal,134)
  assert.equal(transport.size,111)
  assert.deepEqual(responses.sort(),[
    'altitude/0','breath/0','breath/1','cold-water/0','cough/0','exercise/0','exercise/1',
    'famotidine/0','fluid-loss/0','lansoprazole/0','naproxen/0','vonoprazan/0',
  ])
})
