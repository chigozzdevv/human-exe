import { test } from 'node:test'
import assert from 'node:assert/strict'
import { reply,interpret } from '#assistant'
import { library,resolve } from '#events'
import { session,type Body } from '#player'
import { compound } from '../../src/simulation/molecular/library.ts'
import { chemicalSource,molarMass,moleculesPerFl,sampleText,volumeSampler } from '../../src/simulation/molecular/solution.ts'
import { specimenLayout } from '../../src/viewer/molecular/solution.ts'
import type { Vector3 } from 'three'

function open(id:string,body:Body='female',selection=0){
  const {plan}=interpret(id,body,selection)
  assert.ok(plan,id)
  return session(resolve(id,selection),plan)
}

test('one femtolitre uses SI amount of substance and the mass of the complete reference structure',()=>{
  const a=compound('paracetamol')
  for(const [name,mass]of Object.entries({vasopressin:1084.239,liraglutide:3751.262,paracetamol:151.165,glucose:180.156,sodium:22.99})){
    assert.ok(Math.abs(molarMass(compound(name))-mass)<.001,name)
  }
  assert.match(chemicalSource(compound('liraglutide')),/9Z2G.*2 modeled terminal oxygens/)
  assert.ok(Math.abs(moleculesPerFl(compound('ethanol'),'mmol/L')-602214.076)<1e-8)
  assert.ok(Math.abs(moleculesPerFl(a,'mg/L')*151.165-moleculesPerFl(a,'mmol/L'))<1e-8)
  assert.ok(Math.abs(moleculesPerFl(a,'mg/dL')-moleculesPerFl(a,'mg/L')*10)<1e-8)
  assert.equal(moleculesPerFl(a,'µg/mL'),moleculesPerFl(a,'mg/L'))
  assert.equal(moleculesPerFl(a,'µg/L'),moleculesPerFl(a,'ng/mL'))
  for(const unit of ['mU/L','%','pH','mmol','ppm','fraction','ng/mL/min','constructor'])assert.throws(()=>moleculesPerFl(a,unit))
  const p=open('paracetamol'),v=p.sampler!
  const missing=v.read('0-0',{'0-0':null},0)
  assert.equal(missing.count,null)
  assert.match(sampleText(missing),/missing value/)
  assert.throws(()=>volumeSampler({madeUp:'glucose'},p.event.signals,p.current().run))
})

test('a fixed volume per signal survives time travel, body selection and saved sessions',t=>{
  const events=new Set<string>(),preparations=new Set<string>()
  let fields=0,regional=0,empty=0
  for(const [id,entry] of library)for(const selection of entry.tracks.keys())for(const body of ['female','male'] as const){
    const p=open(id,body,selection)
    if(!p.sampler)continue
    events.add(id)
    preparations.add([id,selection].join('/'))
    const {plan}=p.snapshot()
    for(const field of p.sampler.fields){
      const label=[id,selection,body,field.key].join('/')
      fields++
      if(field.blood)regional++
      p.sample(field.key)
      const fl=p.current().volume!.fl
      assert.ok(fl>0&&Number.isFinite(fl),label)
      const peak=fl*field.peak()
      if(!peak)empty++
      else assert.ok(peak>=8&&peak<=78,label)
      for(const fraction of [0,.013,.214,.5,.73,.912,1]){
        p.seek(plan.seconds*fraction)
        const f=p.current(),v=f.volume!
        assert.equal(v.model,field.model,label)
        assert.equal(v.fl,fl,label)
        const original=field.blood?p.event.depiction?.sample(f).medicine?.at[field.key.slice(7)]:f.values[field.key]
        assert.ok(original===v.value||original!=null&&v.value!=null&&Math.abs(original-v.value)<1e-9,label)
        if(v.value!=null){
          assert.ok(v.count!=null&&v.count>=0&&v.count<=78,label)
          assert.equal(v.count,Math.round(v.density!*fl),label)
        }else assert.equal(v.count,null)
      }
      const save=p.snapshot()
      const copy=session(p.event,plan,save)
      assert.deepEqual(copy.snapshot(),save,label)
      assert.equal(copy.current().volume?.key,field.key,label)
      copy.play(0)
      assert.equal(copy.current().volume?.key,field.key,label)
      p.restore()
      assert.equal(p.current().volume,undefined,label)
    }
  }
  assert.ok(events.size>=83&&preparations.size>=86&&fields>=998&&regional>690)
  t.diagnostic(JSON.stringify({events:events.size,preparations:preparations.size,fields,regional,empty}))
})

