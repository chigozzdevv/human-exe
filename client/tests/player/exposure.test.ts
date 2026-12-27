import { test } from 'node:test'
import assert from 'node:assert/strict'
import { library,find,resolve } from '#events'
import { session,type Body } from '#player'
import { interpret,reply } from '#assistant'
import { trace } from '../../src/simulation/exposure/signals.ts'
import { arrival } from '../../src/simulation/exposure/distribution.ts'
import { models } from '../../src/simulation/circulation.ts'
import { ingested } from '../../src/simulation/exposure/path.ts'

function open(id:string,index=0,body:Body='female'){
  const def=find(id)
  assert.ok(def.kind==='recorded'&&def.pathway)
  const path=Array.isArray(def.pathway)?def.pathway[index]:def.pathway
  const event=resolve(id,index)
  const {plan}=interpret(id,body,index)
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
        assert.ok(o.colorant.levels.every(bounded),key)
        assert.ok(o.colorant.products?.every(bounded)??true,key)
        assert.equal(!!o.gut?.oral,ingested(path.route),key)
        player.inspect(site)
        player.orbit(-.7,.1,2)
        const locked=depiction.sample(player.current())
        assert.equal(locked.visit?.locked,true,key)
        assert.deepEqual(locked.exposure?.at,o.exposure.at,key)
        assert.deepEqual(locked.gut,o.gut,key)
        assert.deepEqual(locked.colorant,o.colorant,key)
        assert.match(reply(player,'Replay the '+depiction.places[site]+' at half speed',0),/^Replaying/,key)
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
  assert.equal(tracks,81)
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
    const copy=session(resolve(id),legacy.plan,legacy)
    assert.ok(Math.abs(copy.current().source-(run.start+run.horizon)/2)<1e-7)
    assert.throws(()=>session(resolve(id),saved.plan,{...saved,source:saved.source+'a'}),/changed/)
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
  assert.ok(s.colorant?.levels.every(v=>Math.abs(v-first.strength.second!)<1e-6))
  assert.ok(s.colorant?.products?.every(v=>Math.abs(v-first.strength.secondary!)<1e-6))
})
