import { memo, useLayoutEffect, useRef } from 'react'
import { interpret } from '#assistant'
import { prepareRun } from './prepare.ts'
import { createStage } from '#viewer'
import { createAtlas } from '../viewer/atlas/index.ts'
import { setView } from '../viewer/atlas/state.ts'
import { createChart } from './chart.ts'
import { controls } from './orbit.ts'
import { Zoom } from './atlas.tsx'
import type { Elements } from './elements.ts'
import { step } from './playback.tsx'
import { act, redraw, state, update, useHuman } from './store.ts'

function mountScene() {
  const ui = Object.fromEntries([...document.querySelectorAll('[id]')].map(node => [node.id, node])) as Elements
  const chart = createChart(ui, time => act(p => p.seek(p.cut.seek(time, p.clock.film))))
  let stage: ReturnType<typeof createStage> | undefined
  let atlas:ReturnType<typeof createAtlas>|undefined
  let unavailable = '',recovering=false,timeout=0
  let timer=0
  function release() {
    clearTimeout(timer)
    prepareRun()
    atlas?.dispose()
    stage?.dispose()
    atlas=undefined
    stage=undefined
  }
  function connect() {
    try {
      stage=createStage(ui.scene,redraw)
      atlas=createAtlas(stage.renderer)
      unavailable=''
      update({graphics:true})
    } catch {
      release()
      unavailable='3D is unavailable here. The model, chart and chapter controls still work.'
      update({graphics:false})
    }
  }
  function lost(event:Event) {
    event.preventDefault()
    recovering=true
    release()
    setView({buffering:true,loading:true,error:''})
    clearTimeout(timeout)
    timeout=window.setTimeout(()=>{
      recovering=false
      unavailable='Graphics interrupted. Measurements remain available.'
      state().player.clock.pause()
      update({graphics:false,frame:state().player.current()})
      draw()
    },8000)
  }
  function restored(){
    clearTimeout(timeout)
    recovering=false
    connect()
    setView({buffering:false,loading:!!atlas,error:''})
    draw()
    anticipate()
    redraw()
  }
  connect()
  ui.scene.addEventListener('webglcontextlost',lost)
  ui.scene.addEventListener('webglcontextrestored',restored)
  function touring() {
    const {player,frame,mode} = state()
    return mode === 'readings' && !!(player.event.journey || player.event.depiction) && !frame.chart
  }
  const detach = controls(ui.scene, () => state().player, redraw, () => state().mode === 'readings', p => touring() ? undefined : stage?.subjectAt(p))
  function draw() {
    if(recovering)return
    const { player, mode, frame } = state()
    const watching = mode === 'readings'
    if (!watching) {
      ui.scene.hidden = !atlas
      ui.scene.style.visibility = ''
      ui.chart.hidden = ui.view.hidden = ui['stage-bottom'].hidden = true
      ui.notice.textContent = atlas ? '' : unavailable
      atlas?.show(frame.body, state().exploring ? player.event.journey?.sample(frame) : undefined,undefined,
        state().exploring ? player.event.depiction?.sample(frame) : undefined)
      return
    }
    if (atlas && touring()) {
      ui.scene.hidden = false
      ui.scene.style.visibility = ''
      ui.chart.hidden = ui['stage-bottom'].hidden = true
      ui.view.hidden = false
      ui.view.textContent = 'Chart'
      ui.scale.textContent = ''
      ui.notice.textContent = ''
      atlas.show(frame.body,player.event.journey?.sample(frame),frame,player.event.depiction?.sample(frame),player.event.journey?.place?.(frame))
      return
    }
    if (atlas?.hide()) stage?.resize()
    const active = player.event
    const pose = frame
    const subject = active.subject?.(pose)
    let charting = frame.chart || !stage || !subject
    let info, error = unavailable
    if (stage && subject && !charting) {
      ui.scene.hidden = false
      try {
        info = stage.draw(active, pose, subject, performance.now())
        if (info.error) error = info.error
      } catch { error = 'The 3D view could not render.' }
      if (error) charting = true
    }
    ui.scene.hidden = pose.chart || !stage || !subject
    ui.scene.style.visibility = charting || info?.loading || error ? 'hidden' : ''
    ui.chart.hidden = !charting
    ui['stage-bottom'].hidden = charting || !stage || !!info?.loading
    ui.view.hidden = !stage || !(subject || active.depiction) || !!error
    const text = (el: HTMLElement, value: string) => { if (el.textContent !== value) el.textContent = value }
    text(ui.view, charting ? '3D view' : 'Chart')
    text(ui.notice, info?.loading && subject ? 'Loading ' + subject.source + '…' : '')
    text(ui.scale, charting ? error ? 'Chart · 3D unavailable' : 'Chart / ' + (active.track?.kind ?? 'Model') :
      subject ? subject.scale + ' / ' + subject.source + ' · Illustration' : '')
    if (charting) chart.update(frame, active.signals)
    else if (info?.label) {
      ui.measure.style.width = info.width.toFixed(1) + 'px'
      text(ui.distance, info.label)
    }
  }
  function anticipate(){
    clearTimeout(timer)
    const {mode,exploring,prompt,selection,frame}=state()
    function clear(){
      prepareRun()
      atlas?.anticipate()
    }
    const {connection}=navigator as Navigator & {connection?:{saveData?:boolean,effectiveType?:string}}
    if(!atlas||mode!=='choose'||exploring||!prompt.trim()||connection?.saveData||connection?.effectiveType?.includes('2g')){
      clear()
      return
    }
    const boundary=/[\s.,?!]$/.test(prompt)
    timer=window.setTimeout(()=>{
      try {
        const {plan}=interpret(prompt,frame.body,selection)
        if(boundary&&!plan)timer=window.setTimeout(clear,210)
        else atlas?.anticipate(prepareRun(plan))
      } catch {
        clear()
      }
    },boundary?0:210)
  }
  const unsubscribe = useHuman.subscribe((s, prev) => {
    if (s.frame !== prev.frame || s.mode !== prev.mode) draw()
    if(s.prompt!==prev.prompt||s.mode!==prev.mode||s.exploring!==prev.exploring||
      s.selection!==prev.selection||s.frame.body!==prev.frame.body)anticipate()
  })
  draw()
  anticipate()
  return {
    table() {
      act(p => p.clock.pause(), false)
      const { player, frame } = state()
      chart.showTable(frame, player.event.signals)
    },
    dispose() {
      unsubscribe()
      detach()
      ui.scene.removeEventListener('webglcontextlost',lost)
      ui.scene.removeEventListener('webglcontextrestored',restored)
      clearTimeout(timeout)
      release()
    },
  }
}

