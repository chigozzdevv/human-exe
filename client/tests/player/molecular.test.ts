import { test } from 'node:test'
import assert from 'node:assert/strict'
import { planFor, execute } from '#assistant'
import { find,library,resolve } from '#events'
import { session,type Body } from '#player'
import { compound,protein,residue,scene } from '../../src/simulation/molecular/library.ts'
import { transition,type Selection } from '../../src/simulation/molecular/program.ts'
import { partition } from '../../src/simulation/molecular/partition.ts'

const references:Body[]=['female','male']
function open(id:string,body:Body,selection=0) {
  const event=resolve(id,selection)
  const plan = planFor({ event: id, selection }, body)
  assert.ok(plan&&event.depiction?.clips&&event.previous,id)
  const p=session(event,plan)
  const d=event.depiction
  return {p,d,plan,previous:event.previous(),clips:event.depiction.clips}
}

test('every molecular sequence uses a real host, a pinned structure and its own source clock',t=>{
  let runs=0
  for(const [id,entry] of library){
    const def=find(id)
    if(def.kind==='directed')continue
    assert.ok(def.kind==='recorded'&&def.molecular,id)
    for(const selection of entry.tracks.keys())for(const body of references){
      const {p,plan,d,previous,clips}=open(id,body,selection)
      const key=id+'/'+selection+'/'+body
      assert.equal(d.timing?.[0][0],0,key)
      assert.equal(d.timing?.at(-1)?.[0],1,key)
      for(const [a,b] of Object.values({...d.sections,...clips}))assert.ok(a>=0&&a<b&&b<=1,key)
      const action:Selection=Array.isArray(def.molecular)?def.molecular[selection]:def.molecular
      const hosts=[action,...action.then??[]]
      const stages=hosts.flatMap((host,index)=>{
        const parent=d.sections[host.at]
        const chapter=index?'molecule'+(index+1):'molecule'
        const [a,b]=clips[chapter]
        assert.ok(parent&&a>parent[0]&&b<parent[1],key)
        if(host.at==='sinusoid'||host.at==='tubule'){
          assert.ok(a-parent[0]>.018&&parent[1]-b>.012,key+' needs time at tissue scale')
          for(const [time,entering] of [[a,true],[b,false]] as const){
            p.seek(time*plan.seconds)
            const reading=d.sample(p.current())
            const hostSite=reading.visit??reading.medicine
            assert.ok(hostSite,key)
            assert.equal(hostSite.site,host.at,key)
            assert.ok((reading.molecular?.weight??1)<1e-6,key)
            const phase=hostSite.phase
            const [start,end]=host.at==='tubule'?[.493,.765]:[.437,.647]
            assert.ok(entering?phase>=start:phase<=end,key)
          }
        }
        return [host,...host.next??[]].map(item=>({item,chapter}))
      })
      const initial=d.sample(p.current()),binding=initial.medicine?.binding??initial.binding
      const structures=new Set(stages.map(({item})=>protein(scene(item.scene).structure).id))
      if(binding)structures.add(binding.id)
      assert.ok(structures.size>=2,key+' needs at least two distinct molecular sites')
      for(const [i,{item,chapter}] of stages.entries()){
        const script=scene(item.scene)
        const model=protein(script.structure)
        assert.equal(model.sha256.length,64,key)
        assert.ok(model.trace.flat().length>20&&model.atoms.length>0,key)
        assert.ok(Object.values(entry.refs).includes(script.source),key)
        for(const [j,name]of (script.compounds??[]).entries()){
          const c=compound(name)
          assert.ok(c.atoms.length&&c.sha256.length===64,key)
          for(const n of script.orient?.[j]??[])assert.ok(c.atoms[n],key+' / '+name)
        }
        const place=i?'protein'+(i+1):'protein'
        const [a,b]=clips[place]
        assert.ok((b-a)*plan.seconds>.675,key+' needs time to see '+item.scene)
        p.seek((a+b)*plan.seconds/2)
        const f=p.current(),o=d.sample(f)
        assert.equal(o.molecular?.id,item.scene,key)
        assert.equal(o.molecular?.chapter,chapter,key)
        assert.equal(o.molecular?.weight,1,key)
        assert.equal(o.cue,script.title,key)
        assert.ok(o.molecular.levels.every(x=>x==null||Number.isFinite(x)&&x>=0&&x<=1),key)
        assert.ok(o.detail.includes(script.evidence),key)
        const saved=p.snapshot()
        p.inspect(place)
        assert.equal(d.sample(p.current()).molecular?.id,item.scene,key)
        assert.equal(p.current().source,f.source,key)
        const marker=residue(model,script.omitLigand)
        if(marker)assert.ok(execute(p, { op: 'explain' }, 0).includes(marker.label),key)
        const separation=execute(p, { op: 'distance' }, 0)
        if(marker){
          assert.ok(separation.includes(marker.label),key)
          assert.doesNotMatch(separation,/ Å/,key)
        }else assert.match(separation,/ Å apart/,key)
        assert.ok(execute(p, { op: 'evidence' }, 0).includes(model.id),key)
        const source=execute(p, { op: 'reference' }, 0)
        assert.ok(source.includes(model.id),key)
        if(model.link)assert.match(source,/prediction.*no experimental resolution/)
        else assert.match(source,/Å by (?:electron microscopy|X-ray diffraction)/)
        p.restore()
        assert.deepEqual(p.snapshot(),saved,key)
      }
      const current=d.sample(p.current()).molecular!
      assert.match(execute(p, { op: 'replayMolecular', rate: .5 }, 0),/^Replaying/,key)
      assert.equal(p.current().clip?.chapter,current.chapter,key)
      assert.equal(p.current().rate,.5,key)
      const saved=p.snapshot()
      assert.deepEqual(session(p.event,plan,saved).snapshot(),saved,key)
      const prior=session(previous,plan)
      prior.seek(plan.seconds*.357)
      const before=prior.current()
      prior.inspect(previous.depiction?.guide?'binding':'run')
      const resumed=session(p.event,plan,prior.snapshot())
      resumed.restore()
      assert.ok(Math.abs(resumed.current().source-before.source)<1e-8,key)
      const stale=prior.snapshot()
      stale.source+='-other'
      assert.throws(()=>session(p.event,plan,stale),/changed/,key)
      runs++
    }
  }
  const all=[...library.values()].filter(e=>find(e.id).kind==='recorded')
  assert.equal(runs,references.length*all.reduce((sum,e)=>sum+e.tracks.length,0))
  t.diagnostic(runs+' reference and preparation combinations')
})

