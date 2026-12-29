import { tourHelp } from '../assistant/tour.ts'
import { recordingHelp } from '../assistant/recording.ts'
import { directedView,returning } from '../assistant/reply.ts'
import { followRequest } from '../assistant/follow.ts'
import { asksWhere } from '../assistant/orientation.ts'
import { sampleRequest } from '../assistant/solution.ts'
import { requestedPlace } from '../simulation/activity.ts'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { find, library } from '#events'
import { interpret, reply } from '#assistant'
import { direct } from '../assistant/boundless.ts'
import { act, cinematic, explore, start, state, update, useHuman } from './store.ts'
import { destination } from '../viewer/atlas/request.ts'
import { cameraAction, overview, retreat, selectSystem, useAtlas, view, visit } from '../viewer/atlas/state.ts'
import { identify } from './atlas.tsx'
import { Icon } from './icon.tsx'
import { PlaybackButton, Transport } from './playback.tsx'

function useIdlePlayback(enabled: boolean) {
  const [idle, setIdle] = useState(false)
  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    const options = { capture: true, passive: true, signal: controller.signal }
    let timer: number
    function wake(e?: Event) {
      setIdle(false)
      clearTimeout(timer)
      if (e instanceof PointerEvent && e.buttons) return
      timer = window.setTimeout(() => setIdle(true), 3000)
    }
    for (const type of ['pointermove', 'pointerdown', 'pointerup', 'pointercancel', 'wheel', 'keydown', 'focusin', 'change'])
      window.addEventListener(type, wake, options)
    wake()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [enabled])
  return enabled && idle
}

export function useInterpretation() {
  const prompt = useHuman(s => s.prompt)
  const body = useHuman(s => s.frame.body)
  const selection = useHuman(s => s.selection)
  return useMemo(() => interpret(prompt, body, selection), [prompt, body, selection])
}

