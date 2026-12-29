import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { Vector3 } from 'three'
import { prepare } from '../../src/viewer/atlas/assets.ts'
import { transitions } from '../../src/viewer/atlas/rejoin.ts'
import { ease } from '../../src/viewer/atlas/journey.ts'
import { crossingFocus,crossingFrame,crossingPose,landing,samplePose } from '../../src/viewer/atlas/relocate.ts'
import { interpret,reply } from '#assistant'
import { library,resolve } from '#events'
import { session,type Player } from '#player'
import { specimenFocus,specimenLayout } from '../../src/viewer/molecular/solution.ts'
import { inspection,type Snapshot } from '../../src/viewer/molecular/inspection.ts'

function start(){
  const player=session(resolve('ethanol',0),interpret('ethanol','female',0).plan!)
  player.seek(4)
  player.orbit(.52,-.37,1.64,.12,.14)
  return player
}

function capture(player:Player):Snapshot{
  const frame=player.current()
  return {frame,observation:player.event.depiction?.sample(frame),tracer:player.event.journey?.sample(frame),place:player.event.journey?.place?.(frame)}
}

for(const request of ['Show me what happens at the molecular level','Show me a molecular sample','Show me a single molecule']){
  test('reversing a magnification preserves the live pose and exact clock for '+request,()=>{
    const player=start(),travel=inspection()
    const host=capture(player)
    reply(player,request,0)
    const detail=capture(player)
    travel.select(host,detail)
    const first=travel.sample(0,false)!
    assert.equal(first.progress,0)
    assert.equal(first.weight,0)
    assert.equal(first.entering,true)
    let ticks=0,part=first
    while(part.weight<.25&&ticks<60)part=travel.sample(++ticks*60,false)!
    const moment=ticks*60
    assert.ok(part.weight>0&&part.weight<1)
    if(part.crossing)assert.ok(part.base.frame.pose.zoom<host.frame.pose.zoom)
    else assert.ok(part.base.frame.pose.zoom>host.frame.pose.zoom)
    assert.equal(part.base.frame.pose.yaw,host.frame.pose.yaw)
    reply(player,'Go back',moment)
    const back=capture(player)
    travel.select(detail,back)
    const reversed=travel.sample(moment,false)!
    assert.equal(reversed.entering,false)
    assert.equal(reversed.weight,part.weight)
    assert.deepEqual(reversed.base.frame.pose,part.base.frame.pose)
    assert.ok(travel.sample(moment+60,false)!.progress<part.progress)
    for(let i=2;i<=ticks;i++)travel.sample(moment+i*60,false)
    assert.ok(!travel.sample(moment*2+60,false))
    assert.equal(back.frame.source,host.frame.source)
    assert.equal(back.frame.film,host.frame.film)
    assert.equal(back.frame.pose,host.frame.pose)
  })
}

test('play, seek, model, gesture, event and reduced-motion changes cancel an inspection immediately',()=>{
  for(const action of ['play','seek','reference','orbit','replace','reduce','hide']){
    const player=start(),travel=inspection()
    const host=capture(player)
    reply(player,'Show me the molecular level',0)
    const detail=capture(player)
    travel.select(host,detail)
    assert.ok(travel.sample(0,false),action)
    switch(action){
      case 'play':player.play(100);break
      case 'seek':player.seek(18);break
      case 'reference':player.reference('male');break
      case 'orbit':player.orbit(.2,.3,1.2);break
    }
    const next=action==='replace'?start():player
    travel.select(detail,action==='hide'?undefined:capture(next))
    assert.ok(!travel.sample(60,action==='reduce'),action)
  }
})

