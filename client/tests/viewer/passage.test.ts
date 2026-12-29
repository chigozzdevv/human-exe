import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { Vector3,OrthographicCamera } from 'three'
import { directed } from '#events'
import { session } from '#player'
import { reply } from '#assistant'
import { coffeeTransport,coffeePlace,coffeeDetail,coffeeCue } from '../../src/simulation/caffeine/transport.ts'
import { vitals } from '../../src/simulation/vitals.ts'
import { prepare } from '../../src/viewer/atlas/assets.ts'
import { cardiacScene } from '../../src/viewer/heart/index.ts'
import { decodeHeart } from '../../src/viewer/heart/surface.ts'
import { circulationView,passageLight,renalLight } from '../../src/viewer/flow/course.ts'
import { passageLimit,passageMarkers } from '../../src/viewer/flow/markers.ts'
import { cerebralBed,circuitLight,circuitPath,circuitPose,plasmaPort } from '../../src/viewer/medicine/circuit.ts'
import { locate } from '../../src/viewer/endocrine/fit.ts'
import { approach,ease,frameCamera,type Framing } from '../../src/viewer/atlas/journey.ts'
import { clearanceAt,plasmaStation,transitAt,type Handoff } from '../../src/player/transit.ts'
import { chestPoint } from '../../src/viewer/heart/motion.ts'

