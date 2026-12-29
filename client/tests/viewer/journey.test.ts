import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Vector3, OrthographicCamera } from 'three'
import { directed } from '#events'
import { session } from '#player'
import { approach, tourDepth, depthOf, frameCamera, journey, lastStop, registerHead, visibleStop } from '../../src/viewer/atlas/journey.ts'
import { cranialExposure } from '../../src/viewer/atlas/layers.ts'
import { closeup } from '../../src/viewer/flow/windows.ts'
import { destination } from '../../src/viewer/atlas/request.ts'
import { home, retreat, selectSystem, travel, view, visit } from '../../src/viewer/atlas/state.ts'

const coffee = directed('coffee')

test('both directions keep the cortical view registered while the barrier becomes visible',()=>{
  for(const view of ['cell','back'] as const){
    for(let tick=0;tick<=1000;tick++){
      const frame={view,progress:tick/1000,inspecting:false}
      const lens=closeup(frame)!
      if(lens.weight<1)assert.equal(tourDepth(frame),5)
      if(lens.weight>0&&lens.weight<1)assert.ok(lens.phase>.78)
    }
  }
})

test('skull and jaw hold their registration on either side of the brain approach',()=>{
  const eye=new OrthographicCamera()
  const head=new Vector3(0,1.6,0)
  const bounds=new Box3().setFromCenterAndSize(head,new Vector3(.15,.126,.19))
  const state={...view(),...home}
  const window=(span:number,depth:number,center=head)=>{
    frameCamera(eye,{center,span,yaw:-.51,pitch:.02,shift:0},1.5,4)
    return cranialExposure(state,depth,eye,bounds)
  }
  assert.equal(window(1.9,0),0)
  assert.equal(window(.3,0,new Vector3(0,.93,0)),0)
  assert.ok(window(.3,0)>.7)
  assert.ok(window(.3,.39)>.96)
  assert.equal(window(.3,.81),0)
  const inwards=Array.from({length:101},(_,i)=>window(.6-.004*i,i/100))
  const back=Array.from({length:101},(_,i)=>window(.6-.004*(100-i),(100-i)/100))
  assert.deepEqual(inwards,back.reverse())
  for(let i=1;i<inwards.length;i++)assert.ok(Math.abs(inwards[i]-inwards[i-1])<.07)
  for(const surface of ['slice','surface'] as const)
    assert.equal(cranialExposure({...state,surface},.35,eye,bounds),0)
  assert.equal(cranialExposure({...state,opacity:0},.35,eye,bounds),0)
  assert.equal(cranialExposure({...state,focus:'pituitary'},.35,eye,bounds),0)
})

test('travel waits for geometry, reverses in place, then lands at the original framing', () => {
  const flight = journey()
  const available = () => true
  flight.aim(lastStop)
  assert.equal(flight.advance(.5,()=>false),false)
  assert.equal(flight.position,0)
  flight.advance(.3,available)
  const x = flight.position
  assert.ok(x>0 && x<1)
  flight.aim(0)
  assert.equal(flight.position,x)
  flight.advance(.1,available)
  assert.ok(flight.position<x && flight.position>0)
  flight.aim(5)
  const crossed = new Set<number>()
  for(let i=0;i<1000 && flight.moving;i++) {
    const before = flight.position
    flight.advance(.016,available)
    assert.ok(flight.position>before && flight.position-before<.02)
    if (Number.isInteger(flight.position)) crossed.add(flight.position)
  }
  assert.deepEqual([...crossed],[1,2,3,4,5])
  flight.aim(0)
  for(let i=0;i<1000 && flight.moving;i++) flight.advance(.016,available)
  assert.equal(flight.position,0)
  flight.aim(5)
  flight.advance(0,available,true)
  assert.equal(flight.position,5)
})

