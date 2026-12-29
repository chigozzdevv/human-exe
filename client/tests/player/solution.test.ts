import { test } from 'node:test'
import assert from 'node:assert/strict'
import { planFor, execute } from '#assistant'
import { library,resolve } from '#events'
import { session,type Body } from '#player'
import { protein,compound,correspondence } from '../../src/simulation/molecular/library.ts'
import { chemicalFormula } from '../../src/simulation/molecular/composition.ts'
import { chemicalSource,molarMass,moleculesPerFl,sampleText,volumeSampler } from '../../src/simulation/molecular/solution.ts'
import { specimenLayout } from '../../src/viewer/molecular/solution.ts'
import type { Vector3 } from 'three'

function open(id:string,body:Body='female',selection=0){
  const plan = planFor({ event: id, selection }, body)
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
      const sample=p.current().volume!
      const fl=sample.fl
      assert.equal(sample.aqueous,!field.key.startsWith('region.air.'),label)
      if(sample.value!=null)assert.equal(sampleText(sample).includes('water molecules'),sample.aqueous,label)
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
  assert.ok(events.size>=86&&preparations.size>=89&&fields>=1004&&regional>690)
  t.diagnostic(JSON.stringify({events:events.size,preparations:preparations.size,fields,regional,empty}))
})

test('distinct samples, an isolated structure and the original journey each keep their own meaning',()=>{
  const p=open('ethanol')
  p.seek(7)
  const saved=p.snapshot()
  assert.match(execute(p, { op: 'count', target: '4-0' }, 0),/^Liver acetaldehyde/)
  assert.equal(p.marked,false)
  assert.match(execute(p, { op: 'sample', target: '1-0' }, 0),/^Brain ethanol/)
  assert.equal(p.current().volume?.name,'ethanol')
  assert.match(execute(p, { op: 'atoms' }, 0),/No protein contact/)
  assert.match(execute(p, { op: 'colors' }, 0),/red oxygen/)
  assert.match(execute(p, { op: 'single', target: 'acetaldehyde' }, 0),/Acetaldehyde.*PubChem/)
  assert.equal(p.current().volume,undefined)
  const still=p.snapshot()
  assert.equal(session(p.event,still.plan,still).current().solute?.name,'acetaldehyde')
  assert.match(execute(p, { op: 'replaySample', target: '4-0', rate: .5 }, 0),/0.5×/)
  assert.equal(p.current().rate,.5)
  assert.equal(p.current().volume?.label,'Liver acetaldehyde')
  p.reference('male')
  assert.equal(p.current().volume?.label,'Liver acetaldehyde')
  execute(p, { op: 'restore' }, 0)
  assert.deepEqual(p.snapshot(),saved)
  assert.match(execute(p, { op: 'sample', target: 'morphine' }, 0),/Available samples/)
  assert.deepEqual(p.snapshot(),saved)
  assert.throws(()=>p.sample('constructor'))
  assert.throws(()=>p.sample('constructor',true))
  assert.throws(()=>p.replay('solute-morphine',1,0))
  const wrong={...still,position:{...still.position,clip:{...still.position.clip!,chapter:'sample-constructor'}}}
  assert.throws(()=>session(p.event,still.plan,wrong))
})

test('chemical identity stays distinct from the measured analyte and a plotted relative change',()=>{
  const meal=open('rice')
  assert.match(execute(meal, { op: 'sample' }, 0),/no absolute concentration/)
  assert.match(execute(meal, { op: 'single', target: 'glucose' }, 0),/Glucose.*PubChem/)
  assert.equal(meal.current().solute?.name,'glucose')
  const water=open('water')
  assert.match(execute(water, { op: 'single' }, 0),/^Water/)
  assert.match(execute(water, { op: 'count' }, 0),/no concentration for Water/)
  assert.match(execute(water, { op: 'sample', target: '2-0' }, 0),/ions per cubic micrometre/)
  const p=open('furosemide')
  execute(p, { op: 'sample' }, 0)
  assert.equal(p.current().volume?.name,'furosemide')
  assert.match(execute(p, { op: 'sample', target: 'region.tubuleL' }, 0),/^Left kidney tubule/)
  assert.equal(p.current().volume?.name,'sodium')
  const caffeine=open('coffee')
  assert.match(execute(caffeine, { op: 'sample' }, 0),/0 molecules/)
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
    for(const [key,code] of [['protein2','2DN1'],['protein3','7TY7'],['protein4','3D92']]){
      execute(p, { op: 'inspect', target: key }, 0)
      const scene=p.event.depiction!.sample(p.current()).molecular
      assert.equal(scene?.script.structure,code)
      assert.ok(!p.current().solute)
      if(code==='2DN1')assert.equal(scene.script.compounds,undefined)
      p.restore()
    }
    assert.match(execute(p, { op: 'single', target: 'oxygen' }, 0),/PubChem CID 977/)
    p.restore()
    assert.deepEqual(p.snapshot(),original)
  }
})