test('distinct samples, an isolated structure and the original journey each keep their own meaning',()=>{
  const p=open('ethanol')
  p.seek(7)
  const saved=p.snapshot()
  assert.match(reply(p,'How many molecules of acetaldehyde are in my liver?',0),/^Liver acetaldehyde/)
  assert.equal(p.marked,false)
  assert.match(reply(p,'Show me a sample of ethanol in the brain',0),/^Brain ethanol/)
  assert.equal(p.current().volume?.name,'ethanol')
  assert.match(reply(p,'Show me the closest atoms',0),/No protein contact/)
  assert.match(reply(p,'What do the colors mean?',0),/red oxygen/)
  assert.match(reply(p,'Show one molecule of acetaldehyde',0),/Acetaldehyde.*PubChem/)
  assert.equal(p.current().volume,undefined)
  const still=p.snapshot()
  assert.equal(session(p.event,still.plan,still).current().solute?.name,'acetaldehyde')
  assert.match(reply(p,'Replay the liver acetaldehyde sample at half speed',0),/0.5×/)
  assert.equal(p.current().rate,.5)
  assert.equal(p.current().volume?.label,'Liver acetaldehyde')
  p.reference('male')
  assert.equal(p.current().volume?.label,'Liver acetaldehyde')
  reply(p,'Go back',0)
  assert.deepEqual(p.snapshot(),saved)
  assert.match(reply(p,'Show a sample of morphine',0),/Available samples/)
  assert.deepEqual(p.snapshot(),saved)
  assert.throws(()=>p.sample('constructor'))
  assert.throws(()=>p.sample('constructor',true))
  assert.throws(()=>p.replay('solute-morphine',1,0))
  const wrong={...still,position:{...still.position,clip:{...still.position.clip!,chapter:'sample-constructor'}}}
  assert.throws(()=>session(p.event,still.plan,wrong))
})

test('chemical identity stays distinct from the measured analyte and a plotted relative change',()=>{
  const meal=open('rice')
  assert.match(reply(meal,'Show me a molecular sample',0),/no absolute concentration/)
  assert.match(reply(meal,'Show me one molecule of glucose',0),/Glucose.*PubChem/)
  assert.equal(meal.current().solute?.name,'glucose')
  const water=open('water')
  assert.match(reply(water,'Show me one molecule',0),/^Water/)
  assert.match(reply(water,'How many molecules?',0),/no concentration for Water/)
  assert.match(reply(water,'Show me a sample of sodium',0),/ions per cubic micrometre/)
  const p=open('furosemide')
  reply(p,'Show a molecular sample',0)
  assert.equal(p.current().volume?.name,'furosemide')
  assert.match(reply(p,'Show a sample of sodium in the left kidney tubule',0),/^Left kidney tubule/)
  assert.equal(p.current().volume?.name,'sodium')
  const caffeine=open('coffee')
  assert.match(reply(caffeine,'Show a molecular sample',0),/0 molecules/)
  caffeine.seek(16)
  assert.ok(caffeine.current().volume!.count!>1)
  caffeine.inspect('receptor')
  assert.ok(!caffeine.current().volume)
})

test('magnified solutes stay separate and their motion is deterministic on scrub',()=>{
  const positions=(time:number)=>{
    const sites:Vector3[]=[]
    specimenLayout(96,time,(i,p,q)=>{
      assert.ok(Math.abs(q.length()-1)<1e-8)
      assert.ok(sites.every(v=>p.distanceTo(v)>8.26))
      sites[i]=p.clone()
    })
    return sites
  }
  const prior=positions(13)
  for(let t=0;t<=120;t+=1.79)positions(t)
  assert.deepEqual(positions(13),prior)
  assert.throws(()=>specimenLayout(97,0,()=>{}))
})

test('every preparation has an explorable chemical structure even without a concentration curve',()=>{
  for(const [id,entry]of library)for(const selection of entry.tracks.keys())for(const body of ['female','male'] as const){
    const p=open(id,body,selection),before=p.snapshot(),list=p.event.specimens
    assert.ok(list?.length,id)
    for(const {name}of list){
      p.sample(name,true)
      assert.equal(p.current().solute?.name,name)
      assert.equal(p.current().volume,undefined)
      p.restore()
    }
    assert.deepEqual(p.snapshot(),before)
  }
})

test('breathing preserves bound oxygen, chloride exchange and the enzyme that releases carbon dioxide',()=>{
  for(const id of ['breath','altitude'])for(const body of ['female','male'] as const){
    const p=open(id,body),original=p.snapshot()
    for(const [key,code] of [['oxygen loading','2DN1'],['reverse chloride shift','7TY7'],['carbonic anhydrase','3D92']]){
      reply(p,'Show me '+key,0)
      const scene=p.event.depiction!.sample(p.current()).molecular
      assert.equal(scene?.script.structure,code)
      assert.ok(!p.current().solute)
      if(code==='2DN1')assert.equal(scene.script.compounds,undefined)
      p.restore()
    }
    assert.match(reply(p,'Show me one molecule of oxygen',0),/PubChem CID 977/)
    p.restore()
    assert.deepEqual(p.snapshot(),original)
  }
})

test('a metabolic product at a named enzyme follows its own measured field',()=>{
  for(const body of ['female','male'] as const){
    const p=open('dapagliflozin',body)
    p.seek(12)
    reply(p,'Show me UGT1A9',0)
    const view=p.event.depiction!.sample(p.current())
    assert.match(view.detail,/Liver vessels · Dapagliflozin .*Liver vessels · D3G/)
    reply(p,'Show me a sample of D3G in the liver',0)
    assert.equal(p.current().volume?.value,view.medicine!.at['met.liver'])
    assert.notEqual(p.current().volume?.value,view.medicine!.at.liver)
  }
})
