import { memo, useEffect, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { Icon } from './icon.tsx'
import { act, cinematic, edit, primeVoice, state, toggleVoice, update, useHuman } from './store.ts'
import type { Caption } from '../narration/index.ts'
import { useChat } from './chat.ts'
import { MarkedInput } from './marked.tsx'

function Questions() {
  const player = useHuman(s => s.player)
  const asking = useHuman(s => s.asking === 'details' && s.mode === 'readings' && (s.details || !cinematic(s)))
  const view = useHuman(s => s.frame?.view ?? '')
  const [detail, select] = useState(view)
  const { input, prompt, spans, corrections, change, submit, loading, answer, entry, selection, choose } = useChat(asking)
  useEffect(() => { select(view) }, [view])
  useEffect(() => {
    if (asking) input.current?.focus({ preventScroll: true })
  }, [asking, input])
  useEffect(() => {
    if (!asking) return
    const id = requestAnimationFrame(() => {
      document.getElementById(answer ? 'answer' : 'ask')?.scrollIntoView({ block: 'nearest' })
    })
    return () => cancelAnimationFrame(id)
  }, [asking, answer])

  if (!player) return null
  const views = Object.entries(player.event.views)
  return <>
    <div className="row">
      <button id="inspect" onClick={() => { act(p => p.bookmark()); update({ asking: 'details' }); input.current?.focus() }}>Inspect &amp; ask</button>
      <button id="restore" className="primary" hidden={!player.marked} onClick={() => {
        change('')
        act(p => p.restore())
        update({ asking: false })
        document.getElementById('inspect')?.focus({ preventScroll: true })
      }}>Return</button>
    </div>
    <section id="questions" hidden={!asking}>
      <div className="row" hidden={!!player.event.track}>
        <select id="detail" aria-label="Inspect a view" value={detail} onChange={e => select(e.target.value)}>
          {views.map(([id, [name]]) => <option key={id} value={id}>{name}</option>)}
        </select>
        <button id="open-view" onClick={() => act(p => p.inspect(detail))}>Inspect</button>
      </div>
      {entry && <select aria-label="Choose a preparation" value={selection} onChange={e => choose(Number(e.target.value))}>
        {entry.tracks.map((t, i) => <option key={i} value={i}>{t.title}</option>)}
      </select>}
      <form id="ask" className="row" onSubmit={e => { e.preventDefault(); void submit() }}>
        <MarkedInput id="question" input={input} value={asking ? prompt : ''} spans={spans} corrections={corrections}
          change={change} submit={submit} label="Ask about this moment" placeholder="Ask about this moment…" />
        <button disabled={!prompt.trim() || loading || !!spans.length} title="Send to Boundless with the current scene">{loading ? 'Asking…' : 'Ask'}</button>
      </form>
      <p id="answer" role="status">{answer}</p>
    </section>
  </>
}

const number = (value?: number | null) => value == null ? 'Unavailable' : String(+value.toPrecision(6))
function Chapters() {
  const { player, frame } = useHuman()
  if (!player) return null
  const { shot } = frame
  const chapters = Object.entries(player.event.chapters).filter(([key]) => player.cut.intervals.some(s => s.id === key))
  return <div id="chapters" className="row" role="group" aria-label="Replay chapter">
      {chapters.map(([key, title]) => <button key={key} data-chapter={key} aria-label={'Replay ' + title}
        aria-current={shot.chapter === key} onClick={() => {
          update({details:false})
          act(p => p.replay(key,p.clock.rate,performance.now()))
        }}>{title}</button>)}
    </div>
}

export function Readings() {
  const { player, frame, mode, graphics, details } = useHuman()
  if (!player) return null
  const { event } = player
  const { run, signal, values, comparison } = frame
  const [title, caption] = event.views[frame.view]
  const explanation = details && !frame.chart ? event.journey?.detail(frame) ?? event.depiction?.sample(frame).detail : undefined
  const unit = event.signals[signal][1]
  const digits = unit === 'mg/L' ? 3 : 2
  const recorded = !!run.track
  const field = run.channels?.[signal]
  const branch = run.track ? run.fields.filter(f => f.group === field?.group && f.key !== signal)
    .map(f => f.name + ' · ' + number(values[f.key])).join(' / ') : run.halfLife + ' h baseline' +
      (comparison ? ' / ' + comparison.halfLife + ' h · ' + frame.other![signal].toFixed(digits) + ' ' + unit : '')
  const peak = run.track ? [field?.statistic, 'Sample ' + frame.sampled + ' ' + run.unit].filter(Boolean).join(' · ')
    : 'Model peak · ' + run.peak.toFixed(2) + ' min' + (comparison ? ' vs ' + comparison.peak.toFixed(2) + ' min' : '')
  return <section id="readings" hidden={mode !== 'readings'}>
    <button className="dismiss-details" onClick={() => update({details:false})}>Close</button>
    <small id="kind">{event.track ? event.name + ' / ' + event.track.kind : event.name + ' / ' + event.route + ' · Model'}</small>
    <h1 id="title" tabIndex={-1}>{title}</h1>
    <p id="caption">{explanation ?? caption}{!explanation && !frame.chart && graphics && event.explanation && ' ' + event.explanation}</p>
    <div className="metrics">
      <select id="signal" aria-label="Quantity" value={signal} onChange={e => act(p => p.signal(e.target.value))}>
        {Object.entries(event.signals).map(([key, [label]]) => <option key={key} value={key}>{label}</option>)}
      </select>
      <div className="value"><span id="value">{recorded ? number(values[signal]) : values[signal]!.toFixed(digits)}</span> <span id="unit">{unit}</span></div>
      <div id="branch">{branch}</div>
      <label className="line" hidden={recorded}>Compare half-life
        <select id="compare" value={comparison?.halfLife ?? ''} onChange={e => act(p => p.compare(Number(e.target.value) || null))}>
          <option value="">Off</option><option value="3">3 h</option><option value="8">8 h</option>
        </select>
      </label>
      <p id="peak">{peak}</p>
    </div>
    {graphics && !frame.chart && (event.subject || event.depiction) && <Chapters />}
    <Questions key={event.id + '-' + event.selection} />
  </section>
}

function clock(minutes: number) {
  const seconds = Math.round(minutes * 60)
  const h = Math.floor(seconds / 3600), m = Math.floor(seconds / 60) % 60, s = seconds % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return [h, m, s].map(pad).join(':')
}
export function step(e: KeyboardEvent<HTMLInputElement>) {
  if (!state().player?.event.track || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return
  e.preventDefault()
  act(p => p.step(e.key === 'ArrowLeft' ? -1 : 1))
}

export function PlaybackButton({ compact }: { compact: boolean }) {
  const action = useHuman(({ frame, player }) =>
    frame?.playing ? 'Pause' : frame && frame.film === player.cut.seconds ? 'Restart' : 'Play')
  function toggle() {
    if (!state().frame?.playing) primeVoice()
    if (state().exploring) update({mode:'readings', exploring:false})
    act(p => p.clock.playing ? p.clock.pause() : p.play(performance.now()))
  }
  return <button id="play" type="button" className={compact ? undefined : 'primary'} title={compact ? action : undefined} onClick={toggle}>
    {compact ? <>
      <Icon name={action === 'Pause' ? 'pause' : action === 'Restart' ? 'reset' : 'play'} size={20} />
      <span className="sr-only">{action}</span>
    </> : action}
  </button>
}

export function Speed() {
  const rate = useHuman(s => s.frame?.rate ?? 1)
  return <select id="rate" aria-label="Playback speed" value={rate}
    onChange={e => act(p => p.clock.speed(Number(e.target.value), performance.now()), false)}>
    <option value="0.5">0.5×</option><option value="1">1×</option><option value="2">2×</option>
  </select>
}

const Narration = memo(function Narration({ text, focus, words, preparing, spoken }: Caption & { spoken: boolean }) {
  const start = text.indexOf(focus)
  const end = start + focus.length
  return <p className="narration">
    <span className="sr-only" aria-live={spoken && !preparing ? 'off' : 'polite'}>{text}</span>
    <span aria-hidden="true" key={text}>
      {Array.from(text.matchAll(/\S+/g), ({ 0: word, index }, i) => {
        const from = Math.max(0, start - index)
        const to = Math.min(word.length, end - index)
        return <span key={index} data-pending={i >= words || undefined}>
          {i > 0 && ' '}{from < to ? <>{word.slice(0, from)}<em>{word.slice(from, to)}</em>{word.slice(to)}</> : word}
        </span>
      })}
    </span>
  </p>
})

function filmTime(seconds: number) {
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0')
}

export function NarrationButton() {
  const speech = useHuman(s => s.speech)
  const muted = useHuman(s => s.muted)
  const silent = useHuman(s => s.silent)
  const opening = useHuman(s => s.opening)
  if (!speech) return null
  const label = silent ? 'Retry narration' : muted ? 'Unmute narration' : 'Mute narration'
  return <button type="button" id="sound" onClick={toggleVoice} aria-label={label} title={label}>
    <Icon name={muted || silent ? 'muted' : 'sound'} size={opening ? 21 : 18}/>
  </button>
}

export function Transport({ compact = false }: { compact?: boolean }) {
  const { player, frame, caption, speech, muted, silent, exploring } = useHuman()
  if (!player) return null
  const { film, shot, minutes, run } = frame
  const time = run.track ? +frame.source.toFixed(3) + ' ' + run.unit : clock(minutes)
  const progress = { '--played': 100 * film / player.cut.seconds + '%' } as CSSProperties
  const slider = <label className="grow"><span className="sr-only">Film position in seconds</span>
    <input id="seek" type="range" value={film} min="0" max={player.cut.seconds} step="any" onKeyDown={step} style={compact ? progress : undefined}
      aria-valuetext={film.toFixed(2) + ' seconds, source ' + time} onInput={e => act(p => p.seek(Number(e.currentTarget.value)))} />
  </label>
  return <footer id="transport" data-compact={compact}>
    {!compact && <Chapters />}
    {compact && caption && !exploring && <Narration {...caption} spoken={speech && !muted && !silent} />}
    <div className="line">
      {compact && slider}
      <PlaybackButton compact={compact} />
      <div id="elapsed">
        <span id="time" title={compact ? time + (run.track ? ' in source' : ' since intake') : undefined}>
          {compact ? <>{filmTime(film)}<span> / {filmTime(player.cut.seconds)}</span></> : time}
        </span>
        {!compact && <small id="hold">{run.track ? 'Source position' : shot.hold ? 'Hold · ' + minutes.toFixed(2) + ' min' : 'Since intake'}</small>}
      </div>
      {compact ? <>
        {!exploring && <NarrationButton />}
        <button type="button" id="edit" onClick={edit} title="Edit prompt" aria-label="Edit prompt"><Icon name="edit" size={18}/></button>
      </> : <>
        {slider}
        <span id="film">{film.toFixed(1)} / {player.cut.seconds} s</span>
        <Speed />
      </>}
    </div>
  </footer>
}
