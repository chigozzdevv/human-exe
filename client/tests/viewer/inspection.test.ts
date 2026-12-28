import test from 'node:test'
import assert from 'node:assert/strict'
import { interpret,reply } from '#assistant'
import { resolve } from '#events'
import { session,type Player } from '#player'
import { inspection } from '../../src/viewer/molecular/inspection.ts'

function start(){
  const player=session(resolve('ethanol',0),interpret('ethanol','female',0).plan!)
  player.seek(4)
  player.orbit(.52,-.37,1.64,.12,.14)
  return player
}

function capture(player:Player){
  const frame=player.current()
  return {frame,observation:player.event.depiction!.sample(frame)}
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
    for(let i=1;i<4;i++)travel.sample(60*i,false)
    const part=travel.sample(240,false)!
    assert.ok(part.weight>0&&part.weight<1)
    assert.ok(part.base.frame.pose.zoom>host.frame.pose.zoom)
    assert.equal(part.base.frame.pose.yaw,host.frame.pose.yaw)
    reply(player,'Go back',240)
    const back=capture(player)
    travel.select(detail,back)
    const reversed=travel.sample(240,false)!
    assert.equal(reversed.entering,false)
    assert.equal(reversed.weight,part.weight)
    assert.deepEqual(reversed.base.frame.pose,part.base.frame.pose)
    assert.ok(travel.sample(300,false)!.progress<part.progress)
    for(let i=6;i<11;i++)travel.sample(i*60,false)
    assert.equal(travel.sample(660,false),undefined)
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
    assert.equal(travel.sample(60,action==='reduce'),undefined,action)
  }
})

test('a completed inspection returns from full magnification without changing sample time',()=>{
  const player=start(),travel=inspection()
  const host=capture(player)
  reply(player,'Show me the molecular level',0)
  const detail=capture(player)
  travel.select(host,detail)
  let last=0
  for(let i=0;i<15;i++){
    const frame=travel.sample(i*65,false)!
    assert.ok(frame.progress>=last)
    assert.equal(frame.base.frame.source,host.frame.source)
    last=frame.progress
  }
  assert.equal(travel.sample(975,false),undefined)
  player.restore()
  travel.select(detail,capture(player))
  assert.equal(travel.sample(1000,false)!.weight,1)
  for(let i=1;i<16;i++)travel.sample(1000+i*65,false)
  assert.equal(travel.sample(2100,false),undefined)
})