test('following from a manual pose recenters before the first new reading and cancels on user input',()=>{
  for(const action of ['complete','orbit','seek','pause','reduce']){
    const player=start(),move=transitions()
    const before=capture(player)
    reply(player,'Follow it from here',20)
    const target=capture(player)
    move.select(before,target)
    assert.ok(move.holding)
    let prior=before.frame.pose.zoom
    for(let i=0;i<40;i++){
      const time=20+i*26
      if(move.holding)player.clock.defer(time)
      else player.clock.advance(time)
      const same=capture(player)
      move.select(target,same)
      move.sample(time,action==='reduce')
      const pose=move.recenter(same.frame,time).pose
      if(!move.holding)break
      assert.ok(pose.zoom<=prior&&pose.zoom>=1)
      assert.equal(player.clock.film,before.frame.film)
      prior=pose.zoom
      if(i===4&&action!=='complete'){
        if(action==='orbit')player.orbit(.09,.11,1.32)
        if(action==='seek')player.seek(17)
        if(action==='pause')player.clock.pause()
        move.select(same,capture(player))
        break
      }
    }
    assert.equal(move.holding,false,action)
    if(action!=='complete')continue
    assert.ok(prior<1.01)
    player.clock.advance(1200)
    player.clock.advance(1210)
    assert.ok(Math.abs(player.clock.film-before.frame.film-.01)<1e-8)
    reply(player,'Go back',1300)
    assert.deepEqual(player.current(),before.frame)
  }
})

test('the run follows the reverse sampling route without releasing the clock inside the tissue',()=>{
  for(const text of ['Show me a molecular sample','Show me a single molecule','Show me the molecular level']){
    const player=start(),move=transitions()
    reply(player,text,0)
    const sample=capture(player)
    reply(player,'Follow it from here',100)
    const host=capture(player)
    assert.ok(host.frame.playing)
    move.select(sample,host)
    let last=sample.frame.via?2:1,steps=0,separated=false,returned=false
    for(let t=100;t<9000;t+=40){
      player.clock.defer(t)
      move.select(host,capture(player))
      const step=move.sample(t,false)
      if(!step)break
      assert.equal(step.entering,false)
      const isolation=step.pair==='isolate'
      const distance=step.progress+Number(isolation)
      assert.ok(distance<=last&&last-distance<.09)
      if(sample.frame.via){
        const volume=isolation?step.base.frame.volume:step.target.shot.frame.volume
        assert.equal(volume?.key,sample.frame.via.key)
        assert.equal(volume?.model,sample.frame.solute?.model)
        if(isolation)separated=true
        else returned=true
      }
      assert.equal(step.base.frame.film,sample.frame.film)
      last=distance
      steps++
    }
    if(sample.frame.via)assert.ok(separated&&returned)
    assert.ok(steps>14&&last<.08)
    assert.equal(move.holding,false)
  }
})

test('a direct request uses the current measured fluid before isolating a molecule on either atlas',()=>{
  for(const body of ['female','male'] as const)for(const target of ['reverse','complete']){
    const player=session(resolve('ethanol',0),interpret('ethanol',body,0).plan!)
    const travel=inspection()
    player.seek(player.cut.seconds*.19)
    const host=capture(player)
    reply(player,'Show me a single molecule',0)
    const molecule=capture(player)
    const source=molecule.frame.via
    assert.ok(source?.count&&source.model===molecule.frame.solute?.model)
    assert.equal(source.value,host.frame.values[source.key])
    const saved=player.snapshot()
    const restored=session(player.event,saved.plan,saved)
    assert.deepEqual(restored.current().via,source)
    const invalid=structuredClone(saved)
    invalid.position.clip!.field='missing'
    assert.throws(()=>session(player.event,saved.plan,invalid))
    travel.select(host,molecule)
    let distance=0,field=false,isolated=false
    for(let t=0;t<=8500;t+=40){
      const step=travel.sample(t,false)
      if(!step)break
      const progress=step.progress+Number(step.pair==='isolate')
      assert.ok(progress>=distance&&progress-distance<.09)
      distance=progress
      if(step.pair==='isolate'){
        assert.equal(step.base.frame.volume?.key,source.key)
        isolated=true
      }else if(step.crossing?.route.destination)field=true
      if(target==='reverse'&&progress>.48){
        player.restore()
        travel.select(molecule,capture(player))
        const back=travel.sample(t,false)!
        assert.equal(back.progress,step.progress)
        assert.equal(back.entering,false)
        assert.equal(back.target.shot.frame.volume?.key,source.key)
        break
      }
    }
    assert.ok(field)
    assert.equal(isolated,target==='complete')
    if(isolated)assert.ok(distance>1.93)
  }
})

