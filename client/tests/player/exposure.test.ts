import { test } from 'node:test'
import assert from 'node:assert/strict'
import { library,find,resolve } from '#events'
import { session,type Body } from '#player'
import { planFor, execute } from '#assistant'
import { sumAmounts } from '../../src/simulation/exposure/amounts.ts'
import { tissueSignal } from '../../src/viewer/flow/exchange.ts'
import { trace } from '../../src/simulation/exposure/signals.ts'
import { arrival,circulation } from '../../src/simulation/exposure/distribution.ts'
import { models,bloodVolume } from '../../src/simulation/circulation.ts'
import { ingested,secondsPerUnit } from '../../src/simulation/exposure/path.ts'
import { local } from '../../src/simulation/regional.ts'
import { pairedTracks } from '../../src/simulation/recording.ts'
import { recordings } from '#data'
import type { Track } from '../../src/simulation/types.ts'

function open(id:string,index=0,body:Body='female'){
  const def=find(id)
  assert.ok(def.kind==='recorded'&&def.pathway)
  const path=Array.isArray(def.pathway)?def.pathway[index]:def.pathway
  const event=resolve(id,index)
  const plan = planFor({ event: id, selection: index }, body)
  assert.ok(plan&&event.track&&event.depiction?.timing,id)
  const player=session(event,plan)
  const run=event.model()
  const {depiction}=event
  function at(t:number){
    player.seek(player.cut.seek(t))
    const observation=depiction!.sample(player.current())
    assert.ok(observation.exposure)
    return observation.exposure
  }
  return {path,player,run,depiction,at}
}

const routes=[...library.values()].filter(e=>{
  const d=find(e.id)
  return d.kind==='recorded'&&d.pathway
})
const bounded=(n:number)=>n>=0&&n<=1

test('percent displays preserve the source project duration for transport',()=>{
  const durations:number[]=[]
  for(const {id,tracks} of routes)for(const [index,track] of tracks.entries()){
    if(track.clock!=='percent')continue
    const {run,at}=open(id,index)
    const end=at(run.horizon)
    assert.equal(end.clock,'percent')
    assert.equal(end.elapsed,100*secondsPerUnit(run))
    assert.ok(Math.abs(at(50).elapsed-end.elapsed/2)<1e-9)
    assert.throws(()=>secondsPerUnit({...run,track:{...track,version:'unverified'}}),/Missing reference duration/)
    durations.push(end.elapsed/60)
  }
  assert.deepEqual(durations.sort((a,b)=>a-b),[90,1440,2340,2340,2340,2400])
})

test('regional blood samples constrain supply, organ exchange and return in their own units',()=>{
  for(const body of ['female','male'] as const)for(const id of ['digoxin','ethanol']){
    const {path,run,depiction,at,player}=open(id,0,body)
    const {vessels}=path
    assert.ok(vessels)
    for(const [role,sites] of Object.entries(vessels)){
      const keys=Object.values(sites)
      const peak=Math.max(...keys.flatMap(key=>run.channels[key].values.map(x=>x??0)))
      for(const row of [0,1,6,31,66,215,run.time.length-1]){
        at(run.time[row])
        const state=depiction.sample(player.current()).colorant!
        for(const [site,key]of Object.entries(sites)){
          const edge=models[body].find(e=>e.from===site)!
          const expected=run.channels[key].values[row]!/peak
          const value=(i:number,t:number)=>local(state,i,t)[role as 'parent'|'product']
          assert.ok(Math.abs(value(edge.index,0)-expected)<1e-6,id+' '+site+' '+row)
          const bed=models[body].find(e=>e.to===site&&e.pool==='bed')
          if(bed)assert.ok(Math.abs(value(bed.index,1)-expected)<1e-6,id+' '+bed.name)
        }
      }
    }
    assert.throws(()=>circulation({...path,vessels:{parent:{lv:'0-0',wrong:'1-0'}}},run),/Invalid blood sample/)
    assert.throws(()=>circulation({...path,vessels:{parent:{lv:'0-0',ra:'3-0'}}},run),/Incompatible blood units/)
  }
})