for(const body of ['female','male'] as const)test(body+' carries the view and tracer through the same pulmonary circuit',async()=>{
  const event=directed('coffee')
  const player=session(event,{event:'coffee',route:'oral',body,horizon:480,seconds:30,halfLife:5,focus:'brain'})
  const blood=player.cut.intervals.find(s=>s.id==='blood')!
  const time=(t:number)=>blood.start+(blood.end-blood.start)*t
  const tissue=await decodeHeart(Uint8Array.from(readFileSync('../studio/assets/interiors/chambers.glb')).buffer)
  for(const detail of ['overview','anatomy']){
    const id=detail+'-'+body
    const atlas=await prepare(Uint8Array.from(gunzipSync(readFileSync('assets/'+id+'.bin.gz'))).buffer,id)
    const net=atlas.vessels!,heart=cardiacScene(tissue,net),course=circulationView(net)
    const {lung,steps,passages}=course
    const junction={span:.13,center:heart.fit.origin,yaw:.42,pitch:.065,shift:0}
    const p=new Vector3(),q=new Vector3()
    try{
      assert.equal(!!lung,detail==='anatomy')
      const values=Float32Array.from(net.branches,b=>b.index+1)
      const slope=new Float32Array(values.length).fill(.5)
      const field={levels:values,products:values,gradient:slope,productGradient:slope.map(x=>-x)}
      for(const [port,from,to,t] of [
        [plasmaPort('plasma'),'lPalm','lConfluence',plasmaStation],
        [plasmaPort('leukocyte'),'lPalm','lConfluence',plasmaStation],
        [plasmaPort('infusion'),'lPalm','lConfluence',.22],
        [plasmaPort('plasma',{matched:true}),'lGonadReturn','renalReturn',.54],
        [plasmaPort('plasma',{matched:false}),'ivc','ra',.66],
        [cerebralBed,'lBrain','lDrain',.5],
      ] as const){
        const branch=net.branches.find(b=>b.from===from&&b.to===to)!
        branch.sample(t,p)
        assert.ok(port.location(net).distanceTo(p)<1e-9,id+' '+from)
        const delta=Math.max(-.5,Math.min(.5,2*t-1))
        const {parent,product}=port.read(field)
        assert.equal(parent,branch.index+1+delta)
        assert.equal(product,branch.index+1-delta)
      }
      const motion={vital:vitals(4.72),heart}
      heart.align(motion.vital)
      const camera=new OrthographicCamera()
      for(const bed of [...net.muscles,...net.kidneys]){
        for(const port of [bed.supply,bed.drain]){
          port.branch.sample(port.t,q)
          assert.ok(q.distanceTo(port.p)<1e-9,id+' '+port.branch.name+' opening matches its flow phase')
        }
      }
      const artery=circuitPath(net,'renal')
      const left=net.kidneys.find(k=>k.side==='l')!
      const handoff=circuitLight(net,{t:.699,weight:1,renal:1,returning:true})
      assert.equal(renalLight(net,0,handoff),handoff)
      const focus=renalLight(net,1,handoff)!
      assert.ok(focus[left.bed.index]>focus[artery.route.at(-1)!.index])
      assert.ok(focus[artery.route.at(-1)!.index]>focus[steps.at(-1)!.branch.index])
      assert.ok(focus.every(x=>Number.isFinite(x)&&x>0))
      artery.point(1,p)
      left.bed.sample(0,q)
      assert.ok(p.distanceTo(q)<1e-5,id+' renal artery meets kidney')
      left.bed.sample(left.supply.t,p)
      left.unit.inlet.getPointAt(0,q)
      assert.ok(p.distanceTo(q)<1e-5,id+' renal bed meets afferent arteriole')
      for(const aspect of [.48,1.5]){
        for(let i=550;i<=900;i++){
          const {path}=clearanceAt(i/1000)
          if(!path||path.weight<.96)continue
          const pose=circuitPose(net,junction,aspect,path,motion)
          if(path.renal){
            artery.point(path.renal,p)
            chestPoint(p,heart.fit.origin,motion.vital.lung.breath,p)
          }else course.point(path.t,p,motion)
          frameCamera(camera,pose,aspect,4)
          p.project(camera)
          assert.ok(Math.abs(p.x)<.9&&Math.abs(p.y)<.74,id+' return at '+i+' / '+aspect)
          const light=circuitLight(net,path)
          const branch=path.renal>.17?artery.route.find((_,k)=>path.renal<=artery.marks[k+1]):
            steps.find(s=>path.t<s.end)?.branch
          assert.ok(branch&&light[branch.index]>light[steps.at(-1)!.branch.index],id+' emphasis at '+i)
        }
      }
      const arm=circuitPath(net,'arm')
      arm.point(1,p)
      arm.route.at(-1)!.sample(plasmaStation,q)
      assert.ok(p.distanceTo(q)<1e-7,id+' vein meets microscopic field')
      const forearm=circuitPath(net,'forearm')
      forearm.point(0,q,plasmaStation)
      assert.ok(p.distanceTo(q)<1e-7,id+' venous return begins at the sampling site')
      const gland=locate(atlas,'pancreas')
      const pancreas=circuitPath(net,'pancreas')
      pancreas.point(pancreas.divide,p)
      assert.ok(p.distanceTo(gland.arterial.p)<1e-6,id+' splenic supply meets pancreatic inlet')
      const muscle=circuitPath(net,'muscle')
      for(const [name,branch] of Object.entries({pancreas,muscle})){
        const tissue=branch.muscle??gland
        const port=branch.muscle?.supply??gland.arterial
        assert.ok(branch.route.at(-1)===port.branch,id+' '+name+' feeding branch')
        for(const u of [0,.5,1]){
          branch.point(branch.divide+u*(1-branch.divide),p)
          tissue.inlet.getPointAt(u,q)
          assert.ok(p.distanceTo(q)<1e-7,id+' connected tissue inlet')
        }
        port.branch.sample(port.t,q)
        for(const offset of [-1e-9,0,1e-9]){
          branch.point(branch.divide+offset,p)
          const gap=p.distanceTo(q)
          assert.ok(gap<1e-6,id+' '+name+' inlet gap at '+offset+' is '+gap+' m')
        }
      }
      for(const name of ['pancreas','liver','coronary','muscle'] as const){
        const path=circuitPath(net,name)
        for(let i=1;i<path.route.length;i++){
          path.point(path.marks[i],p)
          path.route[i-1].sample(1,q)
          assert.ok(p.distanceTo(q)<1e-5,id+' / '+name+' / '+i)
        }
      }
      for(const site of ['kidney','brain','muscle','pancreas','heart','liver','lungs'] as const){
        for(const aspect of [.418,1.5]){
          let previous:Framing|undefined
          const start={...junction,span:.124/Math.min(1,aspect**.84),yaw:.27}
          forearm.point(0,p,plasmaStation)
          start.center=chestPoint(p,heart.fit.origin,motion.vital.lung.breath,q).clone()
          const end=atlas.bounds.get(site==='kidney'?'kidney_l':site==='lungs'?'lung_r':site)?.getCenter(new Vector3())??junction.center
          for(let i=0;i<=224;i++){
            const phase=i/224
            const path=transitAt({from:'plasma',site,next:'body',effect:'distribution',locked:false,phase},'tablet')!
            const nominal=approach(start,end,.219/Math.min(1,aspect**.84),ease(phase,0,.35),site==='kidney'?2.73:.14,.07)
            const pose=circuitPose(net,nominal,aspect,path,motion)
            if(previous){
              assert.ok(previous.center.distanceTo(pose.center)<.122*pose.span,id+' '+site+' speed at '+i)
              assert.ok(Math.abs(previous.yaw-pose.yaw)<.066,id+' '+site+' turn at '+i)
            }
            previous=pose
            if(path.weight<.9)continue
            const entry=path.entry
            const other=path.supply
            const name=entry&&entry.progress<1?entry.region:other?.organ??(path.renal?'renal':undefined)
            let branch
            if(name){
              const route=circuitPath(net,name)
              const progress=entry?.progress??other?.progress??path.renal
              branch=route.route.find((_,k)=>progress<=route.marks[k+1])??route.muscle?.bed??route.route.at(-1)
              route.point(progress,p,entry?.start)
              chestPoint(p,heart.fit.origin,motion.vital.lung.breath,p)
            }else{
              course.point(path.t,p,motion)
              branch=steps.find(s=>path.t<s.end)?.branch
            }
            frameCamera(camera,pose,aspect,4)
            p.project(camera)
            const label=id+' '+site+' at '+i+' / '+aspect
            assert.ok(Math.max(Math.abs(p.x),Math.abs(p.y))<.84,label+' in frame')
            assert.ok(branch&&circuitLight(net,path)[branch.index]>.79,label+' follows blood')
          }
        }
      }
      for(const aspect of [.419,1.5]){
        for(let i=0;i<=250;i++){
          const t=i/250
          const path={t:.699,weight:1,renal:0,arm:t}
          const pose=circuitPose(net,junction,aspect,path,motion)
          arm.point(t,p)
          chestPoint(p,heart.fit.origin,motion.vital.lung.breath,p)
          frameCamera(camera,pose,aspect,4)
          p.project(camera)
          assert.ok(Math.max(Math.abs(p.x),Math.abs(p.y))<.25,id+' arm at '+t)
          const branch=arm.route.find((_,k)=>t<=arm.marks[k+1])!
          assert.ok(circuitLight(net,path)[branch.index]>.8,id+' arm emphasis at '+t)
        }
      }
      for(const name of ['renal','forearm','thigh','duct'] as const){
        const {point,marks,route}=circuitPath(net,name)
        for(let i=1;i<marks.length;i++){
          point(marks[i],p)
          route[i-1].sample(1,q)
          assert.ok(p.distanceTo(q)<1e-5,body+' / '+name+' / '+i)
        }
        for(const aspect of [.474,1.57]){
          let previous:Vector3|undefined
          for(let i=0;i<=200;i++){
            const t=i/200
            const link:Handoff=name==='renal'?{t:.699,renal:t,weight:1}:
              {t:.223,renal:0,weight:1,entry:{region:name,progress:t}}
            const pose=circuitPose(net,junction,aspect,link,motion)
            assert.ok(pose.span>.11&&pose.span<.59)
            if(previous)assert.ok(pose.center.distanceTo(previous)<.104*pose.span,name+' at '+t)
            const light=circuitLight(net,link)
            assert.ok(light.every(x=>Number.isFinite(x)&&x>0))
            previous=pose.center
          }
        }
      }
      for(const {loop,at} of passages)for(const e of at)assert.ok(loop.edges.some(v=>v.index===e))
      const blank={levels:new Float32Array(net.branches.length)}
      let last:Vector3|undefined,lastSpan=0
      for(let n=0;n<=300;n++){
        const t=n/300
        player.seek(time(t))
        const vital=vitals(coffeeTransport(player.current()).motion)
        const motion={vital,heart}
        heart.align(vital)
        const {center,span}=course.camera(junction,t,1,motion)
        course.point(t,p,motion)
        assert.ok(center.distanceTo(p)<.12*span,id+' leaves the vessel at '+t)
        if(last){
          assert.ok(center.distanceTo(last)<.05*span)
          assert.ok(Math.abs(Math.log(span/lastSpan))<.024,id+' surges at '+t)
        }
        last=center
        lastSpan=span
        if(n%20===0)passageMarkers(net,blank,vital,passageLight(net,t),()=>assert.fail('Tracer without exposure'))
      }
      if(!lung)continue
      const focused=[course.drainage.index,steps[0].branch.index,arm.route.at(-1)!.index,artery.route.at(-1)!.index]
      for(const index of focused){
        assert.ok(passages.some(route=>route.at.has(index)),id+' missing close-up on '+net.branches[index].from)
        const light=new Float32Array(net.branches.length)
        light[index]=1.83
        const trace=new Float32Array(net.branches.length)
        trace[index]=1
        const branch=net.branches[index]
        const seen:number[]=[]
        passageMarkers(net,{levels:blank.levels,products:trace},motion.vital,light,(position,r,alpha,product,channel,fraction)=>{
          assert.equal(channel,index)
          assert.equal(product,1)
          assert.ok(r>0&&alpha>0)
          const radius=branch.sample(fraction,q)
          assert.ok(position.distanceTo(q)<radius,id+' left the selected lumen')
          seen.push(fraction)
        })
        assert.ok(seen.length>0,id+' missing product transport from '+branch.from)
      }
      const {bed,region}=lung
      const step=steps.find(s=>s.branch.index===bed.branch)!
      const branch=step.branch.index
      function inspect(){
        const t=step.start+.5*(step.end-step.start)
        player.seek(time(t))
        const state=coffeeTransport(player.current()),vital=vitals(state.motion)
        heart.align(vital)
        course.point(t,p,{vital,heart})
        bed.sample(region,.5,q)
        chestPoint(q,heart.fit.origin,vital.lung.breath,q)
        assert.ok(p.distanceTo(q)<1e-8)
        const positions:number[]=[]
        let count=0
        passageMarkers(net,state,vital,passageLight(net,t),(spot,r,alpha,product,index,fraction)=>{
          assert.ok(r>0&&alpha>0)
          count++
          if(index!==branch)return
          bed.sample(region,fraction,q)
          assert.ok(spot.distanceTo(q)<1e-9)
          positions.push(spot.x,spot.y,spot.z,product)
        })
        assert.ok(positions.length>0&&count<passageLimit)
        return positions
      }
      const first=inspect()
      player.seek(0)
      heart.align(vitals(0))
      assert.deepEqual(inspect(),first)
    }finally{heart.dispose();atlas.dispose()}
  }
  tissue.dispose()
})