test('every preparation on either body can inspect, identify, restore and replay its molecular detail',t=>{
  let runs=0
  for(const [id,entry] of library){
    assert.ok(entry.tracks.length,id)
    for(const selection of entry.tracks.keys())for(const body of references){
      const key=id+'/'+selection+'/'+body
      const event=resolve(id,selection),d=event.depiction
      const plan=planFor({ event: id, selection }, body)
      const player=session(event,plan)
      player.seek(player.cut.seconds*.31)
      const saved=player.snapshot()
      const live=d?.sample(player.current()),m=live?.molecular
      const atPocket=(live?.medicine??live?.visit)?.site==='binding'&&(live?.medicine?.binding??live?.binding)
      const answer=execute(player, { op: 'molecular' }, 0)
      const f=player.current(),state=d?.sample(f)
      const target=event.journey?'receptor':m&&m.weight>.5?m.stage:atPocket?'binding':m?.nearby?.chapter??'molecule'
      if(m&&m.weight>.5)assert.equal(state?.molecular?.id,m.id,key)
      assert.ok(f.inspecting&&answer.length>0,key)
      assert.equal(f.view,target,key)
      assert.equal(f.source,session(event,plan,saved).current().source,key)
      const detail=execute(player, { op: 'explain' }, 0)
      const site=state?.medicine?.binding??state?.binding
      if(state?.molecular&&target!=='binding'){
        assert.equal(state.molecular.weight,1,key)
        assert.match(execute(player, { op: 'evidence' }, 0),/PDB |AlphaFold prediction /,key)
        assert.ok(detail.includes(state.molecular.script.evidence),key)
      }else if(site){
        assert.ok(detail.includes(site.name),key+' '+detail)
      }else assert.match(detail,/A₂A|Caffeine|5MZP/i,key)
      assert.match(execute(player, { op: 'distance' }, 0),/ Å apart|no bound ligand/,key)
      const fresh=session(event,plan,player.snapshot())
      assert.equal(fresh.current().view,target,key)
      execute(fresh, { op: 'restore' }, 0)
      assert.deepEqual(fresh.snapshot(),saved,key)
      assert.match(execute(fresh, { op: 'replayMolecular', rate: .5 }, 0),/^Replaying /,key)
      assert.equal(fresh.current().rate,.5,key)
      const replay=target==='receptor'||target==='binding'?'binding':state!.molecular!.chapter
      assert.equal(fresh.current().clip?.chapter,replay,key)
      runs++
    }
  }
  t.diagnostic(library.size+' events, '+runs+' preparation and body combinations')
})

test('atom inspection uses the active structure and restores source time after rotation and reopening',t=>{
  let count=0
  for(const [id,entry] of library)for(const selection of entry.tracks.keys())for(const body of references){
    const event=resolve(id,selection)
    const plan=planFor({ event: id, selection }, body)
    const p=session(event,plan)
    p.seek(p.cut.seconds*.23)
    const saved=p.snapshot()
    const answer=execute(p, { op: 'atoms' }, 0)
    const f=p.current()
    assert.ok(f.inspecting&&f.pose.atomic,id)
    assert.match(answer,/Å apart|structural landmark/,id)
    assert.equal(f.source,session(event,plan,saved).current().source,id)
    p.orbit(.4,.24,1.2)
    const reopened=session(event,plan,p.snapshot())
    assert.equal(reopened.current().pose.atomic,true)
    assert.equal(reopened.current().pose.zoom,1.2)
    assert.match(execute(reopened, { op: 'distance' }, 0),/Å apart|no bound ligand/,id)
    execute(reopened, { op: 'restore' }, 0)
    assert.deepEqual(reopened.snapshot(),saved)
    count++
  }
  t.diagnostic(count+' atomic views')
  assert.equal(count,292)
})

