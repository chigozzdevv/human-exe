import { useId, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { issueMessage, revisedMarks, suggestions, type Mark } from '../assistant/corrections.ts'
import type { useChat } from './chat.ts'
import { Icon } from './icon.tsx'
import { useHuman } from './store.ts'

type Props = {
  id: string
  label: string
  placeholder: string
  value: string
  spans: Mark[]
  corrections: ReturnType<typeof useChat>['corrections']
  input: RefObject<HTMLTextAreaElement | null>
  change: (value: string, spans?: Mark[]) => void
  submit: () => void
}

function hit(el: HTMLElement, x: number, y: number) {
  return [...el.getClientRects()].some(r => x >= r.left - 1 && x <= r.right + 1 && y >= r.top - 2 && y <= r.bottom + 5)
}

type Menu = { spans: Mark[], mark?: Mark, index: number }

export function MarkedInput({ id, label, placeholder, value, spans, corrections, input, change, submit }: Props) {
  const uid = useId()
  const mirror = useRef<HTMLDivElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const [opened, open] = useState<Menu>()
  const marked = opened?.spans === spans ? opened.mark : spans[0]
  const index = opened?.spans === spans ? opened.index : -1
  const total = corrections.completed + spans.length
  const position = marked ? corrections.completed + spans.indexOf(marked) + 1 : 0
  const body = useHuman(s => s.body)
  const player = useHuman(s => s.mode === 'readings' || s.exploring ? s.player : undefined)
  const options = useMemo(() => marked ? suggestions(marked.issue, body, player)
    .filter(option => value.length - marked.issue.text.length + option.value.length <= 480) : [], [marked, body, player, value])

  function at(x: number, y: number) {
    return spans.find((_, i) => {
      const mark = mirror.current?.querySelectorAll('mark')[i]
      return mark && hit(mark, x, y)
    })
  }
  function show(mark?: Mark, index = -1) {
    open({ spans, mark, index })
  }
  function accept(i: number) {
    if (marked && options[i]) corrections.replace(marked, options[i].value)
  }
  function undo() {
    const previous = corrections.undo()
    if (previous) open({ spans: previous.spans, mark: previous.mark, index: -1 })
  }

  useLayoutEffect(() => {
    const field = input.current
    if (!field) return
    const align = () => {
      const layer = mirror.current
      if (!CSS.supports('field-sizing', 'content')) {
        field.style.height = 'auto'
        field.style.height = field.scrollHeight + 'px'
      }
      if (!layer) return
      layer.style.width = field.clientWidth + 'px'
      layer.style.height = field.clientHeight + 'px'
      layer.scrollTop = field.scrollTop
    }
    align()
    const observer = new ResizeObserver(align)
    observer.observe(field)
    return () => observer.disconnect()
  }, [input, value, spans])

  useLayoutEffect(() => {
    if (marked && index >= 0) menu.current?.querySelectorAll('button')[index]?.scrollIntoView({ block: 'nearest' })
  }, [marked, index])

  const heading = marked && issueMessage(marked.issue, !!options.length)
  const replacement = marked?.issue.kind === 'event' && !!options.length
  return <>
    <div className="prompt-entry">
      <textarea id={id} ref={input} aria-label={label} placeholder={placeholder} rows={1} value={value} maxLength={480}
        spellCheck={false} autoComplete="off" enterKeyHint="send" aria-autocomplete="list"
        aria-invalid={spans.length ? true : undefined} aria-describedby={spans.length ? uid + '-error' : undefined}
        aria-controls={marked && options.length ? uid : undefined}
        aria-activedescendant={marked && index >= 0 ? uid + '-' + index : undefined}
        onInput={e => {
          const next = e.currentTarget.value
          const remaining = revisedMarks(value, next, spans)
          open({ spans: remaining, index: -1 })
          change(next, remaining)
        }}
        onScroll={e => { if (mirror.current) mirror.current.scrollTop = e.currentTarget.scrollTop }}
        onPointerMove={e => { e.currentTarget.style.cursor = spans.length && at(e.clientX, e.clientY) ? 'pointer' : '' }}
        onClick={e => show(at(e.clientX, e.clientY))}
        onKeyDown={e => {
          if (e.nativeEvent.isComposing) return
          const key = e.key
          if (marked && key === 'Escape') {
            e.stopPropagation()
            e.preventDefault()
            show()
          } else if (spans.length && (key === 'ArrowDown' || key === 'ArrowUp' || key === 'Enter' && !e.shiftKey)) {
            e.preventDefault()
            if (!marked) {
              const pos = e.currentTarget.selectionStart
              show(spans.find(m => m.start <= pos && pos <= m.end) ?? spans.find(m => m.start > pos) ?? spans[0])
            } else if (options.length) {
              if (key === 'Enter' && index >= 0) accept(index)
              else if (key === 'ArrowUp') show(marked, index < 1 ? options.length - 1 : index - 1)
              else show(marked, (index + 1) % options.length)
            }
          } else if (key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            submit()
          }
        }} />
      {spans.length > 0 && <>
        <div ref={mirror} className="prompt-ink" aria-hidden="true">
          {spans.map((m, i) => <span key={m.start}>{value.slice(spans[i-1]?.end ?? 0, m.start)}
            <mark data-current={m === marked || undefined}>{value.slice(m.start, m.end)}</mark></span>)}
          {value.slice(spans.at(-1)!.end)}{'\u200b'}
        </div>
        <span className="sr-only" id={uid + '-error'}>
          Unsupported {spans.map(m => m.issue.text).join(', ')}. Select the underlined text or press Down to see alternatives.
        </span>
      </>}
    </div>
    {(corrections.completed > 0 || spans.length > 0 && !marked) && <div className="prompt-tools">
      {corrections.completed > 0 && <button type="button" onClick={undo}><Icon name="reset" size={15}/>Undo</button>}
      {spans.length > 0 && !marked && <button type="button" onClick={() => {
        show(spans[0])
        input.current?.focus({ preventScroll: true })
      }}>{spans.length > 1 ? 'Review ' + spans.length + ' issues' : 'Review issue'}</button>}
    </div>}
    {marked && <div className="prompt-review" onKeyDown={e => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        show()
        input.current?.focus({ preventScroll: true })
      }
    }}>
      <div className="prompt-issue">
        <div role="status">{heading}{replacement && <> <span>Replace with <span aria-hidden="true">👇</span></span></>}
          {!options.length && ' Edit the underlined text.'}</div>
        {total > 1 && <span>{position} of {total}</span>}
        <button type="button" aria-label="Close suggestions" onClick={() => {
          show()
          input.current?.focus({ preventScroll: true })
        }}><Icon name="close" size={16}/></button>
      </div>
      {options.length > 0 && <div id={uid} ref={menu} className="prompt-options" role="listbox" aria-label="Supported alternatives"
        onMouseDown={e => e.preventDefault()}>
        {options.map(({ key, label }, i) => <button key={key} type="button" role="option" id={uid + '-' + i}
          aria-selected={i === index}
          onClick={() => accept(i)}>{marked.issue.kind === 'seconds' ? key + 's' : label}</button>)}
      </div>}
    </div>}
  </>
}