function setPrompt(prompt: string) { update({ prompt, selection: undefined }) }
function select(id: string) {
  const entry = library.get(id)
  if (!entry) return
  const definition = find(id)
  setPrompt(definition.kind === 'directed' ? definition.title : entry.name)
}
export function Prompt() {
  const active = useHuman(s => s.mode === 'choose' || cinematic(s))
  const event = useHuman(s => s.exploring || s.mode === 'readings')
  const playing = useHuman(s => s.frame.playing)
  const playback = active && event
  const [chat, setChat] = useState(false)
  const chatting = playback && chat && !playing
  const bar = playback && !chatting
  const details = useHuman(s => s.details)
  const faded = useIdlePlayback(bar && playing && !details)
  const [response, respond] = useState('')
  const [unresolved,hold] = useState('')
  const pending=useRef<AbortController|null>(null)
  const player=useHuman(s=>s.player)
  function cancel() {
    pending.current?.abort()
    pending.current=null
  }
  useEffect(()=>cancel,[player,chatting])
  const home = useAtlas(overview)
  const revision = useAtlas(s=>s.revision)
  useEffect(() => respond(''),[revision])
  const prompt = useHuman(s => s.prompt)
  const body = useHuman(s => s.frame.body)
  const graphics = useHuman(s => s.graphics)
  const assistant = useHuman(s => s.assistant)
  const result = useInterpretation()
  const otherRun=result.fixed&&result.plan&&result.plan.selection!==player.event.selection
  const tracking=playback&&!otherRun&&followRequest(player.event,prompt)
  const local=tracking||playback&&(sampleRequest(prompt)||/^(?:show|follow|replay) /i.test(prompt.trim())&&requestedPlace(player.event.depiction,
    prompt.trim().replace(/^replay /i,'').replace(/ (?:at )?half speed[!?.]*$/i,'')))
  const { entry, plan } = local ? {entry:undefined,plan:undefined} : result
  const [status, setStatus] = useState('')
  const [idle, setIdle] = useState(false)
  const input = useRef<HTMLTextAreaElement>(null)
  const place=useHuman(s=>s.mode==='readings'||s.exploring?
    requestedPlace(s.player.event.depiction,prompt)??directedView(s.player,prompt):undefined)
  const target = graphics && !tracking && !place && !plan ? destination(prompt, body) : null
  const command = prompt.toLowerCase().trim().replace(/[!?.]+$/,'')
  const info = /^(?:where am i|what is this|what's this|show readings|what am i looking at|identify|what am i seeing|explain this|what(?:'s| is) (?:going on|happening)(?: here)?)$/.test(command)
  const navigate = /^(?:(?:go |take me )?back|zoom in|zoom out|reset view|go home|back to (?:the )?(?:whole )?body|return to (?:the )?body)$/.test(command)
  const hasText = !!command
  const ask = hasText && !entry && !plan && !target && (info || navigate || event)
  const unmatched = hasText && !target && !plan && !entry
  const showError = hasText && !target && !plan && !ask && (!unmatched || idle)
  const showRuns = !result.fixed && (entry?.tracks.length ?? 0) > 1
  function openChat() {
    act(p => p.clock.pause(), false)
    setChat(true)
  }
  function closeChat() {
    respond('')
    setChat(false)
    requestAnimationFrame(() => document.getElementById('open-chat')?.focus({ preventScroll: true }))
  }
  useLayoutEffect(() => {
    if (chatting) {
      const field = response ? document.getElementById('close-chat') : input.current
      field?.focus({ preventScroll: true })
    } else if (chat) {
      setChat(false)
      respond('')
    }
  }, [chatting, chat, response])
  useLayoutEffect(() => {
    if (!active || bar || CSS.supports('field-sizing', 'content')) return
    const field = input.current!
    field.style.height = 'auto'
    field.style.height = field.scrollHeight + 'px'
  }, [active, bar, home, prompt])
  useEffect(() => {
    if (!unmatched) return
    const timer = window.setTimeout(() => setIdle(true), 650)
    return () => clearTimeout(timer)
  }, [unmatched, prompt])
  async function followUp() {
    cancel()
    const request=new AbortController()
    pending.current=request
    const before=JSON.stringify(player.snapshot())
    respond('Checking the scene…')
    try {
      const command=await direct(unresolved,player,request.signal)
      if(request.signal.aborted||state().player!==player)return
      if(before!==JSON.stringify(player.snapshot()))return respond('The scene changed. Ask again at the new position.')
      act(p=>respond(reply(p,command,performance.now())))
    } catch(error) {
      if(!request.signal.aborted)respond(error instanceof Error?error.message:'That action is unavailable.')
    }
  }
  async function suggest() {
    cancel()
    const request=new AbortController()
    pending.current=request
    setStatus('Looking for an event…')
    try {
      const id = await direct(prompt,undefined,request.signal)
      if(request.signal.aborted)return
      if (state().prompt === prompt && state().mode === 'choose') select(id)
      setStatus('')
    } catch (error) { if(!request.signal.aborted)setStatus(error instanceof Error ? error.message : 'Try another request.') }
  }
  function submit() {
    if (!target && !plan && !ask) return setIdle(true)
    cancel()
    input.current?.blur()
    respond('')
    if(plan){
      const error=start(plan,undefined,result.follow)
      if(error)respond(error)
      return
    }
    setPrompt('')
    if(event&&returning(command)&&(state().mode==='readings'||!command.endsWith('back'))) {
      if(state().exploring)explore()
      else act(p=>respond(reply(p,prompt,performance.now())))
    } else if (info) {
      const {mode,frame,player} = state()
      if (mode !== 'readings') respond(identify(view()))
      else if (frame.volume||frame.solute||asksWhere(command))
        respond(reply(player,command,performance.now()))
      else if (player.event.depiction) {
        respond(player.event.depiction.sample(frame).detail)
      } else if (player.event.journey) {
        respond(player.event.journey.detail(frame))
      } else respond(player.event.views[frame.view].join(' · '))
    } else if (navigate || target) {
      if (command==='zoom in' || command==='zoom out') cameraAction(command==='zoom in'?'in':'out')
      else if (command==='reset view') cameraAction('reset')
      else {
        if (state().mode === 'readings') explore()
        if (target) visit(target)
        else if (command.endsWith('back')) retreat()
        else { selectSystem('all'); cameraAction('reset') }
      }
    } else {
      if (state().exploring) explore()
      act(p => {
        if (command==='pause') return p.clock.pause()
        if (command==='resume' || command==='play') return p.play(performance.now())
        hold(prompt)
        respond(reply(p,prompt,performance.now()))
      })
    }
    document.getElementById('scene')?.focus({ preventScroll:true })
  }
  return <form id="describe" data-dock={bar ? 'bar' : chatting ? 'chat' : undefined} data-idle={faded || undefined}
    onKeyDown={e => {
      if (chatting && e.key === 'Escape' && !e.nativeEvent.isComposing) {
        e.preventDefault()
        closeChat()
      }
    }}
    hidden={!active} onSubmit={e => { e.preventDefault(); if (!bar) submit() }}>
    {bar ? <Transport onChat={openChat} /> : <>
      {response && <div className="response" role="status"><span>{response}
        {assistant&&chatting&&unresolved&&(response===recordingHelp||response===tourHelp)&&
          <button type="button" className="clarify" onClick={followUp}
            title="Share this question, event, time, view and signal names with Boundless">Ask with Boundless</button>}
        </span>
        <button type="button" aria-label="Dismiss" onClick={() => {cancel();respond('')}}><Icon name="close" size={16}/></button>
      </div>}
      <div className="prompt-context" hidden={!showRuns && !showError}>
        <select id="selection" hidden={!showRuns} aria-label="Run"
          value={plan?.selection ?? 0} onChange={e => update({ selection: Number(e.target.value) })}>
          {entry?.tracks.map((t, i) => <option key={i} value={i}>{t.title}</option>)}
        </select>
        <p id="review" role="status" hidden={!showError}>{showError && result.error}</p>
        {assistant && unmatched && idle && <div className="mt-2 grid gap-2">
          <button type="button" disabled={status.startsWith('Looking')} onClick={suggest}>Find an event with Boundless</button>
          <p className="text-xs">{status || 'Sends this prompt to Boundless for matching.'}</p>
        </div>}
      </div>
      <div className="prompt-field">
        {chatting && <PlaybackButton compact />}
        <textarea ref={input} id="prompt" aria-label={chatting ? 'Ask about this moment' : 'Describe an event or name a body part'} rows={1}
          enterKeyHint="send" aria-describedby={showError ? 'review' : undefined}
          placeholder={event ? 'Ask about this moment…' : home ? 'What happens if I drink coffee?' : 'Ask about this view…'} value={prompt} maxLength={480}
          spellCheck={false} onInput={e => { cancel(); respond(''); setStatus(''); setIdle(false); setPrompt(e.currentTarget.value) }}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              submit()
            }
            if (!chatting && e.key === 'Escape') {
              setPrompt('')
              e.currentTarget.blur()
            }
          }} />
        {chatting && !hasText
          ? <button type="button" id="close-chat" title="Back to playback" aria-label="Back to playback" onClick={closeChat}><Icon name="down" size={20}/></button>
          : <button type="submit" className="primary" id="run" aria-label={target ? 'Show anatomy' : chatting && !plan ? 'Send question' : 'Run event'}
              disabled={!target && !plan && !ask}><Icon name="send" size={22} /></button>}
      </div>
    </>}
  </form>
}