test('repeated organ visits put the cardiac receptor after the arterial response',()=>{
  for(const body of references){
    const {p,d,plan,clips}=open('norepinephrine',body)
    const [a,b]=clips.molecule2
    assert.ok(a>d.sections.pressure[1]&&a>d.sections.heart[0]&&b<d.sections.heart[1])
    p.seek((a+b)*plan.seconds/2)
    const state=d.sample(p.current())
    assert.equal(state.medicine?.site,'heart')
    assert.equal(state.medicine.from,'pressure')
    assert.equal(state.molecular?.id,'betaAgonist')
    const {p:second,d:depiction,clips:places,plan:schedule}=open('succinylcholine',body)
    second.seek((places.protein[0]+places.protein[1])*schedule.seconds/2)
    const sample=depiction.sample(second.current())
    assert.equal(sample.medicine?.site,'vein')
    assert.match(sample.detail,/Vena cava · Succinylcholine/)
    assert.equal(sample.molecular?.levels[0],sample.medicine.strength.venous)
  }
})

test('named molecules and reactions keep the current body, preparation and source time on return',()=>{
  for(const [id,selection,name,view,expected] of [
    ['ethanol',0,'ADH1B','stage','oxidation'],['ethanol',0,'ALDH2','stage2','aldehyde'],
    ['paracetamol',1,'Thr374','protein','glucuronidation'],['paracetamol',1,'sulfation','stage2','sulfation'],
    ['midazolam',0,'CYP3A4','molecule2','hepaticOxidation'],['midazolam',0,'PDB 5TE8','protein2','hepaticOxidation'],
    ['rice',0,'SGLT1','stage2','sglt'],
    ['beef',0,'first leucine','product','leucinePair'],['beef',0,'second leucine','product2','leucinePair'],
    ['fish',0,'both amino acids','change','branchedPair'],
    ['cold-water',0,'PDB 9ZF0','protein2','cooledPore'],
    ['water',0,'AQP2','stage2','collectingWater'],['melatonin',0,'SULT1A1','stage2','melatoninSulfate'],
    ['ethanol',0,'mitochondria','organelle','aldehyde'],
    ['paracetamol',0,'endoplasmic reticulum','organelle','glucuronidation'],
    ['clarithromycin',0,'smooth ER','organelle','macrolideSite'],
    ['clarithromycin',0,'PDB 1TQN','protein2','macrolide'],
    ['amoxicillin',0,'PDB 9BIS','protein3','renalPeptide'],
    ['azithromycin',0,'protonation','stage3','ionTrapping'],
    ['carbamazepine',0,'3-hydroxylation','stage3','aromaticThree'],
  ] as const){
    for(const body of references){
      const {p,d}=open(id,body,selection)
      p.seek(8)
      const saved=p.snapshot()
      execute(p, { op: 'inspect', target: view }, 0)
      assert.equal(p.current().view,view,name)
      assert.equal(d.sample(p.current()).molecular?.id,expected,name)
      if(view==='organelle'){
        assert.ok(d.sample(p.current()).molecular!.camera<.1,name)
        assert.match(execute(p, { op: 'evidence' }, 0),/cutaway/i)
      }
      if(name==='CYP3A4')assert.match(execute(p, { op: 'distance' }, 0),/SER119.+2\.64 Å/)
      execute(p, { op: 'restore' }, 0)
      assert.deepEqual(p.snapshot(),saved)
      assert.match(execute(p, { op: 'replay', target: view, rate: .5 }, 0),/^Replaying/,name)
      assert.equal(p.current().clip?.chapter,view,name)
      assert.equal(p.current().rate,.5,name)
      execute(p, { op: 'restore' }, 0)
      assert.deepEqual(p.snapshot(),saved)
    }
  }
})

test('the bond comparison follows the active step and leaves the two free structures unbound',()=>{
  for(const id of ['ethanol','paracetamol','thc-oral','midazolam']){
    for(const body of references){
      const {p,d,clips,plan}=open(id,body)
      const edits=Object.entries(clips).filter(([tag])=>tag.startsWith('change'))
      assert.ok(edits.length,id)
      for(const [key,[a,b]] of edits){
        p.seek(plan.seconds*.5*(a+b))
        const saved=p.snapshot()
        const original=d.sample(p.current()).molecular
        assert.equal(original?.change,key)
        assert.ok(original?.pair!=null&&original.free==null)
        assert.match(d.sample(p.current()).cue,/→/)
        assert.match(execute(p, { op: 'distance' }, 0),/no physical meaning/)
        const message=execute(p, { op: 'inspect', target: key }, 0)
        assert.match(message,/→.*bond changes/)
        assert.equal(p.current().view,key)
        const result=d.sample(p.current()).molecular
        assert.equal(result?.id,original?.id)
        assert.ok(result?.pair!=null&&result.free==null)
        assert.match(execute(p, { op: 'distance' }, 0),/no physical meaning/)
        execute(p, { op: 'restore' }, 0)
        assert.deepEqual(p.snapshot(),saved)
      }
    }
  }
})