test('the paired tissue ledger reconciles every sample and reverses net exchange after brain uptake',()=>{
  for(const body of ['female','male'] as const)for(const id of ['digoxin','ethanol']){
    const {at,run,player}=open(id,0,body)
    let entering=false,leaving=false,loss=0
    for(const time of run.time){
      const d=at(time),b=d.amounts!
      assert.equal(b.species[0].tissues.length,14)
      const gone=sumAmounts(b.losses)
      assert.ok(gone>=loss-1e-7)
      loss=gone
      const total=gone+sumAmounts(b.contents)+b.species.reduce((n,s)=>n+s.amount,0)
      assert.ok(Math.abs(total-b.total)<1e-6)
      const signal=tissueSignal(d)
      assert.ok(Math.abs(signal.net!)<=1&&bounded(signal.tissue))
      if(signal.net!>.01)entering=true
      if(signal.net!<-.01)leaving=true
      if(id==='ethanol'){
        assert.ok(Math.abs(b.species[1].amount+player.current().values['13-0']!-player.current().values['12-0']!/360)<1e-6)
      }
    }
    assert.ok(entering&&leaving)
    at(1)
    const state=player.snapshot()
    assert.match(execute(player, { op: 'largest' }, 0),/Largest named tissue/)
    assert.match(execute(player, { op: 'balance' }, 0),/parent equivalents/)
    if(id==='ethanol'){
      assert.match(execute(player, { op: 'location', target: 'brain', species: 'Acetaldehyde' }, 0),/Acetaldehyde .* mmol.*limits entry/)
      assert.match(execute(player, { op: 'location', target: 'stomach' }, 0),/wall.*Separate contents/)
      assert.match(execute(player, { op: 'largest', species: 'Acetaldehyde' }, 0),/tissue amounts of acetaldehyde/)
    }
    assert.deepEqual(player.snapshot(),state)
  }
})

test('paired plasma and urinary readings stay on the same study arm and keep their own units',()=>{
  const {tracks}=recordings['vitamins/c.json'] as {tracks:Track[]}
  const [plasma,urine]=tracks
  const expected=structuredClone(tracks)
  const {player,at,depiction}=open('vitamin-c',1,'male')
  for(const j of [0,1])for(const [i,t]of urine.time.entries()){
    player.signal('0-'+j)
    const d=at(t)
    assert.equal(d.at.plasma,plasma.groups[0].series[j].values[plasma.time.indexOf(t)])
    assert.equal(d.at.urine,urine.groups[0].series[j].values[i])
    assert.equal(d.labels.urine?.unit,'µmol/mmol creatinine')
    assert.equal(d.labels.plasma?.unit,'µmol/L')
    const state=depiction.sample(player.current())
    assert.ok(Math.abs(mean('male',state.colorant!.levels)-d.strength.plasma!)<1e-6)
    assert.equal(state.filtration,undefined)
    player.signal('1-'+j)
    assert.deepEqual(at(t).at,d.at)
  }
  assert.deepEqual(tracks,expected)
  assert.throws(()=>pairedTracks([plasma,{...urine,clock:'hours'}]),/Unmatched/)
  assert.throws(()=>pairedTracks([plasma,{...urine,study:'unrelated'}]),/Unmatched/)
  assert.throws(()=>pairedTracks([plasma,{...urine,time:[0,1]}]),/Missing paired timestamp/)
})
function mean(body:Body,levels:Float32Array){
  return levels.reduce((m,c,i)=>m+c*models[body][i].ml/bloodVolume,0)
}

test('every anatomical route can be taken apart, replayed and resumed at the exact saved time on either body',()=>{
  let tracks=0
  for(const {id,tracks:runs}of routes)for(let i=0;i<runs.length;i++){
    tracks++
    for(const body of ['female','male'] as const){
      const {player,depiction,path,run}=open(id,i,body)
      assert.ok(!player.current().chart)
      assert.equal(player.current().source,run.start)
      const times=arrival(body,path)
      assert.equal(times.length,models[body].length)
      assert.ok(times.every(t=>t.t>=0&&Number.isFinite(t.t)&&t.transit>0))
      for(const [site,[a,b]]of Object.entries(depiction.sections)){
        const key=[id,i,body,site].join(' / ')
        player.seek(player.cut.seconds*(a+b)/2)
        player.orbit(.12,-.43,1.2,.05,.09)
        const frame=player.current()
        const saved=player.snapshot()
        const o=depiction.sample(frame)
        assert.ok(o.exposure&&o.colorant,key)
        assert.equal(o.visit?.site,site,key)
        assert.doesNotMatch(o.detail+' '+o.cue,/undefined|NaN|Infinity|null/,key)
        const {levels,gradient,products,productGradient}=o.colorant
        const {strength,labels}=o.exposure
        for(const [values,slopes]of [[levels,gradient],[products,productGradient]]){
          if(!values)continue
          assert.equal(values.length,models[body].length,key)
          assert.ok(values.every((v,i)=>Number.isFinite(v)&&v>=Math.abs(slopes?.[i]??0)),key)
          assert.ok(mean(body,values)<=1.000001,key)
        }
        const parent=strength.plasma??strength.arterial??strength.glucose??strength.lipid??strength.amino
        if(!(labels.arterial&&labels.portal)&&parent!=null)
          assert.ok(Math.abs(mean(body,levels)-parent)<1e-6,key)
        assert.equal(!!o.gut?.oral,ingested(path.route),key)
        player.inspect(site)
        player.orbit(-.7,.1,2)
        const locked=depiction.sample(player.current())
        assert.equal(locked.visit?.locked,true,key)
        assert.deepEqual(locked.exposure?.at,o.exposure.at,key)
        assert.deepEqual(locked.gut,o.gut,key)
        assert.deepEqual(locked.colorant,o.colorant,key)
        assert.match(execute(player, { op: 'replay', target: site, rate: .5 }, 0),/^Replaying/,key)
        assert.equal(player.current().clip?.chapter,site,key)
        assert.equal(player.current().rate,.5,key)
        const snapshot=player.snapshot()
        const copy=session(player.event,snapshot.plan,snapshot)
        assert.deepEqual(copy.snapshot(),snapshot,key)
        copy.restore()
        assert.deepEqual(copy.snapshot(),saved,key)
        player.restore()
        assert.deepEqual(player.snapshot(),saved,key)
        assert.deepEqual(depiction.sample(player.current()).exposure?.at,o.exposure.at,key)
      }
    }
  }
  assert.equal(routes.length,69)
  assert.equal(tracks,85)
})

