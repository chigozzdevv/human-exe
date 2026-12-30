import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { OrthographicCamera, Quaternion, Triangle, Vector3 } from 'three'
import { directed } from '#events'
import { session, type Body } from '#player'
import { execute } from '#assistant'
import { bloodVolume, models } from '../../src/simulation/circulation.ts'
import { drinkCue, drinkDetail, drinkTransport } from '../../src/simulation/drink/transport.ts'
import { edgeIndex } from '../../src/simulation/transport.ts'
import { prepare } from '../../src/viewer/atlas/assets.ts'
import { unpack } from '../../src/viewer/gut/format.ts'
import { detailPackets,markers,proximity,tributaries } from '../../src/viewer/flow/markers.ts'
import { vitals } from '../../src/simulation/vitals.ts'
import { peristalsis } from '../../src/viewer/gut/swallow.ts'
import { intestinalPhase } from '../../src/player/transit.ts'
import { uptake } from '../../src/viewer/gut/return.ts'
import { front, digestiveTrace, intestinalTrace } from '../../src/viewer/gut/trace.ts'
import { gastric } from '../../src/viewer/gut/pour.ts'
import { surface } from '../../scripts/alignment/surface.ts'
import { circulationView,passageLight } from '../../src/viewer/flow/course.ts'
import { guided } from '../../src/viewer/atlas/passage.ts'
import { frameCamera } from '../../src/viewer/atlas/journey.ts'
import { landmarks } from '../../src/viewer/flow/tracer.ts'
import { receptorFrame } from '../../src/viewer/micro/lipid.ts'
import { demethylation,ringJunction } from '../../src/viewer/flow/receptor.ts'
import { closeup } from '../../src/viewer/flow/windows.ts'
import structures from '../../../data/parameters/receptor.json' with { type:'json' }

const coffee = directed('coffee')
const scaffold=unpack(Uint8Array.from(gunzipSync(readFileSync('assets/tract.bin.gz'))).buffer)

const plan=(body:Body='female',halfLife=5)=>({event:'coffee',route:'oral',body,horizon:480,seconds:30,halfLife})
const near=(x:number,y:number,tolerance=1e-5)=>assert.ok(Math.abs(x-y)<tolerance,x+' ≠ '+y)