test('free molecules cannot be queried as though their distance to an enzyme had been measured',()=>{
  for(const event of ['ethanol','paracetamol','rice']){
    const {p}=open(event,'female')
    execute(p, { op: 'inspect', target: 'product' }, 0)
    assert.match(execute(p, { op: 'distance' }, 0),/shown separately/)
    assert.match(execute(p, { op: 'evidence' }, 0),/PubChem CID/)
  }
})

test('a continuous molecular chapter preserves its scale through the handover between structures',()=>{
  for(const ids of [['oxidation','aldehyde'],['unloaded','oxygenated'],['sodiumPump','potassiumPump']]){
    const steps=ids.map(id=>({id,script:scene(id)}))
    for(let i=0;i<=100;i++){
      const p=.5+i*.01
      const frame=transition(steps,p)
      assert.equal(frame.weight,1)
      if(frame.overlap){
        assert.notEqual(frame.id,frame.overlap.id)
        assert.ok(frame.overlap.weight<=.5)
        if(steps[0].script.comparison)assert.ok(Math.abs(frame.camera-frame.overlap.phase)<1e-8)
      }
    }
    const mid=transition(steps,1)
    assert.equal(mid.overlap?.weight,.5)
    assert.equal(transition(steps,0).weight,0)
    assert.equal(transition(steps,2).weight,0)
    assert.equal(transition(steps,0,true).weight,1)
  }
})

test('charged compounds retain their formal charges and the hydroxylated metabolite preserves its stereochemistry',()=>{
  for(const [id,total] of [['acetate',-1],['sodium',1],['chloride',-1],['pralidoxime',1],['metronidazole',0]] as const){
    const {atoms,charges}=compound(id)
    assert.ok(charges?.length)
    assert.equal(charges.reduce((sum,[i,n])=>{assert.ok(atoms[i]);return sum+n},0),total)
  }
  const parent=compound('clarithromycin'),product=compound('hydroxyclarithromycin')
  assert.ok('cid'in product&&product.cid===13921565)
  const n=parent.atoms.length
  assert.equal(product.atoms.length,n+1)
  assert.equal(product.atoms[n][0],'O')
  function adjacent(i:number){return product.bonds.flatMap(([a,b])=>a===i?[b]:b===i?[a]:[])}
  const symbol=(i:number)=>product.atoms[i][0]
  const carbon=adjacent(n).find(i=>symbol(i)==='C')!
  const neighbors=adjacent(carbon)
  const h=neighbors.find(i=>symbol(i)==='H')!
  const [methyl,ring]=neighbors.filter(i=>symbol(i)==='C').sort((a,b)=>adjacent(b).filter(i=>symbol(i)==='H').length-adjacent(a).filter(i=>symbol(i)==='H').length)
  assert.equal(adjacent(methyl).filter(i=>symbol(i)==='H').length,3)
  function axis(i:number){return product.atoms[i].slice(1).map((x,k)=>Number(x)-Number(product.atoms[h][k+1]))}
  const [x,y,z]=axis(n),[a,b,c]=axis(ring),[u,v,w]=axis(methyl)
  assert.ok(x*(b*w-c*v)+y*(c*u-a*w)+z*(a*v-b*u)<0)
})

test('each directed preparation can return from microscopy without moving its peak',()=>{
  for(const [id] of library)if(resolve(id).journey)for(const body of references){
    const plan = planFor({ event: id }, body)
    const event=resolve(id)
    const p=session(event,plan!)
    const cut=p.cut.intervals.find(i=>i.id==='cell')!
    p.seek(cut.start*.04+cut.end*.96)
    const frame=p.current()
    assert.equal(event.journey!.place!(frame),'micrograph')
    const mark=p.snapshot()
    assert.match(execute(p, { op: 'inspect', target: 'micrograph' }, 0),/4 nm per pixel/)
    assert.equal(p.current().source,frame.source)
    assert.equal(p.current().view,'micrograph')
    p.restore()
    assert.deepEqual(p.snapshot(),mark)
    assert.match(execute(p, { op: 'replay', target: 'micrograph', rate: .5 }, 0),/^Replaying/)
    assert.equal(p.current().clip!.chapter,'micrograph')
    assert.equal(p.current().rate,.5)
    p.restore()
    assert.deepEqual(p.snapshot(),mark)
  }
})

