import { useEffect, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { Icon } from './icon.tsx'
import { act, cinematic, state, update, useHuman } from './store.ts'
import { useChat } from './chat.ts'
import { MarkedInput } from './marked.tsx'

function Questions() {
  const player = useHuman(s => s.player)
  const asking = useHuman(s => s.asking && s.mode === 'readings' && (s.details || !cinematic(s)))
  const view = useHuman(s => s.frame?.view ?? '')
  const [detail, select] = useState(view)
  const { input, prompt, spans, change, submit, loading, answer, entry, selection, choose } = useChat(asking)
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
      <button id="inspect" onClick={() => { act(p => p.bookmark()); update({ asking: true }); input.current?.focus() }}>Inspect &amp; ask</button>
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
        <MarkedInput id="question" input={input} value={asking ? prompt : ''} spans={spans}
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
  const { player, frame, mode, graphics } = useHuman()
  if (!player) return null
  const { event } = player
  const { run, signal, values, comparison } = frame
  const [title, caption] = event.views[frame.view]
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
    <p id="caption">{caption}{!frame.chart && graphics && event.explanation && ' ' + event.explanation}</p>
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

function clock(minutes: number, compact = false) {
  const seconds = Math.round(minutes * 60)
  const h = Math.floor(seconds / 3600), m = Math.floor(seconds / 60) % 60, s = seconds % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  if (compact) return h ? `${h}h ${pad(m)}m` : `${m}m ${pad(s)}s`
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

export function Transport({ onChat }: { onChat?: () => void }) {
  const { player, frame } = useHuman()
  if (!player) return null
  const compact = !!onChat
  const { film, shot, minutes, run } = frame
  const time = run.track ? +frame.source.toFixed(3) + ' ' + run.unit : clock(minutes)
  const longRun=run.track&&run.clock!=='percent'&&(run.clock!=='seconds'||run.horizon>=120)&&!!player.event.depiction
  const elapsed=longRun?frame.source*(run.clock==='days'?1440:run.clock==='hours'?60:run.clock==='minutes'?1:1/60):0
  const visibleTime=elapsed>=1440?Math.floor(elapsed/1440)+'d '+Math.floor(elapsed/60)%24+'h':clock(elapsed)
  const progress = { '--played': 100 * film / player.cut.seconds + '%' } as CSSProperties
  return <footer id="transport" data-compact={compact}>
    {!compact && <Chapters />}
    <div className="line">
      <PlaybackButton compact={compact} />
      <div id="elapsed">
        <span id="time" title={compact && !run.track ? time + ' since intake' : compact && longRun ? time : undefined}>
          {compact && !run.track ? clock(minutes, true) : compact && longRun ? visibleTime : time}
        </span>
        <small id="hold">{run.track ? 'Source position' : shot.hold ? 'Hold · ' + minutes.toFixed(2) + ' min' : 'Since intake'}</small>
      </div>
      <label className="grow"><span className="sr-only">Film position in seconds</span>
        <input id="seek" type="range" value={film} min="0" max={player.cut.seconds} step="any" onKeyDown={step} style={compact ? progress : undefined}
          aria-valuetext={film.toFixed(2) + ' seconds, source ' + time} onInput={e => act(p => p.seek(Number(e.currentTarget.value)))} />
      </label>
      <span id="film">{film.toFixed(1)} / {player.cut.seconds} s</span>
      <select id="rate" aria-label="Playback speed" title={compact ? 'Playback speed' : undefined} value={frame.rate} onChange={e => act(p => p.clock.speed(Number(e.target.value), performance.now()), false)}>
        <option value="0.5">0.5×</option><option value="1">1×</option><option value="2">2×</option>
      </select>
      {onChat && <button type="button" id="open-chat" onClick={onChat} title="Ask about this moment" aria-label="Ask about this moment">
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true">
          <path d="M21 11.5C21 16.2 17.1 20 12 20a10 10 0 0 1-4.1-.9L3 21l1.3-4.8A8 8 0 0 1 3 11.5C3 6.8 6.9 3 12 3s9 3.8 9 8.5Z" />
        </svg>
      </button>}
    </div>
  </footer>
}