for(const body of ['female','male'] as const) {
  test(body+' digestive markers stay in place while inspecting, changing edit and restoring', async()=>{
    const id='anatomy-'+body
    const a=await prepare(Uint8Array.from(gunzipSync(readFileSync('assets/'+id+'.bin.gz'))).buffer,id,scaffold)
    const sample=(p:ReturnType<typeof session>)=>{
      const f=p.current(), s=drinkTransport(f)
      const points:number[][]=[]
      digestiveTrace(a.digestive!,s,(q,size,alpha,region)=>{
        assert.ok(size>0&&alpha>0&&alpha<=1)
        assert.ok(region!=null&&Number.isInteger(region)&&region>=0&&region<=3)
        points.push([...q.toArray(),size,alpha,region])
      })
      assert.equal(points.length,125)
      const regions=['esophagus','stomach','small_intestine'].map(key=>points.filter(x=>a.bounds.get(key)!.containsPoint(new Vector3(...x))).length)
      return {points,regions,values:f.values}
    }
    try {
      const p=session(coffee,{...plan(body),focus:'brain'})
      const longer=session(coffee,{...plan(body),focus:'gut',seconds:70})
      p.seek(.5)
      const duringSip=sample(p)
      p.inspect('body')
      assert.deepEqual(sample(p),duringSip)
      p.restore()
      p.seek(p.cut.seek(17.5/60))
      near(p.current().minutes*60,17.5)
      const held=sample(p)
      p.inspect('body')
      p.orbit(.4,.1,2)
      assert.deepEqual(sample(p),held)
      p.restore()
      assert.deepEqual(sample(p),held)
      longer.jump(p.current().minutes)
      assert.deepEqual(sample(longer),held)
    } finally {a.dispose()}
  })

  test(body+' swallow and portal route stay registered on both atlas resolutions',async()=>{
    for (const id of ['overview-'+body,'anatomy-'+body]) {
      const buffer=Uint8Array.from(gunzipSync(readFileSync('assets/'+id+'.bin.gz'))).buffer
      const a=await prepare(buffer,id,scaffold)
      try {
        const {swallow,reservoir,intestine,villus}=landmarks(a)
        assert.ok(a.bounds.get('tongue')!.containsPoint(swallow.getPoint(0)))
        assert.ok(a.bounds.get('stomach')!.containsPoint(swallow.getPoint(1)))
        const tube=a.bounds.get('esophagus')!.clone().union(a.bounds.get('stomach')!)
        for(const v of swallow.points) assert.ok(tube.containsPoint(v))
        near(reservoir.getPoint(0).distanceTo(swallow.getPoint(1)),0)
        near(reservoir.getPoint(1).distanceTo(intestine.getPoint(0)),0)
        assert.ok(a.bounds.get('small_intestine')!.containsPoint(intestine.getPoint(1)))
        near(villus.outer.distanceTo(villus.returnSite.p),villus.returnSite.radius)
        const edges = a.vessels!.branches
        const at = (name:string) => edges.find(e=>e.from===name)!.stations[0].p
        near(villus.returnSite.p.distanceTo(at('gut')),0)
        assert.ok(a.bounds.get('heart')!.containsPoint(at('lv')))
        assert.ok(a.bounds.get('liver')!.containsPoint(at('liver')))
        assert.ok(a.bounds.get('brain')!.containsPoint(at('lBrain')))
        assert.equal(edges.find(e=>e.from==='gut')!.to,'portal')
        assert.equal(edges.find(e=>e.from==='portal')!.to,'liver')
        const base={center:at('gut'),span:1,yaw:0,pitch:0,shift:0}
        const player=session(coffee,{...plan(body),focus:'brain'})
        player.seek(8.1)
        const frame=player.current()
        const last=guided(a,base,{...frame,view:'gut',progress:1})
        const next=guided(a,base,{...frame,view:'blood',progress:0})
        near(last.span,next.span)
        near(last.center.distanceTo(next.center),0)
        near(last.center.distanceTo(at('portal')),0)
        const course=circulationView(a.vessels!)
        const steps=course.steps
        const drainage=course.drainage
        const source=drinkTransport(frame)
        const dyes={levels:source.levels,products:source.field!.products}
        const light=passageLight(a.vessels!,-.09)
        assert.ok(light[drainage.index]>1)
        let n=0
        const mapped=new Vector3()
        tributaries(a.vessels!,dyes,vitals(source.motion),light,(p,r,w,product,index,t)=>{
          assert.equal(index,drainage.index)
          assert.ok((product?dyes.products:dyes.levels)[index]>0&&r>0&&w>=0)
          drainage.sample(t,mapped)
          near(p.distanceTo(mapped),0)
          n++
        })
        assert.ok(n>0&&n<=detailPackets)
        tributaries(a.vessels!,{levels:new Float32Array(edges.length)},vitals(source.motion),light,()=>assert.fail('No trace before entry'))
        const bowel=player.cut.intervals.find(s=>s.id==='gut')!
        const exchangeSite=(villus.station-36)/240
        let previous=0,visible=0,particles=0,reach=0
        for(let i=0;i<=1000;i++){
          const progress=i/1000
          const phase=intestinalPhase(progress)
          assert.ok(i===0||phase>previous)
          previous=phase
          const camera=guided(a,base,{...frame,view:'gut',progress})
          if(phase>=.79)near(course.portal(phase).distanceTo(camera.center),0)
          if(i%10)continue
          player.seek(bowel.start+progress*(bowel.end-bowel.start))
          const current=player.current()
          const signal=drinkTransport(current)
          const amount=uptake(a.digestive!,signal)
          const lead=front(a.digestive!,signal)
          assert.ok(lead+1e-6>=reach)
          reach=lead
          if(lead<exchangeSite){
            assert.equal(amount,0)
            assert.ok(phase<.21)
          }
          if(phase>=.21&&phase<.68)assert.ok(amount>0)
          if(phase>=.37&&phase<.6){
            assert.ok(amount>0)
            const detail=closeup(current)!
            near(detail.phase,phase)
            assert.equal(detail.weight,1)
            visible++
          }
          intestinalTrace(a.digestive!,signal,(p,d,strength)=>{
            assert.ok(Number.isFinite(p.lengthSq())&&d>0&&strength>0)
            particles++
          })
        }
        assert.ok(visible>=12&&particles>100)
        for(const ratio of [.48,1.5]){
          const ticks=Math.ceil(30*(bowel.end-bowel.start))
          let prior
          for(let i=Math.floor(ticks/2);i<=ticks;i++){
            const progress=i/ticks,phase=intestinalPhase(progress)
            const view=guided(a,base,{...frame,view:'gut',progress},ratio)
            if(prior&&phase>.61){
              assert.ok(view.span/prior.span<1.58,id+' excessive intestinal zoom')
              const step=view.center.distanceTo(prior.center)/view.span
              assert.ok(step<.36,id+' skipped venous segment at '+progress+' by '+step)
            }
            prior=view
          }
        }

        assert.deepEqual(steps.map(s=>s.branch.to),['liver','hepatic','ivc','ra','rv','trunk','rLung',
          'rAlveoli','la','lv','root','arch','archL','lCarotid','lBrain'])
        const spot=new Vector3()
        for(const [i,{branch,start,end}]of steps.entries()){
          if(i)assert.equal(steps[i-1].branch.to,branch.from)
          assert.ok(end>start)
          course.point(start,spot)
          near(spot.distanceTo(branch.stations[0].p),0)
          course.point(end,spot)
          near(spot.distanceTo(branch.stations.at(-1)!.p),0)
          const light=passageLight(a.vessels!,(start+end)*.5)
          assert.ok(light[branch.index]>=1)
        }
        for(const ratio of [.48,1.5]){
          let before=next
          for(let i=0;i<=500;i++){
            const progress=i/500
            const view=guided(a,base,{...frame,view:'blood',progress},ratio)
            course.point(progress,spot)
            assert.ok(view.center.distanceTo(spot)<.22*view.span*Math.min(1,ratio))
            if(i)assert.ok(view.center.distanceTo(before.center)<.075*view.span)
            before=view
          }
        }
        const camera=new OrthographicCamera()
        frameCamera(camera,next,1.4,4)
        const {strength,detail}=proximity(camera)
        const vein=edges.find(e=>e.from==='gut')!
        const sample=(s:number)=>{
          const values:number[][]=[]
          markers(a.vessels!,source,vitals(s),(p,r,k)=>{
            assert.ok(r>0&&k>0&&k<=1)
            assert.ok(vein.stations.some(({p:v,radius},i,list)=>{
              if(!i)return false
              const u=list[i-1]
              const d=v.clone().sub(u.p)
              const t=Math.max(0,Math.min(1,d.dot(p.clone().sub(u.p))/d.lengthSq()))
              return d.multiplyScalar(t).add(u.p).distanceTo(p)<=Math.max(u.radius,radius)
            }))
            if(strength(p)>.05)values.push(p.toArray())
          },detail,new Set([vein.index]))
          return values
        }
        const route=sample(source.motion)
        assert.ok(route.length>20)
        assert.notDeepEqual(sample(source.motion+.3),route)
        assert.deepEqual(sample(source.motion),route)
      } finally { a.dispose() }
    }
  })
}