test('both atlases keep the micrograph inside its own cellular visit and restore the run',()=>{
  const types=new Map<string,Set<string>>()
  for(const [id,e] of library)for(const arm of e.tracks.keys()){
    if(!resolve(id,arm).depiction?.places.micrograph)continue
    for(const body of references) {
      const {p,plan,d,clips,previous}=open(id,body,arm)
      const {barrier,binding}=d.sections
      const key=[body,id,arm].join('/')
      assert.ok(clips.neuron[0]>barrier[0]&&clips.micrograph[1]<=barrier[1]+1e-9,key)
      assert.ok(Math.abs(clips.micrograph[1]-(binding??clips.molecule2??clips.molecule)[0])<1e-8||
        Math.abs(clips.micrograph[1]-clips.molecule[0])<1e-8,key)
      p.seek(plan.seconds*.27)
      const original=p.snapshot(),time=p.current().source
      const surface=execute(p, { op: 'inspect', target: 'neuron' }, 0)
      assert.match(surface,/H01/,key)
      assert.equal(p.current().view,'neuron',key)
      assert.equal(p.current().source,time,key)
      p.restore()
      assert.ok(execute(p, { op: 'inspect', target: 'micrograph' }, 0).includes('4 nm per pixel'),key)
      assert.equal(p.current().source,time,key)
      const o=d.sample(p.current())
      assert.equal(o.cortical?.place,'micrograph',key)
      assert.match(execute(p, { op: 'evidence' }, 0),/separate reference/,key)
      const target=o.cortical!.target
      const list=types.get(target)??new Set<string>()
      list.add(id)
      types.set(target,list)
      assert.equal(!!clips.contact,target!=='neuron',key)
      p.restore()
      assert.deepEqual(p.snapshot(),original,key)
      if(target!=='neuron'){
        const value=execute(p, { op: 'inspect', target: 'contact' }, 0)
        assert.ok(value.includes(target==='excitatory'?'excitatory':'inhibitory'),key)
        assert.equal(p.current().view,'contact',key)
        p.restore()
      }
      assert.match(execute(p, { op: 'replay', target: 'micrograph', rate: .5 }, 0),/^Replaying/,key)
      assert.equal(p.current().clip?.chapter,'micrograph',key)
      assert.equal(p.current().rate,.5,key)
      p.restore()
      assert.deepEqual(p.snapshot(),original,key)
      const [a,b]=clips.micrograph
      p.seek((.1*a+.9*b)*plan.seconds)
      const current=d.sample(p.current())
      assert.equal(current.cortical?.place,'micrograph',key)
      assert.equal((current.medicine??current.visit)?.site,'barrier',key)
      const old=session(previous,plan)
      old.seek(plan.seconds*.661)
      const upgraded=session(p.event,plan,old.snapshot())
      assert.ok(Math.abs(upgraded.current().source-old.current().source)<1e-6,key)
    }
  }
  assert.deepEqual([...types].map(([key,ids])=>[key,ids.size]).sort(),[
    ['excitatory',2],['inhibitory',5],['neuron',11],['terminal',2],
  ])
})

test('alcohol keeps the aldehyde and acetate steps distinct across replay and inspection',()=>{
  for(const body of references){
    const {p,d}=open('ethanol',body)
    p.seek(12)
    for(const [name,stage,target]of [['Ethanol','oxidation','substrate'],['Acetaldehyde','oxidation','product'],['Acetate','aldehyde','product2']]){
      const time=p.current().source
      execute(p, { op: 'inspect', target }, 0)
      const state=d.sample(p.current())
      assert.equal(state.cue,name)
      assert.equal(state.molecular?.id,stage)
      assert.equal(p.current().source,time)
      p.restore()
    }
    const text=execute(p, { op: 'inspect', target: 'protein3' }, 0)
    assert.match(text,/6IRA/)
    assert.match(text,/no bound ethanol position/)
    assert.equal(p.current().view,'protein3')
    const cerebral=d.sample(p.current())
    assert.equal(cerebral.molecular?.script.structure,'6IRA')
    assert.equal(cerebral.molecular?.script.cortical,'excitatory')
    assert.equal(cerebral.molecular?.id,'excitation')
    assert.equal(cerebral.visit?.site,'barrier')
    assert.equal(protein('6IRA').count,0)
    const adh=protein('1HSZ')
    assert.equal(adh.contacts.filter(([i])=>adh.atoms[i][0]==='ZN').length,3)
    assert.equal(compound('acetaldehyde').bonds.filter(b=>b[2]===2).length,1)
  }
})