test('models reproduce every stored sample and measurements are held without inventing data in gaps',()=>{
  let samples=0,missing=0,inputs=0
  for(const {id,tracks}of routes)for(let index=0;index<tracks.length;index++){
    const {run,path,player}=open(id,index)
    const signal=player.current().signal
    const timeline=trace(run,path,id,index)
    let last=0
    for(const [row,t] of run.time.entries()){
      const next=run.time[row+1]??t
      const d=timeline.sample({row,source:t,signal})
      const m=timeline.sample({row,source:(t+next)/2,signal})
      for(const [role,field]of Object.entries(d.labels)){
        const key=role as keyof typeof d.labels
        const value=field.values[row],end=field.values[row+1]
        assert.equal(d.at[key],value,id)
        assert.ok(value==null?d.strength[key]==null:bounded(d.strength[key]!),id)
        if(!m.model||next===t)assert.equal(m.at[key],value,id)
        else if(value==null||end==null)assert.equal(m.at[key],null,id)
        else assert.ok(Math.abs(m.at[key]!-(end+value)/2)<1e-8*Math.max(1,Math.abs(end),Math.abs(value)),id)
        samples++
        if(value==null)missing++
      }
      if(d.release!=null) {
        assert.ok(d.release>=last&&d.release<=1,id)
        last=d.release
      }
    }
    if(path.release) {
      inputs++
      assert.ok(last>0,id)
      assert.throws(()=>trace(run,path,id,index+1),/mismatch/)
    }
  }
  assert.ok(samples>10000&&missing>0,[samples,missing].join(' / '))
  assert.equal(inputs,19)
})

test('non-zero starts and legacy linear saves keep the original source position',()=>{
  for(const id of ['famotidine','lansoprazole','vonoprazan','thc-vaporized','sucrose']){
    const {run,player}=open(id)
    assert.ok(run.start>0)
    player.seek(15)
    const saved=player.snapshot()
    const legacy={...saved,source:saved.source.split('-2-')[0]}
    const copy=session(resolve(id,legacy.plan.selection),legacy.plan,legacy)
    assert.ok(Math.abs(copy.current().source-(run.start+run.horizon)/2)<1e-7)
    assert.throws(()=>session(resolve(id,saved.plan.selection),saved.plan,{...saved,source:saved.source+'a'}),/changed/)
  }
})

test('a preparation starts with its own study arm and keeps matched signals together',()=>{
  for(const [id,key] of [['acarbose','glucose'],['naproxen','score'],['yoghurt','glucose'],['cheese','amino'],
    ['olive-oil','lipid'],['sucrose','glucose']]as const){
    const {player,depiction}=open(id)
    const d=depiction.sample(player.current()).exposure!
    assert.equal(player.current().signal,'0-1',id)
    assert.equal(d.labels[key]?.key,'0-1',id)
    if(d.labels.insulin)assert.equal(d.labels.insulin.key,'1-1')
    player.signal('0-0')
    assert.equal(depiction.sample(player.current()).exposure!.labels[key]?.key,'0-1',id)
  }
  const glucose=open('glucose',2)
  for(let i=0;i<4;i++){
    glucose.player.signal('1-'+i)
    const s=glucose.at(30)
    assert.equal(s.labels.glucose?.key,'0-'+i)
    assert.equal(s.labels.insulin?.key,'1-'+i)
  }
  const m=open('melatonin')
  m.player.signal('0-1')
  assert.match(m.at(15).labels.plasma!.label,/Immediate/)
})

test('the combined course keeps both measured compounds and the separate products selectable',()=>{
  const {player,run,depiction,at}=open('artemether-lumefantrine')
  const first=at(run.horizon*.63)
  assert.equal(first.channel,'primary')
  player.signal('2-0')
  const s=depiction.sample(player.current())
  assert.equal(s.exposure?.channel,'second')
  assert.deepEqual(s.exposure?.at,first.at)
  assert.ok(s.colorant?.products)
  assert.ok(Math.abs(mean('female',s.colorant.levels)-first.strength.second!)<1e-6)
  assert.ok(Math.abs(mean('female',s.colorant.products)-first.strength.secondary!)<1e-6)
  assert.ok(new Set(s.colorant.levels).size>1)
  assert.notDeepEqual(s.colorant.levels,s.colorant.products)
})