test('returning to a paused event stops at the exact position between two scales', () => {
  const f=journey()
  f.seek(5)
  const paused = tourDepth({view:'brain',progress:.2,inspecting:false})
  assert.ok(paused>1 && paused<2)
  f.aim(paused)
  const steps = []
  for(let i=0;i<600 && f.moving;i++) {
    f.advance(.016,()=>true)
    if (Number.isInteger(f.position)) steps.push(f.position)
  }
  assert.deepEqual(steps,[4,3,2])
  assert.equal(f.position,paused)
  assert.equal(f.moving,false)
})

test('the selected head remains in the viewport throughout an off-center approach', () => {
  const start = { center:new Vector3(0,.84,0),span:2.3,yaw:-.2,pitch:.04,shift:-.04 }
  const target = new Vector3(.01,1.59,-.01)
  for(const aspect of [.46,1,1.78]) {
    const camera = new OrthographicCamera()
    for(let i=0;i<=120;i++){
      const pose = approach(start,target,.17,i/120,1.05,.14)
      frameCamera(camera,pose,aspect,4)
      const v = target.clone().project(camera)
      assert.ok(Math.abs(v.x)<=1 && Math.abs(v.y)<=1 && Math.abs(v.z)<1)
      if(i===120) assert.ok(Math.hypot(v.x,v.y)<1e-6)
    }
  }
})

test('the camera clears a long pan and retraces a microscopic focus without sliding away',()=>{
  const source={center:new Vector3(-.17,.78,.063),span:.003,yaw:2.99,pitch:.18,shift:0}
  for(const span of [.000016,.003,.64,2.2]){
    const target={center:new Vector3(.093,1.58,-.17),span,yaw:-2.99,pitch:-.07,shift:0}
    let previous=source
    for(let i=0;i<=240;i++){
      const t=i/240
      const forward=approach(source,target.center,target.span,t,target.yaw,target.pitch)
      const reverse=approach(target,source.center,source.span,1-t,source.yaw,source.pitch)
      assert.ok(Math.abs(forward.span-reverse.span)<1e-10)
      assert.ok(forward.center.distanceTo(reverse.center)<1e-10)
      assert.ok(forward.center.distanceTo(previous.center)<.063*forward.span)
      assert.ok(Math.abs(forward.yaw-previous.yaw)<.01)
      previous=forward
    }
    assert.deepEqual(previous.center,target.center)
    assert.equal(previous.span,span)
  }
  assert.ok(approach(source,new Vector3(.17,.78,.063),.003,.5).span>.22)
  assert.deepEqual(approach(source,source.center,source.span,.5),source)
})

test('both brain centers coincide on screen across camera angles and scales', () => {
  const head = new Vector3(.02,1.61,-.07), cortex = new Vector3(.012,-.02,.01)
  const a = {center:new Vector3(-.03,.85,-.01),span:2.5,yaw:-1.6,pitch:.34,shift:.08}
  const b = {center:new Vector3(.02,-.03,.016),span:.21,yaw:1.8,pitch:.17,shift:-.07}
  for (const aspect of [.46,1.6]) for (const t of [0,.3,.68,.74,.8,1]) {
    const [body,brain] = registerHead(a,b,head,cortex,1.22,t)
    const camera = new OrthographicCamera()
    frameCamera(camera,body,aspect,4)
    const p = head.clone().project(camera)
    frameCamera(camera,brain,aspect,.54)
    const q = cortex.clone().project(camera)
    assert.ok(Math.hypot(p.x-q.x,p.y-q.y)<1e-7)
    assert.ok(Math.abs(body.span*1.22-brain.span)<1e-7)
    if(t===0) assert.ok(a.center.distanceTo(body.center)<1e-7)
    if(t===1) assert.ok(b.center.distanceTo(brain.center)<1e-7)
  }
})