test('hemoglobin assemblies preserve all four hemes and the resolved oxygen and iron geometry',()=>{
  for(const [id,oxygen] of [['2DN1',8],['2DN2',0]] as const){
    const {atoms,names,trace,coordination}=protein(id)
    assert.equal(atoms.filter(([el])=>el==='FE').length,4)
    assert.equal(names.filter(name=>name.includes('.OXY')).length,oxygen)
    assert.ok(trace.flat().length>=560)
    assert.ok(coordination)
    assert.equal(coordination.length,oxygen?2:1)
    for(const [a,b,d] of coordination){
      assert.ok([a,b].some(i=>atoms[i][0]==='FE'))
      const target=names[atoms[a][0]==='FE'?b:a]
      const distance=target.endsWith('HIS87.NE2')?oxygen?2.071:2.196:1.817
      assert.ok(Math.abs(d-distance)<.001)
      assert.match(target,/HIS87\.NE2$|OXY143\.O1$/)
    }
  }
  assert.equal(protein('1HSZ').coordination?.length,3)
  assert.equal(protein('9DMH').names.filter(name=>name.endsWith('.N1')).filter(name=>name.includes('.ACH')).length,2)
})

test('both paracetamol arms conserve the modeled input and only partition cleared parent',()=>{
  for(const body of references)for(const arm of [0,1]){
    const {p,d}=open('paracetamol',body,arm)
    let last=0
    for(const time of p.current().run.time!){
      p.seek(p.cut.seek(time))
      const o=d.sample(p.current())
      const b=o.exposure?.disposition
      assert.ok(b&&o.molecular)
      assert.ok(Math.abs(b.pending+b.central+b.peripheral+b.cleared-1)<3e-8)
      assert.ok(b.cleared>=last)
      const shares=partition(o.molecular.script,b)!
      assert.ok(Math.abs(shares.reduce((sum,x)=>sum+x.fraction,0)-b.cleared)<1e-8)
      const products=o.exposure?.products
      assert.ok(products)
      const {forming,central,peripheral,removed,unchanged}=products
      assert.ok(Math.abs(b.cleared-forming-central-peripheral-removed-unchanged)<3e-8)
      assert.equal(products.rows.length,shares.length)
      for(const part of products.rows){
        const fraction=shares.find(s=>s.route===part.route)!.fraction
        assert.ok(Math.abs(part.central+part.peripheral+part.forming+part.removed-fraction)<1e-8)
        assert.ok([part.central,part.peripheral,part.forming,part.removed,part.level].every(y=>y>=0&&y<=1))
      }
      assert.ok(o.colorant?.products)
      assert.equal(o.colorant.products.some(x=>x>0),central>0)
      if(time===1){
        const reference=arm?[.032221607,.015194191,.000959076]:[.088944142,.028675634,.003437035]
        assert.ok(Math.abs(central-reference.reduce((a,b)=>a+b))<1e-8)
      }
      last=b.cleared
    }
    assert.ok(last>.8&&last<1)
    assert.match(execute(p, { op: 'balance' }, 0),/Earlier doses are excluded/)
    assert.match(execute(p, { op: 'allocation' }, 0),/separate cohort/)
    assert.match(execute(p, { op: 'products' }, 0),/Glucuronide.*Sulfate.*Cysteine and mercapturate/)
    assert.match(execute(p, { op: 'clearance' }, 0),/neither measured urine recovery/)
    assert.match(execute(p, { op: 'method' }, 0),/intravenous dose/)
    assert.match(execute(p, { op: 'inspect', target: 'product3' }, 0),/no free NAPQI concentration/)
    assert.equal(d.sample(p.current()).molecular?.free,'napqi')
    assert.match(execute(p, { op: 'atoms' }, 0),/CYS437.*HEM500.*2\.00 Å.*metal coordination/)
    assert.equal(d.sample(p.current()).molecular?.id,'bioactivation')
    assert.match(execute(p, { op: 'inspect', target: 'protein4' }, 0),/spontaneously/)
    const state=d.sample(p.current())
    const oxidation=state.exposure?.products?.rows.find(r=>r.route==='Oxidation')!
    assert.deepEqual(state.molecular?.levels,[oxidation.fraction])
    assert.match(execute(p, { op: 'inspect', target: 'protein5' }, 0),/A peptidase/)
    assert.deepEqual(d.sample(p.current()).molecular?.levels,[oxidation.level])
    assert.match(execute(p, { op: 'inspect', target: 'change6' }, 0),/C–N added/)
    assert.equal(d.sample(p.current()).molecular?.pair,1)
    assert.match(execute(p, { op: 'inspect', target: 'protein6' }, 0),/inward-facing human MRP4/)
    assert.equal(d.sample(p.current()).molecular?.id,'conjugate-efflux')
    assert.match(execute(p, { op: 'inspect', target: 'product5' }, 0),/cysteine/)
    assert.equal(d.sample(p.current()).molecular?.free,'apap-cys')
    assert.deepEqual(Object.keys(d.sections).slice(-5),['kidney','glomerulus','tubule','ureter','bladder'])
  }
})

