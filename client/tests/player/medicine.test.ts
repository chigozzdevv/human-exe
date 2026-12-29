import { test } from 'node:test'
import assert from 'node:assert/strict'
import { library,find,resolve } from '#events'
import { transports } from '#data'
import { planFor, execute } from '#assistant'
import { session, type Body } from '#player'
import { edgeIndex } from '../../src/simulation/transport.ts'
import { models } from '../../src/simulation/circulation.ts'
import { profile } from '../../src/simulation/medicine/traces.ts'
import type { Selection } from '../../src/simulation/molecular/program.ts'
import { output } from '../../src/viewer/renal/urine.ts'

function open(id:string,body:Body='female'){
  const plan = planFor({ event: id }, body)
  assert.ok(plan,id)
  const player=session(resolve(id),plan)
  const scene=player.event.depiction
  assert.ok(scene?.timing)
  function at(t:number) {
    player.seek(player.cut.seek(t))
    const frame=player.current()
    const sample=scene!.sample(frame)
    assert.ok(sample.medicine)
    return sample.medicine
  }
  return {player,scene,at}
}

test('each archived exposure drives the same connected circulation on both bodies and restores the source clock',()=>{
  const used=new Set<string>()
  for(const {id} of library.values()){
    const e=find(id)
    if(e.kind!=='recorded'||!e.transport)continue
    used.add(e.recording!)
    const a=open(id),b=open(id,'male')
    for(const p of [a,b]){
      assert.ok(!p.player.current().chart)
      assert.equal(p.at(0).renal,Object.hasOwn(p.scene.sections,'kidney'),id)
      const end=p.player.cut.horizon
      for(const [k,i] of Object.keys(p.scene.places).map((k,i)=>[k,i] as const)) {
        const v=p.at(end*(i+1)/(Object.keys(p.scene.places).length+1))
        p.player.inspect(k)
        const observation=p.scene.sample(p.player.current())
        const m=observation.medicine!
        const target:Selection|undefined=Array.isArray(e.molecular)?e.molecular[p.player.event.selection??0]:e.molecular
        const interval=p.scene.clips?.[k]
        const host:Selection|undefined=target&&[target,...target.then??[]].find(anchor=>{
          const [a,b]=p.scene.sections[anchor.at]
          return interval&&interval[0]>a&&interval[1]<b
        })
        const tissue=['neuron','contact','micrograph'].includes(k)
        if(tissue)assert.equal(observation.cortical?.place,k)
        assert.equal(m.site,tissue?'barrier':observation.molecular?.locked?host?.at:k,id+' / '+k)
        assert.deepEqual(m.at,v.at)
        assert.deepEqual(m.levels,v.levels)
        assert.ok(m.levels.every(n=>n>=0 && n<=1))
        assert.ok(!m.products || m.products.every(n=>n>=0 && n<=1))
        assert.doesNotMatch(observation.cue+' '+observation.detail,/NaN|undefined|Infinity/,id+' / '+k)
        const snapshot=p.player.snapshot()
        const copy=session(resolve(id),snapshot.plan,snapshot)
        assert.equal(copy.current().source,p.player.current().source)
        assert.equal(copy.current().view,k)
        p.player.restore()
        assert.deepEqual(p.scene.sample(p.player.current()).medicine,v)
      }
    }
    for(const t of [0,...a.scene.timing!.map(k=>k[1])]){
      const one=a.at(t),two=b.at(t)
      assert.deepEqual(one.at,two.at)
      for(const inlet of ['ra','lv','portal','hepatic']){
        if(inlet!=='ra'&&one.at[inlet==='lv'?'arterial':inlet]==null)continue
        const index=models.female.find(e=>e.from===inlet)!.index
        assert.equal(one.levels[index],two.levels[index])
        assert.equal(one.products?.[index],two.products?.[index])
        assert.equal(one.gradient![index],0)
      }
      assert.ok(Math.abs(one.stamp-t)<1e-6)
    }
  }
  assert.equal(used.size,23)
  assert.deepEqual(used,new Set(Object.keys(transports).filter(k=>k.startsWith('medicines/'))))
})

