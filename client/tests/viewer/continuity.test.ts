import test from 'node:test'
import assert from 'node:assert/strict'
import { planFor } from '#assistant'
import { library,find,resolve } from '#events'
import { session } from '#player'
import { protein,scene,type Scene } from '../../src/simulation/molecular/library.ts'
import { proteinSpace } from '../../src/viewer/molecular/fold.ts'
import { detail } from '../../src/viewer/medicine/camera.ts'
import { magnification } from '../../src/viewer/molecular/scale.ts'
import { curvature,midplane } from '../../src/viewer/molecular/boundary.ts'
import { transition } from '../../src/simulation/molecular/program.ts'
import scripts from '../../../data/parameters/molecular/scenes.json' with {type:'json'}

test('every structural view approaches its focus monotonically and returns to its own surroundings',()=>{
  const media=new Set<Scene['environment']>()
  for(const id of Object.keys(scripts)){
    const {structure,environment,vicinity}=scene(id)
    const target=protein(structure)
    const broad=proteinSpace(target).radius*2.56
    media.add(environment)
    if(environment==='membrane')assert.ok(target.membrane,id)
    if(vicinity==='endplate'||vicinity==='synapse'||vicinity==='brush')
      assert.ok(['extracellular','membrane'].includes(environment),id)
    if(vicinity==='muscle')assert.equal(environment,'cytosol')
    for(const aspect of [.47,1.6])for(const local of [true,false]){
      let last=Infinity
      for(let i=0;i<=320;i++){
        const step=magnification(environment,i/320,broad,aspect,local)
        assert.ok(step.span>=broad-1e-8&&Number.isFinite(step.span),id)
        assert.ok(i<160?step.span<=last+1e-6:step.span>=last-1e-6,id+' '+i)
        if(i===160)assert.equal(step.contact,1)
        last=step.span
      }
      const start=magnification(environment,0,broad,aspect,local)
      assert.ok(Math.abs(last-start.span)<1e-6,id)
    }
  }
  assert.equal(media.size,9)
})

test('the two halves of a conformer pair never reset to tissue scale mid-comparison',()=>{
  for(const pair of [['unloaded','oxygenated'],['sodiumPump','potassiumPump']]){
    const sequence=pair.map(id=>({id,script:scene(id)}))
    for(let i=0;i<=80;i++){
      const step=transition(sequence,.92+i*.002)
      assert.ok(step.overlap)
      assert.ok(Math.abs(step.camera-step.overlap.phase)<1e-9)
      assert.ok(step.local&&step.overlap.local)
      assert.equal(magnification(step.script.environment,step.camera,99,1.51,step.local).span,99)
    }
  }
})

test('the registered host, focus and sample clock survive reverse seeks across both atlases',()=>{
  let references=0,chapters=0,events=0
  for(const [id,item] of library){
    const def=find(id)
    events++
    for(const seq of item.tracks.keys())for(const body of ['female','male'] as const){
      const event=resolve(id,seq)
      const plan=planFor({ event: id, selection: seq }, body)
      const player=session(event,plan)
      references++
      if(def.kind==='directed'){
        const pocket=player.cut.intervals.find(s=>s.id==='receptor')!
        const peak=player.cut.frame(pocket.start).minutes
        assert.ok(Number.isFinite(peak))
        for(const t of [pocket.start,pocket.end,pocket.start]){
          player.seek(t)
          assert.equal(player.current().source,peak)
        }
        continue
      }
      assert.ok(def.kind==='recorded'&&def.molecular&&event.depiction?.clips,id)
      const config=Array.isArray(def.molecular)?def.molecular[seq]:def.molecular
      for(const [index,w]of [config,...config.then??[]].entries()){
        const key=index?'molecule'+(index+1):'molecule'
        const [a,b]=event.depiction.clips[key]
        const sample=(u:number)=>{
          player.seek((a+(b-a)*u)*plan.seconds)
          const frame=player.current()
          const reading=event.depiction!.sample(frame)
          const m=reading.molecular!
          const visit=reading.medicine??reading.visit
          const lens=detail(visit)
          if(lens)assert.equal(lens.weight,1,id+' '+body+' '+key+' entered before '+lens.site+' settled')
          assert.equal(m.host,w.at,id+' '+key)
          assert.ok(m.hostZoom>=1&&m.hostZoom<=4.8&&m.transit>=0&&m.transit<=1,id)
          return [m.id,m.transit,m.weight,m.hostZoom,m.camera,frame.source] as const
        }
        const steps=[0,.01,.064,.27,.495,.75,.939,.991,1]
        const trace=steps.map(sample)
        assert.equal(trace[0][2],0)
        assert.equal(trace.at(-1)![2],0)
        assert.equal(trace[4][2],1)
        assert.deepEqual(steps.reverse().map(sample),trace.reverse(),id)
        chapters++
      }
    }
  }
  assert.equal(events,117)
  assert.equal(references,292)
  assert.ok(chapters>references)
})

test('the curved bilayer meets the brush border continuously at the active tip',()=>{
  for(const tip of [curvature('brush'),curvature('vesicle'),0]){
    assert.ok(Math.abs(midplane(0,0,tip))<1e-6)
    for(let i=-400;i<=400;i++){
      const height=midplane(i,0,tip)
      assert.ok(Math.abs(height-midplane(i+.01,0,tip))<.025)
    }
  }
})