test('a metabolic product at a named enzyme follows its own measured field',()=>{
  for(const body of ['female','male'] as const){
    const p=open('dapagliflozin',body)
    p.seek(12)
    execute(p, { op: 'inspect', target: 'protein' }, 0)
    const view=p.event.depiction!.sample(p.current())
    assert.match(view.detail,/Liver vessels · Dapagliflozin .*Liver vessels · D3G/)
    execute(p, { op: 'sample', target: 'region.met.liver' }, 0)
    assert.equal(p.current().volume?.value,view.medicine!.at['met.liver'])
    assert.notEqual(p.current().volume?.value,view.medicine!.at.liver)
  }
})
test('modeled peptide extensions retain the molecular formula and every atom is linked',()=>{
  for(const [key,formula,atoms,kept] of [
    ['semaglutide','C187H291N45O59',291,236],
    ['tirzepatide','C225H348N48O68',341,246],
    ['insulin','C257H383N65O77S6',405,405],
  ] as const){
    const p=compound(key)
    assert.ok('pdb'in p)
    assert.equal(chemicalFormula(p),formula)
    assert.equal(p.atoms.length,atoms)
    assert.equal(p.modeled?.from??p.atoms.length,kept)
    const graph=p.atoms.map(()=>new Set<number>())
    const distance=(i:number,j:number)=>Math.hypot(...[1,2,3].map(k=>+p.atoms[i][k]-+p.atoms[j][k]))
    for(const [i,j]of p.bonds){
      assert.ok(distance(i,j)>.9&&distance(i,j)<2.2)
      graph[i].add(j)
      graph[j].add(i)
    }
    const found=new Set([0])
    for(const i of found)for(const j of graph[i])found.add(j)
    assert.equal(found.size,p.atoms.length)
    for(let i=kept;i<atoms;i++)for(let j=0;j<i;j++){
      if(graph[i].has(j)||[...graph[i]].some(n=>graph[n].has(j)))continue
      assert.ok(distance(i,j)>2.399,'Extension collision in '+key)
    }
    for(const body of ['female','male']as const){
      const player=open(key==='insulin'?'regular-human-insulin':key,body)
      player.seek(7)
      const before=player.snapshot()
      execute(player, { op: 'sample' }, 0)
      assert.equal(player.current().volume?.name,key)
      if(key==='insulin')assert.match(execute(player, { op: 'calculation' }, 0),/6 pmol\/L/)
      execute(player, { op: 'single' }, 0)
      assert.equal(player.current().solute?.name,key)
      assert.ok(execute(player, { op: 'formula' }, 0).includes(formula))
      if(p.modeled)assert.match(execute(player, { op: 'evidence' }, 0),/modeled lipid extension/)
      execute(player, { op: 'restore' }, 0)
      assert.deepEqual(player.snapshot(),before)
    }
  }
  assert.equal(chemicalFormula(compound('sodium')),'Na+')
  assert.equal(moleculesPerFl(compound('insulin'),'mU/L'),6*moleculesPerFl(compound('insulin'),'pmol/L'))
  assert.throws(()=>moleculesPerFl(compound('semaglutide'),'mU/L'))
})

test('sample requests distinguish organ, vessel, side and chemical across both references',()=>{
  for(const body of ['female','male'] as const){
    const player=open('ethanol',body)
    player.seek(.35*player.cut.seconds)
    for(const [sought,key]of [
      ['ethanol in the hepatic vein','17-0'],['ethanol in the liver','2-0'],
      ['ethanol in the cerebral veins','18-0'],['ethanol in the brain','1-0'],
      ['ethanol in the kidney vein','19-0'],['acetaldehyde in the pulmonary vein','29-0'],
      ['acetaldehyde in the portal vein','30-0'],['acetaldehyde in the hepatic vein','25-0'],
    ]){
      execute(player, { op: 'sample', target: key }, 0)
      assert.equal(player.current().volume?.key,key,sought)
    }
    const renal=open('furosemide',body)
    renal.seek(.51*renal.cut.seconds)
    for(const [side,id] of [['left','L'],['right','R']]){
      execute(renal, { op: 'sample', target: side === 'left' ? 'region.tubuleL' : 'region.tubuleR' }, 0)
      assert.equal(renal.current().volume?.key,'region.tubule'+id)
    }
    assert.match(execute(renal, { op: 'sample', target: 'brainstem' }, 0),/available samples/i)
    assert.equal(renal.current().volume?.key,'region.tubuleR')
  }
})