test('zero and unavailable concentrations keep a single example separate from the fluid',()=>{
  for(const id of ['paracetamol','exercise']){
    const player=session(resolve(id,0),interpret(id,'female',0).plan!)
    reply(player,'Show me a single molecule',0)
    assert.ok(player.current().solute)
    assert.equal(player.current().via,undefined)
    assert.equal(player.current().clip?.field,undefined)
  }
})

test('a completed inspection returns from full magnification without changing sample time',()=>{
  const player=start(),travel=inspection()
  const host=capture(player)
  reply(player,'Show me the molecular level',0)
  const detail=capture(player)
  travel.select(host,detail)
  let last=0
  let reachedTissue=false,reachedProtein=false
  for(let i=0;i<60;i++){
    const frame=travel.sample(i*65,false)
    if(!frame)break
    assert.ok(frame.progress>=last)
    assert.equal(frame.base.frame.source,host.frame.source)
    assert.equal(frame.host?.frame.source,host.frame.source)
    assert.equal(frame.host?.frame.view,'sinusoid')
    assert.ok(frame.crossing)
    assert.equal(frame.crossing.route.from,'small_intestine')
    assert.equal(frame.crossing.route.to,'liver')
    const focus=crossingFocus(frame.crossing.route,frame.crossing.t)
    if(!i)assert.equal(focus.gut,1)
    assert.equal(focus.heart,0)
    if(focus.reveal){
      assert.equal(focus.gut,0)
      assert.equal(focus.reveal.organ,'liver')
    }
    if(frame.arrived===1&&!frame.weight){
      assert.ok(focus.reveal?.weight&&focus.reveal.weight>.9)
      assert.equal(frame.crossing.t,1)
      reachedTissue=true
    }
    if(frame.weight===1){
      assert.ok(reachedTissue)
      reachedProtein=true
    }
    last=frame.progress
  }
  assert.ok(reachedProtein&&last>.92)
  assert.ok(!travel.sample(3990,false))
  player.restore()
  travel.select(detail,capture(player))
  assert.equal(travel.sample(4000,false)!.weight,1)
  for(let i=1;i<60;i++)travel.sample(4000+i*65,false)
  assert.ok(!travel.sample(7990,false))
})

test('the arriving camera keeps paired organs at the same scale and leaves microscopic lenses independent',()=>{
  const wide={center:new Vector3(.055,.46,.02),span:.162,yaw:2.73,pitch:0,shift:0}
  const locked={center:wide.center.clone().addScalar(.002),span:.144,yaw:2.92,pitch:.08,shift:0}
  let span=wide.span
  for(let i=0;i<=50;i++){
    const t=i/50
    const zoom=.375**(1-ease(t,.08,.935))
    const frame=landing(wide,locked,t,zoom)
    const next=frame.span/zoom
    assert.ok(next<=span+1e-10&&next>=locked.span-.0001)
    span=next
  }
  assert.equal(span,locked.span)
  assert.equal(landing(wide,locked,1,1),locked)
  const wall={...locked,span:.004}
  assert.equal(landing(wide,wall,.3,.4),wall)
})

