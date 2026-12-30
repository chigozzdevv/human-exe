import { useLayoutEffect, useRef, useState } from 'react'
import type { Body } from '#player'
import { Prompt } from './prompt.tsx'
import { library } from '#events'
import { Atlas, BodyPicker, Surfaces } from './atlas.tsx'
import { cameraAction, setView, useAtlas } from '../viewer/atlas/state.ts'
import { Icon } from './icon.tsx'
import { Stage } from './stage.tsx'
import { Readings, Speed, Transport } from './playback.tsx'
import { Credits } from './credits.tsx'
import { sources } from './evidence.ts'
import { act, bind, choose, cinematic, edit, explore, update, useHuman } from './store.ts'

function Evidence() {
  const ref = useRef<HTMLElement>(null)
  const mode = useHuman(s => s.mode)
  const event = useHuman(s => s.player?.event)
  const preview = useHuman(s => s.preview)
  const exploring = useHuman(s => s.exploring)
  const entry = mode === 'readings' || exploring ? event?.entry : preview && library.get(preview.event)
  const track = mode === 'readings' || exploring ? event?.track : entry?.tracks[preview?.selection ?? 0]
  useLayoutEffect(() => { sources(ref.current!, entry, track) }, [entry, track])
  return <>
    <dialog id="table-dialog">
      <form method="dialog"><button>Close</button></form>
      <h2 id="table-title" />
      <table id="table" />
    </dialog>
    <dialog id="evidence" aria-labelledby="credits-title">
      <form method="dialog">
        <h2 id="credits-title">Credits</h2>
        <button aria-label="Close credits"><Icon name="close" /></button>
      </form>
      <div className="credits-content">
        <section ref={ref} id="references" />
        <Credits coffee={!entry} />
        <details><summary>Software and type licenses</summary><pre id="credits">{document.getElementById('licenses')?.textContent}</pre></details>
      </div>
    </dialog>
  </>
}

function AppMenu() {
  const menu = useRef<HTMLDivElement>(null)
  const mode = useHuman(s => s.mode)
  const graphics = useHuman(s => s.graphics)
  const sync = useHuman(s => s.sync)
  const moving = useAtlas(s => s.moving)
  const artery = useAtlas(s => s.artery)
  const movie = useHuman(cinematic)
  const exploring = useHuman(s => s.exploring)
  const animated = useAtlas(s => s.scale === 'body' || !!s.artery)
  const [message, show] = useState('')
  async function connect() {
    const status = await window.humanSync?.connect()
    if (!status) return
    show(status.error ? 'Pairing failed' : status.conflict ? 'Conflicting save' : 'Paired')
  }
  function evidence() {
    act(p => p.clock.pause(), false)
    document.querySelector<HTMLDialogElement>('#evidence')?.showModal()
  }
  return <>
    <button className="brand" aria-label="Human.exe menu" popoverTarget="app-menu">
      <svg width="31" height="33" viewBox="0 0 34 34" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M3 14.6Q3 4 13 4C23 4 21 25 30 25"/><path d="M3 20C3 9 10 6 13.3 10S20 30 27 29"/><path d="M5 25C4 15 8 10 11 13S16 30 22 31"/><path d="M10 29C8 24 8 18 10 18S13 28 15 30M19 3C25 6 23 21 31 21M25 5Q27 16 31 16M30 9L31 11"/></svg>Human<span>.exe</span>
      <Icon name="down" size={15} />
    </button>
    <div id="app-menu" popover="auto" ref={menu} onClick={e => {
      if ((e.target as Element).closest('button')) menu.current?.hidePopover()
    }}>
      {mode === 'choose' && graphics && <>
        {animated && <button onClick={() => setView({ moving: !moving })}>
          <Icon name={moving ? 'pause' : 'play'} />{moving ? 'Pause motion' : 'Resume motion'}
        </button>}
        <button onClick={() => cameraAction('reset')}><Icon name="reset" />Reset view</button>
        {!artery && <details onClick={e => e.stopPropagation()}><summary>Display</summary><Surfaces /></details>}
      </>}
      {(movie || exploring) && <>
        <button id="open-chat" onClick={() => {
          act(p => p.clock.pause(), false)
          update({ asking: 'dock', details: false })
        }}>Ask about this moment</button>
        <label className="playback-speed">Playback speed<Speed /><Icon name="down" size={14}/></label>
      </>}
      {movie && <>
        <button onClick={explore}>Explore</button>
        <button onClick={() => update({details:true})}><Icon name="info" />Measurements</button>
        <button onClick={() => act(p => p.chart(true))}>Chart</button>
        <button onClick={() => act(p => p.reset())}>Reset view</button>
      </>}
      <button id="sources" aria-haspopup="dialog" onClick={evidence}><Icon name="info" />Credits</button>
      {sync && <button onClick={connect}>{message || 'Pair device'}</button>}
    </div>
  </>
}

function ChartActions() {
  const body = useHuman(s => s.body)
  return <div className="row">
    <button onClick={explore}>Explore body</button>
    <select id="reference" aria-label="Reference body" value={body} onChange={e => choose(e.target.value as Body)}>
      <option value="female">Female</option><option value="male">Male</option>
    </select>
    <button id="edit" onClick={edit}>Edit prompt</button>
  </div>
}

function Header() {
  const mode = useHuman(s => s.mode)
  const movie = useHuman(cinematic)
  const exploring = useHuman(s => s.exploring)
  return <header>
    <AppMenu />
    {exploring ? <div className="row">
      <button className="return-event" onClick={explore}><Icon name="back" size={16} />Return to event</button>
    </div> : mode === 'readings' && !movie ? <ChartActions /> : <BodyPicker />}
  </header>
}

export function App() {
  const mode = useHuman(s => s.mode)
  const opening = useHuman(s => s.opening)
  const movie = useHuman(cinematic)
  const details = useHuman(s => s.details)
  useLayoutEffect(bind, [])
  useLayoutEffect(() => {
    if (mode === 'choose') return
    document.getElementById('play')?.focus({ preventScroll: true })
    if (matchMedia('(max-width: 800px)').matches)
      document.getElementById('stage')?.scrollIntoView({ block: 'start' })
  }, [mode])
  return <>
    <main id="app" data-mode={mode} data-opening={opening || undefined} data-movie={movie} data-details={details} className="mx-auto flex min-h-dvh max-w-[1920px] flex-col">
      <Header />
      <Atlas />
      <section id="workspace" className="grid flex-1 grid-cols-[minmax(380px,37%)_minmax(0,1fr)]">
        <div id="sidebar" className="min-w-0 self-center">
          <Prompt />
          <Readings />
        </div>
        <Stage />
      </section>
      {mode === 'readings' && !movie && <Transport />}
    </main>
    <Evidence />
  </>
}
