import { useEffect, useLayoutEffect, useState } from 'react'
import { cinematic, dismissOpening, update, useHuman } from './store.ts'
import { overview, useAtlas } from '../viewer/atlas/state.ts'
import { Icon } from './icon.tsx'
import { NarrationButton, PlaybackButton, Transport } from './playback.tsx'
import { useChat } from './chat.ts'
import { MarkedInput } from './marked.tsx'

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

export function Prompt() {
  const opening = useHuman(s => s.opening)
  const active = useHuman(s => s.mode === 'choose' || cinematic(s))
  const event = useHuman(s => s.exploring || s.mode === 'readings')
  const playing = useHuman(s => !!s.frame?.playing)
  const preparing = useHuman(s => !!s.caption?.preparing)
  const buffering = useAtlas(s => s.loading || s.buffering || s.rejoining)
  const details = useHuman(s => s.details)
  const chat = useHuman(s => s.asking === 'dock')
  const chatting = active && event && chat && !playing
  const bar = active && event && !chatting
  const faded = useIdlePlayback(bar && playing && !details && !preparing && !buffering)
  const home = useAtlas(overview)
  const { input, prompt, spans, corrections, change, submit, loading, answer, respond, entry, selection, choose, ready } = useChat(active && !bar && !details)
  const hasText = !!prompt.trim()
  function closeChat() {
    change('')
    update({ asking: false })
    requestAnimationFrame(() => document.getElementById('play')?.focus({ preventScroll: true }))
  }
  useLayoutEffect(() => {
    if (chatting) {
      const field = answer && !hasText ? document.getElementById('close-chat') : input.current
      field?.focus({ preventScroll: true })
    } else if (chat) update({ asking: false })
  }, [chatting, chat, answer, input, hasText])
  return <form id="describe" data-dock={bar ? 'bar' : chatting ? 'chat' : undefined} data-idle={faded || undefined}
    onKeyDown={e => {
      if (e.key !== 'Escape' || e.nativeEvent.isComposing) return
      e.preventDefault()
      if (chatting) closeChat()
      else { change(''); dismissOpening(); input.current?.blur() }
    }}
    hidden={!active} onSubmit={e => { e.preventDefault(); if (!bar) void submit() }}>
    {bar ? <Transport compact /> : <>
      {opening && <h1>What would you like to try?</h1>}
      {answer && <div className="response" role="status"><span>{answer}</span>
        <button type="button" aria-label="Dismiss" onClick={() => respond('')}><Icon name="close" size={16}/></button>
      </div>}
      {entry && <div className="prompt-context">
        <select id="selection" aria-label="Choose a preparation" value={selection}
          onChange={e => choose(Number(e.target.value))}>
          {entry.tracks.map((t, i) => <option key={i} value={i}>{t.title}</option>)}
        </select>
      </div>}
      <div className="prompt-field" aria-busy={loading}>
        {chatting && <PlaybackButton compact />}
        <MarkedInput id="prompt" input={input} value={prompt} spans={spans} corrections={corrections} change={change} submit={submit}
          label={chatting ? 'Ask about this moment' : 'Describe an event or name a body part'}
          placeholder={opening ? 'Describe what you’d like to see…' : event ? 'Ask about this moment…' : home ? 'What happens if I drink coffee?' : 'Ask about this view…'} />
        {opening && <NarrationButton />}
        {chatting && !hasText
          ? <button type="button" id="close-chat" title="Back to playback" aria-label="Back to playback" onClick={closeChat}><Icon name="down" size={20}/></button>
          : <button type="submit" className="primary" id="run" aria-label={loading ? 'Understanding request' : chatting ? 'Send question' : 'Run event'}
              title={ready ? 'Send to Boundless with the current scene' : 'Chat requires the server'}
              disabled={!hasText || loading || !!spans.length}>
              {loading ? <span className="prompt-pending" role="status"><span className="sr-only">Understanding request</span></span> : <Icon name="send" size={22} />}
            </button>}
      </div>
    </>}
  </form>
}
