import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gunzipSync } from 'node:zlib'
import { readFileSync } from 'node:fs'
import { Vector3, OrthographicCamera } from 'three'
import { directed } from '#events'
import { session } from '#player'
import { orient } from '../../src/viewer/camera.ts'
import { controls } from '../../src/ui/orbit.ts'
import { prepare } from '../../src/viewer/atlas/assets.ts'
import { orbit } from '../../src/viewer/atlas/camera.ts'
import { cameraAction, retreat, selectSystem, setView, view, visit } from '../../src/viewer/atlas/state.ts'

const coffee = directed('coffee')

function setup() {
  const width = 1280, height = 800
  const window = Object.assign(new EventTarget(), { setTimeout })
  Object.defineProperty(globalThis,'window',{ configurable: true, value: window })
  const canvas = Object.assign(new EventTarget(), {
    clientWidth: width, clientHeight: height, style: {},
    getBoundingClientRect() { return { width,height,left:0,top:0 } },
    setPointerCapture() {},
  }) as unknown as HTMLCanvasElement
  function input(name: string, x: number, y: number, init = {}) {
    const event = Object.assign(new Event(name,{cancelable:true}),
      { clientX: x, clientY: y, deltaX: 0, deltaMode: 0 },init)
    canvas.dispatchEvent(event)
    return event
  }
  function screen(p: Vector3,camera: OrthographicCamera) {
    const v = p.clone().project(camera)
    return [(1+v.x)*width/2,(1-v.y)*height/2] as const
  }
  return { canvas, input, screen }
}

for (const body of ['female','male']) test(body + ' atlas keeps the head and foot under the pinch point and pans vertically', async () => {
  const { canvas, input, screen } = setup()
  const id = 'overview-'+body
  const raw = gunzipSync(readFileSync('assets/'+id+'.bin.gz'))
  const model = await prepare(Uint8Array.from(raw).buffer,id)
  const camera = orbit(canvas,()=>model,()=>{},undefined,{ manual(){},hint(){} })
  const step = () => camera.step(model,1,84)
  selectSystem('all')
  setView({ loading:false })
  try {
    for (const part of ['foot_l','brain']) {
      camera.reset(true)
      step()
      const p = model.bounds.get(part)!.getCenter(new Vector3())
      const [x,y] = screen(p,camera.camera)
      for (let i=0;i<3;i++) {
        assert.ok(input('wheel',x,y,{ctrlKey:true, deltaY:-35}).defaultPrevented)
        step()
      }
      cameraAction('in')
      const { zoom } = step()
      assert.ok(zoom>4)
      const pinned = screen(p,camera.camera)
      assert.ok(Math.hypot(pinned[0]-x,pinned[1]-y)<.01)
      const dy = part === 'brain' ? -100 : 100
      input('wheel',x,y,{deltaY:dy})
      assert.equal(step().zoom,zoom)
      assert.ok(Math.abs(screen(p,camera.camera)[1]-y+dy)<.01)
      input('wheel',x,y,{deltaY:-dy})
      step()
      if (part === 'brain') {
        input('dblclick',x,y)
        assert.equal(view().scale,'body')
        assert.equal(view().head,true)
        const head = step()
        const [cx,cy] = screen(p,camera.camera)
        assert.ok(Math.abs(cx-640)<100 && cy>85 && cy<500)
        cameraAction('in')
        const larger = step()
        assert.ok(larger.zoom>head.zoom)
        assert.equal(view().scale,'body')
        for(let i=0;i<8;i++) cameraAction('out')
        step()
        assert.equal(view().head,true)
        retreat()
        assert.equal(view().head,false)
        assert.equal(step().zoom,zoom)
        const restored=screen(p,camera.camera)
        assert.ok(Math.hypot(restored[0]-x,restored[1]-y)<.01)
        camera.reset(true)
        step()
        const chin=model.bounds.get('mandible')!.getCenter(new Vector3())
        const [jawX,jawY]=screen(chin,camera.camera)
        const press={pointerType:'mouse',button:0,pointerId:1}
        input('pointerdown',jawX,jawY,press)
        input('pointerup',jawX,jawY,press)
        await new Promise(resolve=>setTimeout(resolve,335))
        assert.equal(view().head,true)
        assert.equal(view().scale,'body')
        retreat()
      }
    }
  } finally {
    camera.destroy()
    model.dispose()
    Reflect.deleteProperty(globalThis,'window')
  }
})

test('zoom, double-click and pinch stay in the same brain, even at the limits', async () => {
  const { canvas,input }=setup()
  const bytes = gunzipSync(readFileSync('assets/brain.bin.gz'))
  const brain=await prepare(Uint8Array.from(bytes).buffer,'brain')
  selectSystem('all')
  visit({scale:'brain',key:null})
  setView({loading:false})
  const o = orbit(canvas,()=>brain,()=>{},undefined,{manual(){},hint(){}})
  const step = () => o.step(brain,1,84)
  try {
    o.reset(true)
    step()
    input('dblclick',640,400)
    assert.ok(step().zoom>1)
    for (let i=0;i<18;i++) input('wheel',640,400,{ctrlKey:true,deltaY:-42})
    assert.equal(step().zoom,14)
    for (let i=0;i<18;i++) cameraAction('out')
    assert.ok(step().zoom<1)
    assert.equal(view().scale,'brain')
    assert.equal(view().artery,null)
    assert.equal(view().focus,null)
    assert.equal(view().trail.length,1)
    retreat()
    assert.equal(view().scale,'body')
  } finally {
    o.destroy()
    brain.dispose()
    Reflect.deleteProperty(globalThis,'window')
  }
})

test('playback keeps the cursor fixed, bookmarks on focus and restores camera pan', () => {
  const { canvas, input, screen } = setup()
  const plan = { body:'female', event:'coffee', route:coffee.route, horizon:480, seconds:30, halfLife:5 } as const
  const player = session(coffee,plan)
  const release = controls(canvas,()=>player,()=>{},()=>true,()=>({x:40,y:-240,zoom:2}))
  const camera = new OrthographicCamera()
  const project = () => {
    orient(camera,[0,0,0,2,0,0],player.current().pose,1.6)
    return screen(new Vector3(.1,.6,0),camera)
  }
  try {
    const [x,y] = project()
    input('wheel',x,y,{ctrlKey:true,deltaY:-24})
    cameraAction('in')
    assert.ok(Math.hypot(project()[0]-x,project()[1]-y)<.001)
    input('wheel',x,y,{deltaY:46})
    assert.ok(Math.abs(project()[1]-y+46)<.001)
    const saved = player.snapshot()
    assert.deepEqual(session(coffee,plan,saved).current().pose,player.current().pose)
    const before = player.current().pose
    player.play(0)
    input('dblclick',x,y)
    assert.ok(player.marked && !player.current().playing)
    assert.equal(player.current().pose.zoom,before.zoom*2)
    player.restore()
    assert.deepEqual(player.current().pose,before)
    input('keydown',0,0,{key:'Home'})
    assert.deepEqual(player.current().pose,{yaw:0,pitch:0,zoom:1})
  } finally {
    release()
    Reflect.deleteProperty(globalThis,'window')
  }
})