test('a second molecular chapter reads the same medicine in a different vascular region',()=>{
  for(const body of ['female','male'] as const){
    const {scene,player,at}=open('midazolam',body)
    const {barrier,liver,sinusoid}=scene.sections
    assert.ok(barrier[1]<=liver[0]&&liver[1]<=sinusoid[0])
    const state=at(160),saved=player.snapshot()
    for(const [k,site,region]of [['protein','barrier','brain'],['protein2','sinusoid','liver']]){
      player.inspect(k)
      const sample=scene.sample(player.current())
      assert.equal(sample.medicine!.site,site)
      assert.equal(sample.molecular!.levels[0],state.strength[region])
      assert.ok(sample.detail.includes(Number(state.at[region].toPrecision(4))+' µg/L'))
      player.restore()
      assert.deepEqual(player.snapshot(),saved)
    }
  }
})

test('all oral profiles conserve molar equivalents and agree with the archived endpoints',()=>{
  for(const id of ['omeprazole','losartan','glimepiride','dapagliflozin']){
    const {at,player,scene}=open(id)
    for(const t of [.85,3.71,6.11,7.83,90,693,1440,3000]){
      const medicine=at(t),observation=scene.sample(player.current())
      const swallowed=observation.gut!.oral!
      assert.ok(swallowed)
      if(t<6)assert.equal(medicine.site,'swallow')
      assert.equal(swallowed.solidity,medicine.strength.solid)
      assert.equal(swallowed.capsule,id==='omeprazole')
      assert.equal(observation.gut!.absorption,medicine.strength.absorption)
    }
    const first=at(0)
    for(let i=0;i<=480;i++){
      const m=at(i*60),v=m.at
      const fraction=(v.solid+(v.pellets??0))/first.at.solid
      const d=scene.sample(player.current()).gut!.oral!
      if(id==='omeprazole'){
        assert.ok(d.coating)
        assert.ok(Math.abs(d.solidity+d.coating.pellets-fraction)<1e-7)
        assert.equal(d.coating.dissolved,v.lumen/m.total!)
        assert.ok(d.coating.dissolved+fraction<=1+1e-7)
      }else assert.equal(d.coating,undefined)
      const remaining=fraction+(v.retained+v.urine+v.feces)/m.total!
      assert.ok(Math.abs(remaining-1)<1e-6,id+' / '+i)
      const endpoint=id==='omeprazole'?v.active:id==='losartan'?v['met.venous']:v.venous
      assert.ok(Math.abs(endpoint-player.current().values['0-0']!)<6e-6)
      if(id==='omeprazole')assert.ok(Math.abs(v.acidity+Math.log10(v.acid/1000))<1e-6)
    }
    assert.equal(first.at.arterial,0)
    assert.equal(first.at.venous,0)
    assert.ok(at(3600).at.conversion>0)
  }
})

test('Pulse injection timing, renal rates and integrals remain distinct',()=>{
  const {at,player}=open('furosemide')
  const vena=edgeIndex('ivc','ra'),root=edgeIndex('lv','root')
  assert.equal(at(30).levels[vena],0)
  assert.ok(at(30.1).levels[vena]>0)
  assert.equal(at(30.1).levels[root],0)
  assert.ok(at(46).levels[root]>0)
  const end=at(1830)
  assert.ok(Math.abs(end.at.urineTotal-73.549703)<1e-6)
  assert.ok(Math.abs(end.at.sodiumTotal-.28949133)<1e-7)
  assert.equal(end.at.production,2.474)
  assert.equal(end.at.sodium,19.03)
  assert.match(execute(player, { op: 'inspect', target: 'glomerulus' }, 0),/filtration/i)
  assert.match(execute(player, { op: 'replay', target: 'tubule', rate: .5 }, 0),/replaying/i)
  assert.equal(player.current().clip?.chapter,'tubule')
  assert.equal(player.current().rate,.5)
  assert.equal(open('naloxone').at(329).at.venous,0)
  for(const body of ['female','male']as const){
    const sample=open('phenylephrine',body).at
    const limited=sample(180)
    assert.equal(limited.at.arterial,undefined)
    assert.equal(limited.estimated,true)
    const blood=models[body]
    const delay=(from:string,to:string)=>blood[edgeIndex(from,to)].transit
    const common=delay('ra','rv')+delay('rv','trunk')+delay('la','lv')
    const lungs=['l','r'].map(side=>{
      const to=side+'Lung',bed=side+'Alveoli'
      const seconds=common+delay('trunk',to)+delay(to,bed)+delay(bed,'la')
      const flow=blood[edgeIndex('trunk',to)].flow
      const concentration=(.5*(sample(180-seconds-.25*blood[root].transit).levels[vena]+
        sample(180-seconds-.75*blood[root].transit).levels[vena]))
      return {flow,concentration}
    })
    const mixed=lungs.reduce((v,k)=>v+k.flow*k.concentration,0)/(lungs[0].flow+lungs[1].flow)
    assert.ok(mixed>0&&Math.abs(limited.levels[root]-mixed)<1e-6)
    assert.ok(limited.before!=null)
    assert.equal(sample(limited.before+.1).levels[root],0)
  }
})