for(const body of ['female','male'] as const)test(body+' atlas resolves every guided route at both screen shapes',async()=>{
  const pack='overview-'+body
  const atlas=await prepare(Uint8Array.from(gunzipSync(readFileSync('assets/'+pack+'.bin.gz'))).buffer,pack)
  const base={center:atlas.bounds.get('skin')!.getCenter(new Vector3()),span:1.9,yaw:0,pitch:0,shift:0}
  const paths=new Set<string>()
  let samples=0
  const runs=new Set<string>()
  try{
    for(const [id,record]of library)for(const index of record.tracks.keys()){
      const player=session(resolve(id,index),interpret(id,body,index).plan!)
      const local=player.event.depiction?.guide?.(body)
      player.seek(.19*player.cut.seconds)
      const host=capture(player)
      for(const view of Object.keys(local?.places??player.event.views)){
        player.inspect(view)
        const detail=capture(player),travel=inspection()
        travel.select(host,detail)
        const route=travel.sample(0,false)?.crossing?.route
        player.restore()
        if(!route)continue
        const key=route.from+' → '+route.to
        runs.add(id+'-'+index)
        assert.equal(route.shot.frame.body,body)
        assert.equal(route.shot.frame.source,host.frame.source)
        if(paths.has(key))continue
        paths.add(key)
        for(const aspect of [.47,1.6]){
          for(let i=0;i<=20;i++){
            const shot=crossingPose(atlas,base,aspect,route,i/20)
            const {gut,heart,reveal}=crossingFocus(route,i/20)
            assert.ok(gut+heart+(reveal?.weight??0)<=1,key)
            if(reveal)assert.equal(reveal.organ,i<10?route.from:route.to)
            assert.ok(shot.span>.05&&Number.isFinite(shot.span+shot.center.length()+shot.yaw+shot.pitch),key)
            if(!i||i===20){
              const region=i===0?route.from:route.to
              if(region==='skin')assert.deepEqual(shot.center,base.center)
              else assert.ok(shot.center.distanceTo(base.center)>1e-6,id+' '+view+' '+key)
            }
          }
        }
      }
      for(const field of player.sampler?.fields??[]){
        const label=[body,id,index,field.key].join(' ')
        player.sample(field.key)
        const target=capture(player),travel=inspection()
        travel.select(host,target)
        const entry=travel.sample(0,false)
        assert.ok(entry?.crossing,label)
        const {route}=entry.crossing
        assert.equal(route.shot.frame.volume,undefined)
        assert.equal(route.shot.frame.source,host.frame.source)
        assert.equal(route.to,route.destination?.organ)
        assert.ok(route.destination,label)
        assert.equal(entry.immersion,0)
        const {t}=crossingFrame(route,route.duration+86)
        for(const aspect of [.47,1.6]){
          const arrival=crossingPose(atlas,base,aspect,route,t)
          assert.ok(Number.isFinite(arrival.center.length()+arrival.yaw+arrival.span),label)
          assert.ok(arrival.span>0&&arrival.span<base.span,label)
          const pose=samplePose(atlas,aspect,route.destination)
          if(route.destination?.blood){
            assert.ok(pose,label)
            const center=pose.port.location(atlas.vessels!)
            assert.ok(center.distanceTo(arrival.center)<1e-8,label)
            assert.ok(Math.abs(arrival.span-pose.span)<1e-8,label)
            const edge=atlas.vessels!.branches[pose.port.index]
            assert.equal(edge.from,pose.port.from)
            assert.equal(edge.to,pose.port.to)
          }else assert.ok(atlas.bounds.has(route.to)||route.to==='plasma',label)
        }
        const side=field.key.match(/(kidney|interstitial|tubule|lung|airway|alveoli)(L|R)$/)
        if(side)assert.equal(route.to,(/kidney|interstitial|tubule/.test(side[1])?'kidney_':'lung_')+side[2].toLowerCase())
        player.restore()
        const returned=player.current()
        assert.equal(returned.source,host.frame.source)
        assert.equal(returned.pose,host.frame.pose)
        samples++
      }
    }
    assert.equal(samples,502)
    assert.ok(paths.size>40)
    assert.equal(runs.size,[...library.values()].reduce((n,r)=>n+r.tracks.length,0))
  }finally{atlas.dispose()}
})