test('a recorded binding site stays addressable alongside metabolism and transport',t=>{
  let visits=0
  for(const [id,entry] of library)for(const selection of entry.tracks.keys())for(const body of references){
    const event=resolve(id,selection),d=event.depiction
    if(!d?.sections.binding||!d.clips?.protein)continue
    const p=session(event,planFor({ event: id, selection }, body))
    p.seek(4)
    const start=p.snapshot()
    const state=d.sample(p.current())
    const target=state.medicine?.binding??state.binding
    assert.ok(target,id)
    execute(p, { op: 'inspect', target: 'binding' }, 0)
    assert.equal(p.current().view,'binding',id)
    assert.equal(d.sample(p.current()).molecular!.weight,0,id)
    assert.ok(execute(p, { op: 'atoms' }, 0).includes(target.id),id)
    assert.equal(p.current().view,'binding',id)
    assert.ok(execute(p, { op: 'reference' }, 0).includes(target.id),id)
    execute(p, { op: 'restore' }, 0)
    assert.deepEqual(p.snapshot(),start,id)
    const [a,b]=d.clips.protein
    p.seek(p.cut.seconds*(a+b)/2)
    const specimen=d.sample(p.current()).molecular!
    assert.equal(specimen.weight,1)
    execute(p, { op: 'atoms' }, 0)
    assert.equal(p.current().view,specimen.protein,id)
    assert.equal(d.sample(p.current()).molecular?.id,specimen.id,id)
    visits++
  }
  t.diagnostic(visits+' paired structure views')
  assert.ok(visits>=14)
})

test('two sugar products are individually inspectable and have their own paired replay',()=>{
  for(const [id,seq,stage,first,second] of [
    ['milk',1,'lactase','galactose','glucose'],['yoghurt',0,'lactase','galactose','glucose'],
    ['rice',0,'maltase','alpha-glucose','glucose'],['sucrose',0,'sucrase','alpha-glucose','fructose'],
  ] as const)for(const body of references){
    const {p,d}=open(id,body,seq)
    const entry=p.snapshot()
    const message=execute(p, { op: 'inspect', target: 'change' }, 0)
    assert.match(message,/→.+\+.+water/i)
    const pair=d.sample(p.current()).molecular!
    assert.equal(pair.id,stage)
    assert.equal(pair.pair,0)
    assert.equal(pair.free,undefined)
    assert.match(execute(p, { op: 'distance' }, 0),/no physical meaning/)
    for(const [name,target] of [[first,'product'],[second,'product2']]){
      execute(p, { op: 'inspect', target }, 0)
      const state=d.sample(p.current()).molecular!
      assert.equal(state.id,stage)
      assert.equal(state.free,name)
      assert.equal(state.pair,undefined)
    }
    execute(p, { op: 'restore' }, 0)
    assert.deepEqual(p.snapshot(),entry)
    assert.match(execute(p, { op: 'replay', target: 'change', rate: .5 }, 0),/^Replaying /)
    assert.ok(p.current().clip?.chapter.startsWith('change'))
  }
})

test('the active glucose study arm drives the molecular reading without dropping the brain section',()=>{
  for(const body of references){
    const {p,d}=open('glucose',body,2)
    p.seek(13)
    for(let i=0;i<4;i++){
      p.signal('1-'+i)
      const answer=execute(p, { op: 'inspect', target: 'protein' }, 0)
      assert.ok(answer.includes('Group '+(i+1)),answer)
      execute(p, { op: 'restore' }, 0)
    }
    const {p:model,d:script}=open('glucose',body,0)
    execute(model, { op: 'inspect', target: 'protein3' }, 0)
    assert.equal(script.sample(model.current()).molecular?.id,'glucoseKinase')
    execute(model, { op: 'inspect', target: 'neuron' }, 0)
    assert.equal(script.sample(model.current()).cortical?.place,'neuron')
    execute(model, { op: 'inspect', target: 'binding' }, 0)
    assert.equal(model.current().view,'binding')
    assert.deepEqual(d.sample(p.current()).exposure?.labels.glucose?.key,'0-3')
  }
})

test('nicotine reaches both receptor subtypes and a liver comparison without inventing cotinine measurements',()=>{
  const products=[...library].filter(([,entry])=>entry.category==='Nicotine products')
  assert.equal(products.length,3)
  for(const [id,entry]of products){
    for(const selection of entry.tracks.keys())for(const body of references){
      const {p,d,clips}=open(id,body,selection)
      const initial=p.snapshot()
      execute(p, { op: 'inspect', target: 'protein' }, 0)
      assert.equal(d.sample(p.current()).molecular?.script.structure,'5KXI')
      p.restore()
      assert.deepEqual(p.snapshot(),initial)
      execute(p, { op: 'inspect', target: 'binding' }, 0)
      assert.equal(d.sample(p.current()).binding?.id,'9LH9')
      p.restore()
      p.inspect('sinusoid')
      const liver=d.sample(p.current())
      assert.match(liver.detail,/no measured local product/)
      assert.equal(liver.exposure?.formation,null)
      p.restore()
      assert.ok(clips.change[0]>clips.protein[1])
      execute(p, { op: 'inspect', target: 'product' }, 0)
      const reaction=d.sample(p.current())
      assert.equal(reaction.molecular?.free,'cotinine')
      assert.equal(reaction.molecular?.script.structure,'4EJJ')
      assert.match(reaction.detail,/multiple reactions/)
      assert.equal(reaction.exposure?.labels.product,undefined)
    }
  }
})