test('the round trip can be interrupted by a new destination or a manual step', () => {
  for (const text of ['Show me the cells and back', 'Zoom from the whole body down to the cells and back.']) {
    visit(destination(text,'male')!)
    assert.ok(view().roundTrip)
    assert.equal(depthOf(view()),5)
    retreat()
    assert.equal(view().roundTrip,false)
    assert.equal(depthOf(view()),4)
    visit(destination(text,'female')!)
    visit(destination('cells','female')!)
    assert.equal(view().roundTrip,false)
    assert.equal(depthOf(view()),5)
  }
  selectSystem('all')
})

test('head, brain and tissue are explicit destinations with their own return path', () => {
  selectSystem('all')
  for (const term of ['head','brain','cells']) visit(destination(term,'female')!)
  assert.equal(view().scale,'cortical')
  assert.equal(view().trail.length,3)
  retreat()
  assert.equal(view().scale,'brain')
  assert.equal(view().artery,null)
  for (const term of ['brain vessel','inside the vessel','view wall','cells']) visit(destination(term,'female')!)
  for (const place of ['wall','lumen','cutaway','brain','head','body']) {
    retreat()
    const s=view()
    assert.equal(s.artery ?? (s.head ? 'head' : s.scale), place)
  }
  assert.equal(view().trail.length,0)
})

test('the direct tissue route skips every vessel view and reverses in place', () => {
  const f=journey()
  f.seek(1)
  f.aim(5,true)
  assert.equal(f.advance(.15,n=>n!==5),false)
  assert.equal(f.position,1)
  const places = new Set()
  const step = () => {
    f.advance(.015,()=>true)
    places.add(visibleStop(f.position,f.direct))
  }
  for(let i=0;i<70;i++) step()
  const partial = f.position
  f.aim(1,true)
  step()
  assert.ok(f.position<partial && f.position>1)
  f.aim(5,true)
  for(let i=0;i<180 && f.moving;i++) step()
  assert.equal(f.position,5)
  f.aim(0,true)
  for(let i=0;i<350 && f.moving;i++) step()
  assert.deepEqual([...places],['brain','cortical','body'])
  assert.equal(f.position,0)
})

test('a vessel request can interrupt a direct tissue transition on either side', () => {
  for(const t of [.35,1.45]) {
    const f=journey()
    f.seek(1)
    f.aim(5,true)
    f.advance(t,()=>true)
    f.aim(3)
    for(let i=0;i<500 && f.moving;i++) f.advance(.02,()=>true)
    assert.equal(f.position,3)
    assert.equal(visibleStop(f.position,f.direct),'lumen')
  }
})

test('the guided sequence can be retraced one stop at a time', () => {
  selectSystem('all')
  for(let i=1;i<=lastStop;i++) {
    travel(1)
    assert.equal(depthOf(view()),i)
  }
  for(let i=lastStop-1;i>=0;i--) {
    retreat()
    assert.equal(depthOf(view()),i)
  }
  visit(destination('Show me the cells','female')!)
  assert.equal(depthOf(view()),5)
  visit(destination('left kidney','female')!)
  assert.equal(depthOf(view()),0)
  assert.equal(view().focus,'kidney_l')
  selectSystem('all')
})

test('the directed coffee journey uses source time and is reproducible on reverse seek', () => {
  for(const body of ['female','male'] as const) {
    const p = session(coffee,{body,event:'coffee',route:coffee.route,horizon:480,seconds:30,halfLife:5})
    const depth = (time: number) => { p.seek(time); return tourDepth(p.current()) }
    const frames = Array.from({length:601},(_,i)=>depth(i/20))
    assert.equal(frames[0],0)
    assert.equal(frames.at(-1),0)
    for(let d=0;d<=5;d++) assert.ok(frames.some(x=>Math.abs(x-d)<.08))
    assert.ok(frames.every((value,i)=>i===0 || Math.abs(value-frames[i-1])<.16))
    frames.reverse().forEach((n,i)=>assert.equal(depth((600-i)/20),n))
    p.seek(14)
    const before = p.current()
    visit(destination('inside the artery',body)!)
    travel(1)
    retreat()
    assert.deepEqual(p.current(),before)
  }
})