test('archived one-compartment runs retain the original mass balance and seeking behavior',()=>{
  const original=coffee.revision('caffeine.oral.v1')!
  for(const body of ['male','female'] as const) for(const halfLife of [3,5,8]) {
    const p=session(original,plan(body,halfLife))
    p.seek(15)
    const restored=session(coffee,plan(body,halfLife),p.snapshot())
    assert.deepEqual(restored.current().values,p.current().values)
    for(const film of [0,.05,.5,1.9,2,4,6,7,8,10,13,16,19,21,23,25,28,30]){
      p.seek(film)
      const s=drinkTransport(p.current())
      assert.ok(s.levels.every(x=>Number.isFinite(x) && x>=0))
      near(s.gut+s.systemic+s.removed,s.dose)
      const delivered=s.levels.reduce((sum,x,i)=>sum+x*models[body][i].ml/bloodVolume,0)
      near(delivered,s.systemic/s.dose,.000002)
      if (film===0) assert.ok(s.levels.every(x=>x===0))
      if (film===.05) assert.ok(s.portal>s.cerebral)
      if (film===30 && halfLife===5) near(s.systemic,34.17,.01)
    }
  }
  assert.throws(()=>edgeIndex('gut','lBrain'))
})

test('barrier spans the vessel to tissue transition and survives seeks and holds',()=>{
  const p=session(coffee,plan())
  const at=(film:number)=>{
    p.seek(film)
    const frame=p.current()
    return {state:drinkTransport(frame),detail:closeup(frame),label:drinkCue(frame)}
  }
  function point(id:string,progress:number){
    const shot=p.cut.intervals.find(s=>s.id===id)!
    return shot.start+progress*(shot.end-shot.start)
  }
  const crossing=point('cell',0)
  const before=at(crossing-.00001),during=at(crossing)
  const adenosine=point('receptor',.2),caffeine=point('receptor',.63)
  assert.equal(before.detail?.tissue,'barrier')
  assert.equal(during.detail?.weight,1)
  near(before.detail!.phase,during.detail!.phase)
  assert.deepEqual(at(adenosine).state.levels,during.state.levels)
  assert.match(at(adenosine).label,/Adenosine/)
  assert.match(at(caffeine).label,/Caffeine/)
  assert.match(at(adenosine).label,/Adenosine/)
  assert.deepEqual(at(caffeine).state,at(adenosine).state)
  assert.equal(at(point('liver',.49)).detail?.tissue,'liver')
  assert.match(at(30).label,/33.2 mg unchanged/)
  assert.deepEqual(at(crossing-.00001),before)
  assert.equal(at(point('gut',.5)).detail?.tissue,'gut')
  p.inspect('brain')
  assert.equal(closeup(p.current()),undefined)
  assert.match(drinkDetail(p.current()),/no brain concentration/)
})