test('the cerebral approach crosses the registered brain and cortex on the way to a membrane',()=>{
  const player=session(resolve('coffee',0),interpret('coffee','male',0).plan!)
  player.seek(.102*player.cut.seconds)
  const host=capture(player)
  reply(player,'Show me the receptor',0)
  const target=capture(player),travel=inspection()
  travel.select(host,target)
  const steps:number[]=[]
  for(let i=0;i<92;i++){
    const step=travel.sample(i*42,false)
    if(!step)break
    const {depth}=step.crossing!
    assert.ok(depth>=(steps.at(-1)??0))
    if(step.weight)assert.ok(depth>4.5)
    steps.push(depth)
  }
  assert.equal(steps[0],0)
  assert.ok(steps.some(n=>n>.9&&n<1.1))
  assert.ok(steps.some(n=>n>2&&n<4))
  assert.ok(steps.at(-1)!>4.5)
  player.restore()
  travel.select(target,capture(player))
  assert.equal(travel.sample(4400,false)?.crossing?.depth,steps.at(-1))
})

test('isolation keeps the same centred specimen across concentration fields and excludes empty samples',()=>{
  let linked=0,empty=0
  for(const body of ['female','male'] as const)for(const [id,record]of library)for(const index of record.tracks.keys()){
    const event=resolve(id,index)
    const fields=Object.entries(event.solutes??{})
    if(!fields.length)continue
    const player=session(event,interpret(id,body,index).plan!)
    player.seek(.51*player.cut.seconds)
    for(const [key,name]of fields){
      player.sample(key)
      const cloud=capture(player)
      player.sample(name,true)
      const single=capture(player)
      const travel=inspection()
      travel.select(cloud,single)
      const shot=travel.sample(0,false)!
      if(!cloud.frame.volume!.count){
        assert.equal(shot.pair,'compare')
        assert.ok(!specimenFocus(cloud.frame,single.frame,.5))
        empty++
        continue
      }
      assert.equal(shot.pair,'isolate')
      assert.equal(shot.base.frame.volume!.model,single.frame.solute!.model)
      let span=Infinity
      for(let i=0;i<=8;i++){
        const step=specimenFocus(cloud.frame,single.frame,i/8)!
        assert.ok(step.span<span&&step.span>=11)
        span=step.span
        const central=(n:number)=>{
          const transform:number[]=[]
          specimenLayout(n,cloud.frame.film,(k,p,q)=>{if(!k)transform.push(...p.toArray(),...q.toArray())},step.focus)
          return transform
        }
        assert.deepEqual(central(cloud.frame.volume!.count),central(1))
      }
      travel.sample(72,false)
      const mid=travel.sample(144,false)!
      travel.select(single,cloud)
      assert.equal(travel.sample(144,false)?.position,mid.position)
      assert.ok(travel.sample(211,false)!.position<mid.position)
      linked++
    }
  }
  assert.ok(empty>0&&linked>0)
})

test('returning from a molecule retraces its moving field before restoring the body on every run',()=>{
  let linked=0
  for(const body of ['female','male'] as const)for(const [id,record]of library)for(const index of record.tracks.keys()){
    const event=resolve(id,index)
    if(!event.solutes)continue
    const player=session(event,interpret(id,body,index).plan!)
    player.seek(.51*player.cut.seconds)
    player.orbit(.3,-.36,1.72)
    for(const [key,name]of Object.entries(event.solutes)){
      const host=capture(player),travel=inspection()
      player.sample(key)
      player.orbit(-.46,.23,1.28)
      const cloud=capture(player)
      player.sample(name,true)
      const single=capture(player)
      travel.select(cloud,single)
      for(let i=0;i<=15;i++)travel.sample(i*70,false)
      player.orbit(.73,-.27,1.15)
      const turned=capture(player)
      travel.select(single,turned)
      player.restore()
      const back=capture(player)
      travel.select(turned,back)
      const exit=travel.sample(1200,false)!
      if(!cloud.frame.volume!.count){
        assert.ok(!exit.pair)
        continue
      }
      assert.equal(exit.pair,'isolate')
      assert.equal(exit.target.shot.frame.pose,turned.frame.pose)
      assert.equal(exit.base.frame.pose,cloud.frame.pose)
      let through=false,arrived=false
      for(let i=1;i<90;i++){
        const step=travel.sample(1200+i*70,false)
        if(!step){arrived=true;break}
        assert.equal(step.base.frame.source,host.frame.source)
        assert.equal(step.entering,false)
        if(step.pair){assert.ok(!through);continue}
        if(!through)assert.equal(step.weight,1)
        assert.equal(step.target.shot,cloud)
        assert.ok(step.crossing?.route.destination)
        assert.equal(step.base.frame.pose.yaw,host.frame.pose.yaw)
        through=true
      }
      assert.ok(through&&arrived)
      assert.equal(back.frame.pose,host.frame.pose)
      assert.equal(back.frame.film,host.frame.film)
      linked++
    }
  }
  assert.ok(linked>0)
})