test('a contextual sample stays on its linked substance and compartment',()=>{
  for(const body of ['female','male']as const){
    const p=open('ethanol',body)
    p.seek(9)
    const original=p.snapshot()
    for(const [chapter,key] of [['protein2','4-0'],['protein3','1-0'],['protein','2-0']]){
      execute(p, { op: 'inspect', target: chapter }, 0)
      const value=p.current().values[key]
      execute(p, { op: 'sample', local: true }, 0)
      assert.equal(p.current().volume?.key,key)
      assert.equal(p.current().volume?.value,value)
      execute(p, { op: 'restore' }, 0)
      assert.deepEqual(p.snapshot(),original)
    }
    execute(p, { op: 'inspect', target: 'protein2' }, 0)
    assert.match(execute(p, { op: 'count', target: '4-0', local: true }, 0),/Liver acetaldehyde/)
    assert.equal(p.current().volume,undefined)
    execute(p, { op: 'replaySample', target: '4-0', local: true, rate: .5 }, 0)
    assert.equal(p.current().volume?.key,'4-0')
    assert.equal(p.current().rate,.5)
    const d=open('dapagliflozin',body)
    d.seek(12)
    execute(d, { op: 'inspect', target: 'protein' }, 0)
    execute(d, { op: 'sample', target: 'region.met.liver', local: true }, 0)
    assert.equal(d.current().volume?.key,'region.met.liver')
    const a=open('paracetamol',body)
    a.seek(5)
    execute(a, { op: 'inspect', target: 'product3' }, 0)
    assert.match(execute(a, { op: 'sample', local: true }, 0),/no concentration for NAPQI/)
    assert.equal(a.current().volume,undefined)
    execute(a, { op: 'single', local: true }, 0)
    assert.equal(a.current().solute?.name,'napqi')
    assert.match(execute(a, { op: 'formula' }, 0),/C8H7NO2/)
  }
})
test('a deposited component keeps its coordinates and cannot be used to infer a chemical formula or a count',()=>{
  const unique=new Set<string>()
  const linked=new Set<string>()
  for(const [id,entry]of library)for(const i of entry.tracks.keys())for(const body of ['female','male']as const){
    const p=open(id,body,i)
    const list=p.event.specimens!
    const available=new Set(list.filter(s=>s.model.deposit).map(s=>s.name))
    assert.ok(list.some(({model})=>model.deposit?.chemical),id+' '+i+' '+body)
    const signals=p.event.depiction?.bindingSignals
    const views=Object.keys(p.event.views).filter(key=>/^(protein\d*|binding|receptor|adenosine|cyp)$/.test(key))
    for(const view of views)for(const key of view==='binding'&&signals?.size?new Set([p.current().signal,...signals.keys()]):[p.current().signal]){
      p.signal(key)
      const guide=p.event.depiction?.guide?.(body)
      if(guide&&!Object.hasOwn(guide.places,view))continue
      p.inspect(view)
      const answer=execute(p, { op: 'bound' }, 0)
      const pose=p.current().solute
      if(!pose){p.restore();continue}
      const {model,name}=pose,deposit=model.deposit!
      assert.ok(answer.includes('PDB '+deposit.source))
      assert.ok(available.has(name)||unique.has(name))
      available.delete(name)
      if(name.startsWith('component-')){
        const ref=protein(name.slice(10))
        assert.deepEqual(model.atoms,ref.atoms.slice(0,ref.count))
      }
      assert.ok(model.bonds.every(([a,b])=>a<model.atoms.length&&b<model.atoms.length))
      assert.throws(()=>chemicalFormula(model))
      assert.throws(()=>moleculesPerFl(model,'mol/L'))
      assert.match(execute(p, { op: 'formula' }, 0),/may omit atoms/)
      unique.add(name)
      const response=execute(p, { op: 'free' }, 0)
      if(deposit.chemical){
        linked.add(name)
        assert.equal(p.current().solute?.name,deposit.chemical)
        assert.equal(p.current().clip?.deposit,name)
        execute(p, { op: 'bound' }, 0)
        assert.equal(p.current().solute?.name,name)
      }else{
        assert.match(response,/no matching/)
        assert.equal(p.current().solute?.name,name)
      }
      p.restore()
    }
    assert.deepEqual([...available],[],id+' '+i+' '+body)
  }
  assert.ok(unique.size>=136)
  assert.ok(linked.size>=134)
})

test('the selected enzyme stays paired with its cofactor after saving and reopening',()=>{
  for(const body of ['female','male']as const){
    const p=open('ethanol',body)
    p.seek(5)
    const before=p.snapshot()
    execute(p, { op: 'inspect', target: 'protein2' }, 0)
    assert.match(execute(p, { op: 'bound' }, 0),/Magnesium and NAD⁺.*coordination/)
    execute(p, { op: 'free' }, 0)
    const snap=p.snapshot()
    const restored=session(p.event,snap.plan,snap)
    assert.equal(restored.current().solute?.name,'nad')
    assert.match(execute(restored, { op: 'bound' }, 0),/PDB 1O00/)
    restored.restore()
    assert.deepEqual(restored.snapshot(),before)
    const bad=structuredClone(snap)
    bad.position.clip!.deposit='component-2QMJ'
    assert.throws(()=>session(p.event,snap.plan,bad))
  }
})