test('directed circulatory replays use the named segment of the current edit',()=>{
  for(const focus of ['blood','brain',null]){
    const player=session(directed('coffee'),{event:'coffee',route:'oral',body:'female',horizon:480,seconds:45,halfLife:5,focus})
    let before=0
    for(const [name,detail]of [['right heart',/right ventricle/],['lungs',/oxygen/],['left heart',/left ventricle/],['carotid artery',/left carotid/]] as const){
      assert.match(reply(player,'Replay the '+name+' at half speed',0),/0.5×/)
      const {film,clip}=player.current()
      assert.ok(clip&&clip.end>film&&film>=before-1e-10)
      before=clip.end
      player.clock.tick((clip.end-film)*1000)
      assert.match(reply(player,'What is happening here?',0),detail)
      player.restore()
    }
  }
})

test('both caffeine drinks can replay the liver to kidney circuit and resume the original view',()=>{
  for(const event of ['coffee','energy-drink-caffeine']){
    const player=session(directed(event),{event,route:'oral',body:'female',horizon:480,seconds:30,halfLife:5,focus:'brain'})
    player.seek(11.3)
    const before=player.snapshot()
    assert.match(reply(player,'Replay how it gets from the liver to the kidneys at half speed',100),/0.5×/)
    const {film,clip}=player.current()
    assert.ok(clip&&clip.end>film)
    const order:string[]=[]
    for(let i=0;i<200;i++){
      player.clock.tick(100+(clip.end-film)*10*i)
      const f=player.current(),site=coffeePlace(f)
      if(order.at(-1)!==site)order.push(site)
      assert.doesNotMatch(coffeeDetail(f),/carotid/)
      if(['blood','heart','lungs'].includes(site))assert.match(coffeeCue(f),/Liver to kidneys/)
    }
    assert.deepEqual(order,['conversion','blood','heart','lungs','heart','blood','kidney','glomerulus'])
    player.restore()
    assert.deepEqual(player.snapshot(),before)
  }
})
