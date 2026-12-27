import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { reply } from '#assistant'
import { direct } from '../assistant/boundless.ts'
import { Icon } from './icon.tsx'
import { act, redraw, state, update, useHuman } from './store.ts'

const views = { body: 'Body', gut: 'Intestine', blood: 'Circulation', brain: 'Brain', cell: 'Cell', surface: 'Cell surface', receptor: 'A₂A receptor', liver: 'Liver' }
const recorded = [['Current value', 'What is the current value?'], ['Compare', 'Compare'], ['Replay 0.5×', 'Replay run at half speed']]
const directed = [['Last 30 min', 'What changed in the last 30 minutes?'], ['Replay brain 0.5×', 'Replay brain 0.5×'],
  ['Go to 2 h', 'Go to two hours'], ['Inside this cell?', 'How much is inside that neuron?']]

function Questions() {
  const player = useHuman(s => s.player)
  const asking = useHuman(s => s.asking)
  const assistant = useHuman(s => s.assistant)
  const answer = useHuman(s => s.answer)
  const view = useHuman(s => s.frame.view)
  const [detail, select] = useState('body')
  const question = useRef<HTMLInputElement>(null)
  const request = useRef<AbortController|null>(null)
  useEffect(()=>()=>request.current?.abort(),[asking,player])
  const isTrack = !!player.event.track
  useEffect(() => { if (Object.hasOwn(views, view)) select(view) }, [view])
  useEffect(() => {
    if (asking) question.current?.focus({ preventScroll: true })
    else if (question.current) question.current.value = ''
  }, [asking])
  useEffect(() => {
    if (!asking) return
    const id = requestAnimationFrame(() => {
      document.getElementById(answer ? 'answer' : 'ask')?.scrollIntoView({ block: 'nearest' })
    })
    return () => cancelAnimationFrame(id)
  }, [asking, answer])
  async function ask(value: string, remote = false) {
    if (!value.trim()) return
    request.current?.abort()
    const id = request.current = new AbortController()
    act(p => p.clock.pause())
    question.current!.value = value
    const captured = player.snapshot()
    if (remote) update({ answer: 'Checking the scene…' })
    try {
      const command = remote ? await direct(value, player,id.signal) : value
      if (id.signal.aborted || id !== request.current || player !== state().player || !state().asking) return
      if (remote && JSON.stringify(captured) !== JSON.stringify(player.snapshot())) {
        update({ answer: 'The scene changed. Ask again at the new position.' })
        return
      }
      const answer = reply(player, command, performance.now())
      update({ answer, frame: player.current() })
      redraw()
    } catch (error) {
      if (!id.signal.aborted && id === request.current && player === state().player && state().asking) update({ answer: error instanceof Error ? error.message : 'That action is unavailable.' })
    }
  }
  return <>
    <div className="row">
      <button id="inspect" onClick={() => { act(p => p.bookmark()); update({ asking: true }); question.current?.focus() }}>Inspect &amp; ask</button>
      <button id="restore" className="primary" hidden={!player.marked} onClick={() => {
        request.current?.abort()
        act(p => p.restore())
        update({ asking: false })
        document.getElementById('inspect')?.focus({ preventScroll: true })
      }}>Return</button>
    </div>
    <section id="questions" hidden={!asking}>
      <div className="row" hidden={isTrack}>
        <select id="detail" aria-label="Inspect a view" value={detail} onChange={e => select(e.target.value)}>
          {Object.entries(views).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
        <button id="open-view" onClick={() => act(p => p.inspect(detail))}>Inspect</button>
      </div>
      <form id="ask" className="row" onSubmit={e => { e.preventDefault(); void ask(question.current!.value) }}>
        <input id="question" ref={question} aria-label="Ask about this moment" required maxLength={240}
          placeholder={isTrack ? 'What is the current value?' : 'Where is the caffeine now?'} />
        <button>Ask</button>
      </form>
      <p id="answer" role="status">{answer}</p>
      {assistant && <button className="mt-2 text-xs" onClick={() => ask(question.current!.value, true)}
        title="Share this question, event, time, view and signal names with Boundless">Ask with Boundless</button>}
      {[recorded, directed].map((group, i) => <div key={i} className="row examples" id={i ? 'directed' : 'recorded'} hidden={isTrack === !!i}>
        {group.map(([text, query]) => <button key={text} data-ask={query} onClick={() => ask(query)}>{text}</button>)}
      </div>)}
    </section>
  </>
}

const number = (value?: number | null) => value == null ? 'Unavailable' : String(+value.toPrecision(6))
function Chapters() {
  const { player, frame:{shot} } = useHuman()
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
  if (!state().player.event.track || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return
  e.preventDefault()
  act(p => p.step(e.key === 'ArrowLeft' ? -1 : 1))
}

export function PlaybackButton({ compact }: { compact: boolean }) {
  const action = useHuman(({ frame, player }) =>
    frame.playing ? 'Pause' : frame.film === player.cut.seconds ? 'Restart' : 'Play')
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