test('an intact inhibitor, rearranged oligosaccharide and empty enzyme stay distinct',()=>{
  for(const body of ['female','male']as const){
    const p=open('acarbose',body)
    p.inspect('binding')
    assert.match(execute(p, { op: 'bound' }, 0),/Acarbose-derived oligosaccharide.*1B2Y/)
    assert.match(execute(p, { op: 'free' }, 0),/no matching/)
    p.inspect('protein')
    assert.match(execute(p, { op: 'bound' }, 0),/α-Acarbose.*2QMJ/)
    assert.match(execute(p, { op: 'free' }, 0),/α-Acarbose · PDB 2QMJ/)
    assert.equal(p.current().solute?.name,'acarbose')
    p.inspect('protein2')
    assert.match(execute(p, { op: 'bound' }, 0),/No deposited/)
    assert.equal(p.current().solute,undefined)
  }
})
test('carrier and channel structures distinguish the resolved chemical from the event input',()=>{
  for(const body of ['female','male']as const){
    for(const [id,target,key] of [
      ['rice','protein4','beta-fluoroglucose'],['olive-oil','protein5','oleate'],
      ['butter','protein5','palmitate'],['cold-water','protein4','calcium'],
      ['ciprofloxacin','protein3','ketoglutarate'],['cefuroxime-axetil','protein3','ketoglutarate'],
    ]){
      const p=open(id,body)
      execute(p, { op: 'inspect', target }, 0)
      execute(p, { op: 'bound' }, 0)
      assert.equal(p.current().solute?.model.deposit?.chemical,key,id+' '+target+' '+body)
      execute(p, { op: 'free' }, 0)
      assert.equal(p.current().solute?.name,key)
    }
  }
})
test('metal coordination stays distinct from covalent bonds and an unspecified net charge',()=>{
  const heme=compound('heme')
  const fe=heme.atoms.findIndex(a=>a[0]==='FE')
  assert.equal(chemicalFormula(heme),'C34H32FeN4O4')
  assert.ok(heme.unspecifiedCharge)
  assert.equal(heme.coordination?.length,4)
  for(const [a,b]of heme.coordination!){
    assert.deepEqual([heme.atoms[a][0],heme.atoms[b][0]],['FE','N'])
  }
  assert.ok(!heme.bonds.some(([a,b])=>a===fe||b===fe))
  assert.equal(chemicalFormula(compound('ala-phe')),'C12H16N2O3')
  for(const body of ['female','male']as const){
    const p=open('coffee',body)
    p.inspect('cyp')
    assert.match(execute(p, { op: 'bound' }, 0),/Heme.*2HI4/)
    assert.match(execute(p, { op: 'free' }, 0),/metal coordination/)
    assert.match(execute(p, { op: 'formula' }, 0),/net charge unspecified/)
  }
})
test('fat digestion keeps the retained glyceride coordinates through two hydrolysis steps and reaches the lacteal',()=>{
  for(const [id,acid,tri,di,mono,formulas] of [
    ['butter','palmitate','tripalmitin','dipalmitin','monopalmitin',['C51H98O6','C35H68O5','C19H38O4']],
    ['olive-oil','oleate','triolein','diolein','monoolein',['C57H104O6','C39H72O5','C21H40O4']],
  ]as const){
    assert.deepEqual([tri,di,mono].map(k=>chemicalFormula(compound(k))),formulas)
    for(const [parent,product] of [[tri,di],[di,mono]]){
      const map=correspondence(parent,acid+'+'+product)
      const before=compound(parent),after=compound(product)
      const retained=map.filter(([,side])=>side===1)
      assert.equal(retained.length,after.atoms.filter(([k])=>k!=='H').length)
      for(const [i,,j]of retained)assert.deepEqual(before.atoms[i],after.atoms[j])
    }
    for(const body of ['female','male']as const){
      const p=open(id,body)
      for(const [name,key] of [['protein','1N8S'],['protein2','1N8S'],['protein3','6VP0'],['protein4','6E7K']]){
        execute(p, { op: 'inspect', target: name }, 0)
        const current=p.event.depiction?.sample(p.current()).molecular
        assert.equal(current?.script.structure,key,name)
        if(key==='6VP0'){
          execute(p, { op: 'bound' }, 0)
          assert.equal(p.current().solute?.model.deposit?.chemical,'oleoyl-coa')
        }
        p.restore()
      }
      assert.equal(p.sampler,undefined)
    }
  }
})