test('edited close-up replays round-trip through persistence and restore the original moment',()=>{
  for(const focus of ['brain','gut','liver',null]){
    const input={...plan(),focus,seconds:54}
    for(const [name,key] of [['blood-brain barrier','barrier'],['absorption','absorption'],['portal vein','portal'],
      ['heart and lungs','heart'],['right ventricle','right-heart'],['pulmonary circulation','lungs'],
      ['left heart','left-heart'],['carotid artery','carotid'],['blood plasma','plasma'],
      ['cerebral arteriole','arteriole'],['brain capillary','capillary'],['venous return from the brain','cerebral-return'],
      ['binding','binding'],['metabolism','liver'],['kidney','kidney'],['glomerulus','filtration'],['urine','drainage']]){
      const p=session(coffee,input)
      p.seek(48)
      const original=drinkTransport(p.current())
      assert.match(execute(p, { op: 'replay', target: key, rate: .5 }, 0),/0.5×/,name)
      const f=p.current()
      assert.equal(f.rate,.5)
      assert.equal(f.clip?.chapter,key)
      const duration=f.clip!.end-f.film
      p.clock.tick(duration*1000)
      if (key==='barrier') assert.equal(closeup(p.current())?.weight,1)
      if(key==='arteriole')assert.match(execute(p, { op: 'explain' }, 0),/arteriole carries/)
      if(key==='capillary')assert.match(execute(p, { op: 'explain' }, 0),/capillaries lead/)
      if(key==='cerebral-return')assert.match(execute(p, { op: 'explain' }, 0),/Venules collect/)
      const saved=structuredClone(p.snapshot())
      const restored=session(coffee,input,saved)
      assert.deepEqual(restored.current().clip,p.current().clip)
      saved.position.clip!.end+=.55
      assert.throws(()=>session(coffee,input,saved))
      p.clock.tick(duration*2100)
      assert.equal(p.current().playing,false)
      near(p.current().film,f.clip!.end)
      restored.restore()
      assert.deepEqual(drinkTransport(restored.current()),original)
    }
  }
  const short=session(coffee,{...plan(),horizon:60})
  assert.throws(()=>execute(short, { op: 'replay', target: 'liver' }, 0),/outside this edit/)
})