test('drainage follows supplied urine rates or the change in cumulative excretion',()=>{
  const water=open('furosemide').at(1830)
  assert.equal(output(water)?.rate,water.strength.production)
  assert.equal(output(water)?.fill,water.strength.urineTotal)
  const sugar=open('dapagliflozin').at(7200)
  assert.equal(output(sugar)?.rate,sugar.strength.glucoseRate)
  assert.equal(output(sugar)?.fill,0)
  const dose=open('losartan')
  const sample=dose.at(7200)
  assert.ok(output(sample)!.rate>0&&output(sample)!.rate<=1)
  assert.equal(output(sample)?.fill,sample.strength.urine)
  assert.equal(output({...sample,urinaryFlux:0})?.rate,0)
  assert.equal(output({...sample,urinaryFlux:undefined}),undefined)
  assert.equal(output(open('naloxone').at(329)),undefined)
})

test('clock and profile guards reject incompatible or damaged recordings',()=>{
  const f=open('losartan')
  const model=resolve('losartan')
  const run=model.model()
  assert.ok(run.track)
  const def=find('losartan')
  assert.ok(def.kind==='recorded' && def.transport)
  assert.throws(()=>profile(run,def.recording!,'omeprazole',def.transport!))
  assert.throws(()=>profile({...run,horizon:27900},def.recording!,'losartan',def.transport!))
  assert.ok(f.at(3600).at.systolic<f.at(3600).control.systolic)
})

test('inhaler measurements distinguish airborne, deposited and circulating material',()=>{
  const {at,player}=open('salbutamol')
  assert.ok(at(32.96).levels.every(n=>!n))
  const cloud=at(33)
  assert.ok(Math.abs(cloud.at['air.mouth']-106.2297)<1e-6)
  assert.equal(cloud.at.mouth,0)
  assert.ok(at(33.02).at.trachea>0)
  assert.equal(at(33.32).at.arterial,0)
  assert.ok(at(34.1).at.arterial>0)
  assert.ok(at(36).at.volume>at(34).at.volume)
  const last=at(330)
  assert.equal(last.at.resistance,1.2755)
  const regions=['mouth','trachea','airwayL','airwayR','alveoliL','alveoliR']
  assert.ok(Math.abs(regions.reduce((v,k)=>v+last.at[k],0)-72.0383)<1e-5)
  for(const k of regions)assert.equal(last.at['air.'+k],0)
  assert.match(execute(player, { op: 'inspect', target: 'alveolus' }, 0),/airborne/i)
  assert.match(execute(player, { op: 'inspect', target: 'binding' }, 0),/7DHI/i)
})

test('kidney targets support inspection and replay without replacing the reference run',()=>{
  const f=open('furosemide')
  const snapshot=f.player.current().source
  assert.match(execute(f.player, { op: 'inspect', target: 'carrier' }, 0),/AlphaFold prediction/i)
  assert.equal(f.player.current().view,'carrier')
  assert.equal(f.player.current().source,snapshot)
  assert.match(execute(f.player, { op: 'replay', target: 'carrier', rate: .5 }, 0),/replaying/i)
  assert.equal(f.player.current().clip?.chapter,'carrier')
  assert.equal(f.player.current().rate,.5)
  for(const [id,key]of [['dapagliflozin','8HEZ'],['empagliflozin','7VSI']]){
    const player=session(resolve(id),planFor({ event: id }, 'female'))
    const initial=player.current()
    assert.match(execute(player, { op: 'inspect', target: 'binding' }, 0),new RegExp('PDB '+key))
    assert.equal(player.current().view,'binding')
    assert.equal(player.current().source,initial.source)
  }
})