test('two inhibitors share transport states without borrowing a urine signal from another run',()=>{
  for(const body of references)for(const id of ['dapagliflozin','empagliflozin']){
    const {p,d}=open(id,body)
    const recorded=id==='dapagliflozin'
    p.seek(p.cut.seconds*.43)
    const snapshot=p.snapshot()
    for(const [stage,code]of [[recorded?'protein2':'protein','9KKQ'],[recorded?'protein3':'protein2','9KMN']]){
      execute(p, { op: 'inspect', target: stage }, 0)
      const o=d.sample(p.current())
      assert.equal(o.molecular?.script.structure,code)
      assert.equal(o.molecular.levels.length,recorded?3:1)
      assert.equal(o.detail.includes('Glucose passed into urine'),recorded)
      p.restore()
      assert.deepEqual(p.snapshot(),snapshot)
    }
  }
})

test('ACE inhibition keeps the two products of peptide hydrolysis distinct from the drug',()=>{
  for(const id of ['lisinopril','enalapril'])for(const body of references){
    const {p,d}=open(id,body)
    const saved=p.snapshot()
    const activated=id==='enalapril'
    assert.match(execute(p, { op: 'inspect', target: activated?'change2':'change' }, 0),/Angiotensin II.*Histidyl-leucine.*C–N/)
    for(const [name,target] of [['angiotensin-i',activated?'substrate2':'substrate'],['angiotensin-ii',activated?'product2':'product'],['his-leu',activated?'product3':'product2']]){
      execute(p, { op: 'inspect', target }, 0)
      assert.equal(d.sample(p.current()).molecular?.free,name)
      assert.match(execute(p, { op: 'evidence' }, 0),/6I3F residues .*modeled terminal oxygen/)
    }
    p.restore()
    assert.deepEqual(p.snapshot(),saved)
  }
})

test('the histamine receptor depends on the tissue and both stomach recordings keep their own signal',()=>{
  for(const body of references){
    for(const id of ['famotidine','vonoprazan'])for(const selection of [0,1]){
      const {p,d}=open(id,body,selection)
      for(const [key,site,structure]of [['protein','gland','8POK'],['protein2','binding','6JXH']]){
        execute(p, { op: 'inspect', target: key }, 0)
        const o=d.sample(p.current())
        assert.equal(o.visit?.site,site)
        assert.equal(o.molecular?.script.structure,structure)
        assert.ok(o.molecular?.levels.every(n=>n==null||Number.isFinite(n)))
      }
    }
    const {p,d}=open('fexofenadine',body)
    execute(p, { op: 'inspect', target: 'protein2' }, 0)
    assert.equal(d.sample(p.current()).molecular?.script.structure,'8X63')
  }
})

test('the vascular and cardiac receptor views have separate visits and a clear route back to the heart',()=>{
  for(const body of references){
    const {p,d,plan,clips}=open('epinephrine',body)
    const [start,end]=d.sections.binding
    const pressure=d.sections.pressure
    assert.ok(pressure[1]<start&&clips.protein[1]<pressure[1]&&clips.protein2[0]>start)
    p.seek((pressure[1]+start)*.5*plan.seconds)
    assert.equal(d.sample(p.current()).medicine?.site,'heart')
    p.seek((start+(end-start)*.21)*plan.seconds)
    const signal=d.sample(p.current())
    assert.equal(signal.medicine?.binding?.id,'7BTS')
    assert.equal(signal.medicine?.site,'binding')
    assert.equal(signal.molecular?.weight,0)
    execute(p, { op: 'inspect', target: 'protein' }, 0)
    assert.equal(d.sample(p.current()).medicine?.site,'pressure')
    execute(p, { op: 'inspect', target: 'binding' }, 0)
    assert.equal(d.sample(p.current()).medicine?.site,'binding')
  }
})

test('both morphine conjugates begin with the same parent and use the liver blood signal',()=>{
  for(const body of references){
    const {p,d}=open('morphine',body)
    p.seek(p.cut.seconds*.68)
    const saved=p.snapshot()
    for(const [tag,target,change] of [['M3G','product','change'],['M6G','product2','change2']]){
      execute(p, { op: 'inspect', target: change }, 0)
      const o=d.sample(p.current())
      assert.equal(o.medicine?.site,'sinusoid')
      assert.deepEqual(o.molecular?.script.compounds,['morphine',tag.toLowerCase()])
      assert.deepEqual(o.molecular?.levels,[o.medicine?.strength.liver])
      assert.equal(o.molecular?.pair,0)
      p.restore()
      assert.deepEqual(p.snapshot(),saved)
      execute(p, { op: 'replay', target, rate: .5 }, 0)
      const active=p.current().clip!
      assert.equal(p.current().rate,.5)
      assert.equal(active.chapter,target)
      p.restore()
    }
  }
})