test('A₂A comparisons use intact independent ligand coordinates in a shared local frame',()=>{
  const product=demethylation()
  assert.equal(product.atoms.length,13)
  assert.equal(product.bonds.length,14)
  assert.deepEqual(product.atoms,structures.caffeine.atoms.filter(a=>a.name!=='C12'))
  assert.equal(structures.alignment.matched,45)
  assert.ok(structures.alignment.rmsd<1)
  for (const model of [structures.caffeine,structures.adenosine]) {
    const other=model===structures.caffeine?structures.adenosine:structures.caffeine
    const edge=ringJunction(model,other)
    assert.deepEqual(edge.map(i=>model.atoms[i].name).sort(),['C4','C5'])
    const broken={...model,bonds:model.bonds.filter(pair=>pair!==edge)}
    assert.throws(()=>ringJunction(other,broken),/Missing shared ring junction/)
    const frame=receptorFrame(model.backbone,new Quaternion())
    assert.ok(frame.outside.distanceTo(frame.inside)>30 && frame.outside.distanceTo(frame.inside)<34)
    near(frame.x.dot(frame.y),0)
    near(frame.x.dot(frame.z),0)
    near(frame.y.dot(frame.z),0)
    const points=model.atoms.map(a=>new Vector3(...a.xyz))
    assert.equal(points.length,model.id==='5MZP'?14:19)
    assert.equal(model.bonds.length,model.id==='5MZP'?15:21)
    for (const [i,j] of model.bonds) {
      const distance=points[i].distanceTo(points[j])
      assert.ok(distance>1 && distance<1.8)
    }
    const center=points.reduce((sum,p)=>sum.add(p),new Vector3()).divideScalar(points.length)
    assert.ok(center.length()<3)
  }
})

for(const body of ['female','male'] as const) {
  test(body+' tracer stays inside each moving sip and below the surface of the mixed pool',async()=>{
    const id='anatomy-'+body
    const a=await prepare(Uint8Array.from(gunzipSync(readFileSync('assets/'+id+'.bin.gz'))).buffer,id,scaffold)
    const tract=a.digestive!,throat=peristalsis(tract)
    const frame=session(coffee,plan(body)).current()
    const run=frame.run
    const {index,moved}=tract.storage
    try{
      for(const t of [.2,.77,1.21,1.96,2.84,4.72,5.76,6.34,6.53,7.23,9.1,14.4,19,32,45,59,120,480]){
        const minutes=t/60
        const s=drinkTransport({...frame,minutes,source:minutes,values:run.at(minutes)})
        const b=s.balance!,field=s.field!
        throat.update(field.boluses)
        const fill=gastric(tract,b,field)
        const points=moved.map(p=>p.clone().multiplyScalar(1000))
        const wall=surface(Array.from({length:index.length/3},(_,i)=>
          new Triangle(points[index[3*i]],points[index[3*i+1]],points[index[3*i+2]])))
        const {drawRange,attributes}=throat.slug
        const vertex=(i:number)=>new Vector3().fromBufferAttribute(attributes.position,i).multiplyScalar(1000)
        const slug=drawRange.count?surface(Array.from({length:drawRange.count/3},(_,i)=>
          new Triangle(vertex(3*i),vertex(3*i+1),vertex(3*i+2)))):null
        const pouring=Math.min(b.stomach,s.dose*fill.volume/field.serving.drinkMl)
        const total=b.esophagus+b.stomach+b.lumen+b.wall
        let j=0
        digestiveTrace(tract,s,p=>{
          const position=(j++ + .5)*total/125
          const q=p.clone().multiplyScalar(1000)
          if(position<b.esophagus)assert.ok(slug?.inside(q),'Swallow at '+t)
          else if(position<b.esophagus+b.stomach){
            assert.ok(wall.inside(q),'Stomach at '+t)
            if(position>=b.esophagus+pouring)assert.ok(p.y<fill.level,'Liquid level at '+t)
          }
        })
        assert.equal(j,125)
      }
    }finally{throat.slug.dispose();a.dispose()}
  })
}