function PlaybackZoom() {
  const visible = useHuman(s => s.mode === 'readings' && s.graphics && !s.frame.chart && !!(s.player.event.subject || s.player.event.depiction))
  return visible ? <Zoom /> : null
}

export const Stage = memo(function Stage() {
  const scene = useRef<ReturnType<typeof mountScene> | null>(null)
  useLayoutEffect(() => {
    scene.current = mountScene()
    return () => scene.current?.dispose()
  }, [])
  return <section id="stage" aria-label="Visual stage">
    <canvas id="scene" tabIndex={0} aria-label="3D view. Tap the head to frame it. Drag to rotate, scroll or Shift-drag to pan, pinch or double-click to zoom. Use named controls to change views. Escape goes back. Home resets the camera." />
    <div id="chart" hidden>
      <div id="chart-label" />
      <svg id="plot" viewBox="0 0 560 340" role="img" aria-label="Values over source time. Use the elapsed time slider or open the table.">
        <g id="ticks" />
        <path id="curve" /><path id="comparison" />
        <line id="marker" y1="26" y2="287" />
        <circle id="point" r="5" /><circle id="second" r="5" />
      </svg>
      <div className="row">
        <button id="values" onClick={() => scene.current?.table()}>Table of values</button>
        <label className="grow"><span id="axis">Elapsed minutes</span>
          <input id="minutes" type="range" min="0" step="1" defaultValue="0" onKeyDown={step} />
        </label>
      </div>
    </div>
    <PlaybackZoom />
    <div id="stage-top" className="line">
      <small id="scale" />
      <button id="view" hidden onClick={() => act(p => p.chart(!p.current().chart))}>Chart</button>
    </div>
    <div id="stage-bottom" className="line">
      <div className="bar"><span id="measure" /><span id="distance" /></div>
      <button id="reset" onClick={() => act(p => p.reset())}>Reset view</button>
    </div>
    <p id="notice" role="status" />
  </section>
})
