import { useEffect, useState } from 'react'
import { catalog, systems } from '../viewer/atlas/catalog.ts'
import { stops, type Stop } from '../viewer/atlas/journey.ts'
import type { Destination } from '../viewer/atlas/request.ts'
import { cameraAction, overview, retreat, setView, toDepth, useAtlas, visit, type View } from '../viewer/atlas/state.ts'
import { act, choose, state, useHuman } from './store.ts'
import { Icon } from './icon.tsx'

export function BodyPicker() {
  const body = useHuman(s => s.body)
  const playingEvent = useHuman(s => s.mode === 'readings')
  const scale = useAtlas(s => s.scale)
  const focus = useAtlas(s => s.focus)
  if (!playingEvent && (scale !== 'body' || focus)) return null
  return <div className="body-picker" role="group" aria-label="Reference body">
    {(['female', 'male'] as const).map(id => <button key={id} aria-pressed={id === body} onClick={() => choose(id)}>
      <Icon name={id} size={16} />{id === 'female' ? 'Female' : 'Male'}
    </button>)}
  </div>
}

export function identify(s: View) {
  const { player,frame,exploring } = state()
  if (s.movingCamera || s.roundTrip) return cues[s.displayed]
  if (s.head) return 'Head · You’re looking through the face and skull. Choose View brain to isolate the brain.'
  if (s.artery) {
    const place = {
      cutaway:'A small brain vessel cut open to show red blood cells. The opening is 72 µm across.',
      lumen:'Inside a brain arteriole. The red discs are blood cells moving along the vessel.',
      wall:'The colored bands show the layers of the vessel wall. Tap a band for its name.',
    }
    return place[s.artery]+' · Illustration'
  }
  if (s.focus==='synapse')return 'Two surfaces at an H01 contact classified as inhibitory. The teal axon faces the peach neuron. The scan doesn’t show a drug acting here.'
  if (s.focus) return catalog.get(s.focus)?.label ?? s.focus
  if (s.scale === 'cortical' && exploring && player?.event.journey) return 'The peach neuron and red capillaries are from H01. Gold illustrates transfer through the surrounding tissue.'
  if (s.scale === 'cortical') return 'The peach neuron and red capillaries come from one H01 cortical sample. Ask to see a synapse for a closer view.'
  const name = s.scale === 'brain' ? 'Brain · Allen female reference' : systems[s.system]
  if (exploring && player?.event.track && frame.run.track) {
    const { run } = frame
    const regions = player.event.regions
    const values = run.fields.filter(f => regions?.[run.track.groups[f.group].name] ===
      (s.scale === 'brain' ? 'brain' : s.system)).map(f => {
      const v = frame.values[f.key]
      return f.label + ' · ' + (v==null ? 'Unavailable' : +v.toPrecision(5)+' '+f.unit)
    })
    if (values.length) return name+' · Model at '+frame.sampled+' '+run.unit+'\n'+values.join('\n')
  }
  return name + (s.system === 'vessels' && s.scale === 'body' ? ' · Resting model · 5.8 L/min' : '')
}

export function Surfaces() {
  const { surface, opacity, depth, scale, focus } = useAtlas()
  const slice = surface === 'slice'
  const cell = scale === 'cortical' && !focus
  return <div className="surface-strip" role="group" aria-label="Anatomy display">
    {(['glass', 'surface', 'slice'] as const).map(key => cell && key === 'glass' ? null :
      <button key={key} data-surface={key} aria-pressed={key === (cell && surface === 'glass' ? 'surface' : surface)}
        aria-label={key === 'slice' ? 'Section' : key === 'surface' ? 'Surface' : 'Glass'}
        onClick={() => setView(key === 'slice' ? { surface: key, route: null } : { surface: key })}><Icon name={key} size={18} />
        <span>{key === 'slice' ? 'Section' : key === 'surface' ? 'Surface' : 'Glass'}</span></button>)}
    {(slice || !cell && surface === 'glass') && <label className="adjust">
      <input type="range" min={slice || !focus ? 0 : 1} max={100} value={slice ? depth : opacity} aria-label={slice ? 'Section depth' : 'Opacity'}
        onChange={e => setView(slice ? { depth: +e.target.value } : { opacity: +e.target.value })} />
      <output>{slice ? depth : opacity}%</output>
    </label>}
  </div>
}

const titles: Record<Stop,string> = {
  body:'Body', brain:'Brain', cutaway:'Brain vessel', lumen:'Inside vessel', wall:'Vessel wall', cortical:'Brain cells',
}
const cues: Record<Stop,string> = {
  body:'Whole body', brain:'Brain', cutaway:'A small vessel in the brain',
  lumen:'Red blood cells in motion', wall:'Layers of the vessel wall', cortical:'A neuron and nearby capillaries',
}
function place(s: Pick<View,'focus'|'head'|'artery'|'scale'|'system'>) {
  if (s.focus) return catalog.get(s.focus)?.label ?? s.focus
  if (s.head) return 'Head'
  if (s.scale==='body') return systems[s.system]
  return titles[s.artery ?? s.scale]
}

