import { test } from 'node:test'
import assert from 'node:assert/strict'
import { find, library, resolve } from '#events'
import { transports } from '#data'
import { readings } from '../../src/simulation/physiology.ts'
import { drive,profile } from '../../src/simulation/medicine/traces.ts'
import { delivery } from '../../src/simulation/delivery.ts'
import { response } from '../../src/simulation/respiration.ts'
import { models } from '../../src/simulation/circulation.ts'
import { allocation, passed, regionalFlow, volumes } from '../../src/simulation/perfusion.ts'
import { recordedBeat, restingOutput, vitals, type Vitals } from '../../src/simulation/vitals.ts'

const near=(a:number,b:number,limit=1e-7)=>assert.ok(Math.abs(a-b)<limit,a+' vs '+b)

test('variable stroke preserves chamber and vessel volumes across a complete beat',()=>{
  for(const body of ['female','male'] as const)for(const stroke of [40,50,80,111.5,137,140]){
    const rate=87,output=stroke*rate/60
    const first=recordedBeat(0,rate,output)
    for(let k=0;k<=128;k++){
      const h=recordedBeat(k/128,rate,output)
      const state={...vitals(0),heart:h}
      const amounts=volumes(body,state)
      near(amounts.reduce((a,b)=>a+b),5000)
      assert.ok(amounts.every(n=>n>0)&&h.volume.every(n=>n>0))
      for(const edge of allocation[body])if(edge.gate>=0)
        near(amounts[edge.index],h.volume[edge.gate]+h.volume[edge.gate+1])
      for(let i=0;i<h.volume.length;i++)
        near(h.volume[i],first.volume[i]+h.passed[(i+7)%8]-h.passed[i])
      for(const i of [0,1,4,5]){
        if(h.flow[i]===0)assert.equal(h.opening[i>3?i-2:i],0)
        if(k===128)near(h.passed[i],stroke)
      }
    }
  }
})

function verify(state:Vitals,litres:number) {
  const {heart}=state
  near(heart.rate*heart.stroke,litres*1000)
  for(const model of [models.female,models.male]) {
    const trunk=model.find(m=>m.from==='lv')!
    near(regionalFlow(trunk,state),litres*1000/60)
    near(passed(trunk,state),state.seconds*restingOutput)
  }
}

test('all recorded cardiac outputs reach the circulation, including exercise and recovery',()=>{
  let drugs=0,profiles=0
  for(const {id,tracks} of library.values()){
    const e=find(id)
    if(e.kind!=='recorded'||!e.recording)continue
    if(e.transport){
      const event=resolve(id),run=event.model()
      assert.ok(run.track)
      const trace=profile(run,e.recording,id,e.transport)
      if(trace.oral)continue
      drugs++
      const pump=drive(trace,event.depiction!.timing!)
      for(const [j,t]of trace.time.entries())verify(pump(trace.sample(t,'female')),trace.series.cardiac.values[j])
    } else if(Object.hasOwn(transports[e.recording]??{},'profiles'))for(const index of tracks.keys()){
      const run=resolve(id,index).model()
      assert.ok(run.track)
      const {profile:p,timing}=readings(run,e.recording,id,index)
      const {rate,output}=p.series
      if(!output)continue
      profiles++
      const sample=response(run,false,p,timing)!
      let total=0
      for(const [j,t] of p.time.entries()){
        const state=sample(t)
        const current=output.values[j]!
        verify(state,current)
        near(state.heart.rate,rate.values[j]!)
        if(state.work){
          if(j)total+=(current+output.values[j-1]!)*1000/120*(t-p.time[j-1])
          near(state.work.muscleMl+state.work.otherMl,total,1e-5)
          near(state.work.output,current*1000/60)
        }
      }
      const mid=p.time.length>>1
      const paused=sample(p.time[mid])
      sample(run.horizon)
      assert.deepEqual(sample(p.time[mid]),paused)
    }
  }
  assert.deepEqual({drugs,profiles},{drugs:19,profiles:11})
})

test('ventilation may stop while recorded output continues through a time change',()=>{
  const drive=delivery([0,40],[80,80],[0,0],[4,8],[[0,0],[.5,10],[1,40]])
  near(drive(40).seconds*restingOutput,2750)
  assert.equal(drive(32).phase,0)
  assert.throws(()=>delivery([0,40],[80,80],[0,0],[4,0]))
  assert.throws(()=>delivery([0,40],[80,80],[0,null],[4,5]))
  assert.throws(()=>drive(-1))
})