test('reversing and interrupting isolation never carries a sample across times or bodies',()=>{
  for(const cancel of ['reverse','seek','body','reduced','cancel']){
    const player=start(),travel=inspection()
    reply(player,'Show me a molecular sample',0)
    const cloud=capture(player)
    player.sample(cloud.frame.volume!.name,true)
    const single=capture(player)
    travel.select(cloud,single)
    travel.sample(0,false)
    const halfway=travel.sample(70,false)!
    assert.equal(halfway.pair,'isolate')
    if(cancel==='seek')player.seek(18)
    if(cancel==='body')player.reference('male')
    if(cancel==='reduced')travel.sample(86,true)
    if(cancel==='cancel')travel.cancel()
    const prior=capture(player)
    travel.select(single,prior)
    player.restore()
    travel.select(prior,capture(player))
    const exit=travel.sample(70,false)
    if(cancel==='reverse'){
      assert.equal(exit?.progress,halfway.progress)
      assert.equal(travel.sample(142,false)?.target.shot,cloud)
    }else assert.ok(!exit?.pair)
  }
})

test('a sample inside the visible tissue keeps the registered microscope on both bodies',()=>{
  const cases=[
    ['metronidazole',.44,'brain extracellular fluid','cortical'],
    ['azithromycin',.503,'adipose interstitial fluid','adipose'],
    ['azithromycin',.8019,'white-cell cytosol','leukocyte'],
    ['tirzepatide',.276,'plasma','plasma'],
  ] as const
  for(const body of ['female','male'] as const)for(const [id,at,area,place] of cases){
    const player=session(resolve(id),interpret(id,body).plan!)
    player.seek(at*player.cut.seconds)
    if(place==='plasma')player.inspect(place)
    player.orbit(.12,-.09,1.15)
    const host=capture(player),travel=inspection()
    reply(player,'Show me a sample in '+area,0)
    const target=capture(player)
    assert.ok(target.frame.volume,area)
    travel.select(host,target)
    let last=1,dive=0,reached=false
    for(let i=0;i<60;i++){
      const step=travel.sample(50*i,false)
      if(!step)break
      assert.equal(step.crossing?.route.local,place)
      assert.equal(step.crossing?.route.duration,0)
      assert.equal(step.base.frame.pose,host.frame.pose)
      assert.equal(step.base.frame.source,host.frame.source)
      if(step.depart!=null){
        if(!i)assert.equal(step.depart,1)
        assert.ok(step.depart<=last)
        if(step.depart>0)assert.equal(step.immersion,0)
        last=step.depart
      }
      assert.ok(step.immersion!>=dive)
      dive=step.immersion!
      reached||=step.weight===1
    }
    assert.equal(dive,1)
    assert.ok(reached)
    if(host.observation?.molecular?.weight)assert.equal(last,0)
  }
})