function SceneCue({label}:{label:string}) {
  const [detail,show]=useState<string>()
  const current=useHuman(s=>!s.frame || s.frame.playing ? '' : [s.player.event.id,s.frame.film,s.frame.view,s.frame.body,s.frame.signal,s.frame.inspecting].join('/'))
  useEffect(()=>{ if (!current) show(undefined) },[current])
  const [anchor,remember]=useState('')
  function toggle() {
    if (detail && anchor===current) return show(undefined)
    act(p=>p.clock.pause())
    const {frame,player}=state()
    if (!player) return
    remember([player.event.id,frame.film,frame.view,frame.body,frame.signal,frame.inspecting].join('/'))
    show(player.event.journey?.detail(frame) ?? player.event.depiction?.sample(frame).detail)
  }
  return <div className="location scene-label">
    <button type="button" className="scene-cue" aria-expanded={!!detail && anchor===current} title="Pause and explain this moment" onClick={toggle}>{label}</button>
    {detail && anchor===current && <div role="status" className="scene-detail">{detail}</div>}
  </div>
}

function Location() {
  const s = useAtlas()
  const movie = useHuman(h => h.mode==='readings')
  const cue = useHuman(h => h.mode==='readings' && h.player && !h.caption ? h.player.event.journey?.cue(h.frame) ?? h.player.event.depiction?.sample(h.frame).cue ?? '' : '')
  if (s.loading || s.error) return null
  if (movie) return cue ? <SceneCue label={cue}/> : null
  if (s.roundTrip) {
    const label = cues[s.displayed]
    return <div className="location guided" role="status">
      <span>{label}</span>
      <button type="button" title="Stop here" aria-label="Stop here" onClick={() => toDepth(stops.indexOf(s.displayed))}><Icon name="pause" size={16}/></button>
    </div>
  }
  if ((overview(s) || s.whole) && !s.movingCamera) return null
  const previous = s.trail.at(-1)
  const target = place(s)
  const from = s.displayed==='body' && previous?.head ? 'Head' : titles[s.displayed]
  const action = (label:string, destination:Destination) =>
    <button type="button" className="destination" onClick={() => visit(destination)}>{label}<Icon name="open" size={14} /></button>
  return <nav className="location" aria-label="Explore anatomy" onKeyDown={e => { if (e.key==='Escape') retreat() }}>
    <button type="button" className="step-back" onClick={retreat} aria-label="Back" title={previous ? 'Back to '+place(previous) : 'Back'}>
      <Icon name="back" size={17} />
    </button>
    <strong aria-live="polite">{s.movingCamera && from!==target && !(target==='Full body' && from==='Body') &&
      <span className="origin">{from}<Icon name="next" size={14}/></span>}{target}</strong>
    {!s.movingCamera && !s.focus && <>
      {s.head && action('View brain',{ scale:'brain',key:null })}
      {s.scale==='brain' && !s.artery && <>
        {action('Blood vessel',{ artery:'cutaway' })}
        {action('Cells',{ scale:'cortical',key:null })}
      </>}
      {s.artery==='cutaway' && action('Go inside',{ artery:'lumen' })}
      {s.artery==='lumen' && action('View wall',{ artery:'wall' })}
      {s.artery==='wall' && action('Brain cells',{ scale:'cortical',key:null })}
    </>}
  </nav>
}

export function Atlas() {
  const { hint,error,loading,buffering,revision,movingCamera } = useAtlas()
  const mode = useHuman(s => s.mode)
  const preparing = useHuman(s => !!s.caption?.preparing)
  const graphics = useHuman(s => s.graphics)
  const tour = useHuman(s => !!s.player && !!(s.player.event.journey || s.player.event.depiction) && !s.frame.chart)
  if (!graphics || mode==='readings' && !tour) return null
  return <section id="choose" aria-label="Explore anatomy" aria-busy={loading || buffering || movingCamera}>
    <Location />
    {error ? <div className="load load-error" role="status">
      <button onClick={() => setView({ revision:revision+1 })}>{error}</button>
    </div> : (loading || buffering) && !preparing && <div className="load model-pending" role="status">
      <span className="sr-only">Loading human model</span>
    </div>}
    {hint && !movingCamera && <div className="identify" role="status" style={{
      left:'clamp(min(130px, 42vw), '+hint.x+'px, calc(100% - min(130px, 42vw)))',
      top:Math.max(82,hint.y-15),
    }}>{hint.text}</div>}
    {mode==='choose' && <Zoom />}
  </section>
}

export function Zoom() {
  return <div className="zoom" role="group" aria-label="Zoom">
      <button title="Zoom in" aria-label="Zoom in" onClick={() => cameraAction('in')}><Icon name="plus" size={20} /></button>
      <button title="Zoom out" aria-label="Zoom out" onClick={() => cameraAction('out')}><Icon name="minus" size={20} /></button>
  </div>
}