test('a second tissue request exits the original molecule, fluid and organ in order',()=>{
  for(const body of ['female','male'] as const){
    const player=session(resolve('azithromycin'),interpret('azithromycin',body).plan!)
    player.seek(.503*player.cut.seconds)
    reply(player,'Show me a sample in adipose interstitial fluid',0)
    const volume=capture(player)
    reply(player,'Show me a single molecule',0)
    const solute=capture(player)
    const travel=inspection()
    travel.select(volume,solute)
    for(let i=0;i<20;i++)travel.sample(i*70,false)
    reply(player,'Show me a sample in white-cell cytosol',1500)
    const next=capture(player)
    travel.select(solute,next)
    const stages=new Set<string>()
    for(let i=0;i<115;i++){
      const step=travel.sample(1500+65*i,false)
      if(!step)break
      assert.equal(step.base.frame.film,volume.frame.film)
      if(step.pair){
        assert.equal(step.pair,'isolate')
        assert.equal(step.entering,false)
        stages.add('solute')
      }else if(step.leaving){
        assert.ok(!step.leaving.site.blood&&step.leaving.site.medium==='adipose')
        assert.equal(step.crossing?.site,step.leaving.site)
        assert.equal(step.crossing?.t,0)
        assert.equal(step.weight,0)
        stages.add('source')
      }else if(step.crossing&&step.crossing.t<1){
        assert.equal(step.target.shot,next)
        assert.equal(step.immersion,0)
        stages.add('atlas')
      }else if(step.immersion&&step.weight===1){
        const destination=step.crossing?.route.destination
        assert.ok(destination&&!destination.blood&&destination.medium==='leukocyte')
        stages.add('destination')
      }
    }
    assert.deepEqual([...stages],['solute','source','atlas','destination'])
  }
})

test('switching compounds in the same vascular sample stays in the same field',()=>{
  const player=session(resolve('coffee'),interpret('coffee','male').plan!)
  player.seek(14.6)
  player.sample('plasma')
  const parent=capture(player)
  player.sample('primaryPlasma')
  const product=capture(player),travel=inspection()
  travel.select(parent,product)
  const step=travel.sample(0,false)
  assert.equal(step?.pair,'compare')
  assert.equal(step?.crossing,undefined)
  assert.notEqual(parent.frame.volume!.name,product.frame.volume!.name)
})

test('a different chemical never inherits the previous sample geometry',()=>{
  const player=session(resolve('furosemide',0),interpret('furosemide','male',0).plan!)
  player.seek(.48*player.cut.seconds)
  reply(player,'Show me a sample of sodium in the left kidney tubule',0)
  const sample=capture(player)
  assert.equal(sample.frame.volume?.name,'sodium')
  player.sample('furosemide',true)
  const drug=capture(player)
  assert.ok(!specimenFocus(sample.frame,drug.frame,.5))
  const travel=inspection()
  travel.select(sample,drug)
  assert.equal(travel.sample(0,false)?.pair,'compare')
})

test('focusing atoms on a visible protein stays in its molecular frame on both bodies',()=>{
  let checked=0
  for(const body of ['female','male'] as const)for(const [id,record]of library)for(const index of record.tracks.keys()){
    const event=resolve(id,index)
    if(!event.depiction?.clips)continue
    const player=session(event,interpret(id,body,index).plan!)
    for(const [key,[a,b]]of Object.entries(event.depiction.clips)){
      if(!/^protein\d*$/.test(key))continue
      player.seek((a+b)*.5*player.cut.seconds)
      const current=capture(player)
      const stage=current.observation!.molecular!
      if(stage.overlap)continue
      assert.equal(stage.weight,1,id+' '+key)
      player.inspect(key,true)
      const detail=capture(player),travel=inspection()
      travel.select(current,detail)
      const start=travel.sample(0,false)!
      assert.equal(start.contact?.id,stage.id,id+' '+key)
      assert.equal(start.contact?.camera,stage.camera)
      assert.equal(start.host,undefined)
      assert.equal(start.crossing,undefined)
      const mid=travel.sample(82,false)!
      assert.equal(mid.base.frame.pose,current.frame.pose)
      player.restore()
      travel.select(detail,capture(player))
      const back=travel.sample(82,false)!
      assert.equal(back.position,mid.position)
      assert.equal(back.contact?.id,stage.id)
      checked++
    }
  }
  assert.ok(checked>400)
})
