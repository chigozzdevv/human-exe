import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { replaceMark, revisedMarks, suggestions, type Mark } from '../assistant/corrections.ts'
import { useHuman } from './store.ts'

type Props = {
  id: string
  label: string
  placeholder: string
  value: string
  spans: Mark[]
  input: RefObject<HTMLTextAreaElement | null>
  change: (value: string, spans?: Mark[]) => void
  submit: () => void
}

function hit(el: HTMLElement, x: number, y: number) {
  return [...el.getClientRects()].some(r => x >= r.left - 1 && x <= r.right + 1 && y >= r.top - 2 && y <= r.bottom + 5)
}

export function MarkedInput({ id, label, placeholder, value, spans, input, change, submit }: Props) {
  const uid = useId()
  const mirror = useRef<HTMLDivElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const [opened, open] = useState<Mark>()
  const [index, select] = useState(0)
  const marked = opened && spans.includes(opened) ? opened : undefined
  const body = useHuman(s => s.frame.body)
  const player = useHuman(s => s.mode === 'readings' || s.exploring ? s.player : undefined)
  const options = useMemo(() => marked ? suggestions(marked.issue, body, player) : [], [marked, body, player])

  function at(x: number, y: number) {
    return spans.find((_, i) => {
      const mark = mirror.current?.querySelectorAll('mark')[i]
      return mark && hit(mark, x, y)
    })
  }
  function show(mark?: Mark) {
    select(0)
    open(mark)
  }
  function accept(i: number) {
    if (!marked || !options[i]) return
    const { value: next, caret, remaining } = replaceMark(value, spans, marked, options[i].value)
    if (next.length > 480) return
    show()
    change(next, remaining)
    requestAnimationFrame(() => {
      input.current?.focus({ preventScroll: true })
      input.current?.setSelectionRange(caret, caret)
    })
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
    if (!marked) return
    const field = input.current
    const list = menu.current
    const mark = mirror.current?.querySelectorAll('mark')[spans.indexOf(marked)]
    if (!field || !list || !mark) return
    const place = () => {
      const box = field.getBoundingClientRect()
      const client = window.visualViewport
      const minY = (client?.offsetTop ?? 0) + 10
      const maxY = minY + (client?.height ?? innerHeight) - 20
      const minX = (client?.offsetLeft ?? 0) + 12
      const width = Math.min(264, (client?.width ?? innerWidth) - 24)
      const point = [...mark.getClientRects()].find(rect => rect.bottom >= box.top && rect.top <= box.bottom) ?? box
      const dock = (field.closest('#describe') ?? field).getBoundingClientRect()
      const above = Math.min(maxY, dock.top - 9) - minY
      const below = maxY - Math.max(minY, dock.bottom + 9)
      list.style.width = width + 'px'
      list.style.left = Math.max(minX, Math.min(point.left - 12, minX + (client?.width ?? innerWidth) - 24 - width)) + 'px'
      list.style.maxHeight = Math.min(278, Math.max(70, above, below)) + 'px'
      const y = above >= below ? dock.top - 9 - list.offsetHeight : dock.bottom + 9
      list.style.top = Math.max(minY, Math.min(maxY - list.offsetHeight, y)) + 'px'
    }
    place()
    const controller = new AbortController()
    const watch = { signal: controller.signal }
    window.addEventListener('resize', place, watch)
    window.visualViewport?.addEventListener('resize', place, watch)
    window.visualViewport?.addEventListener('scroll', place, watch)
    document.addEventListener('scroll', e => {
      if (!list.contains(e.target as Node)) place()
    }, { capture: true, ...watch })
    document.addEventListener('pointerdown', e => {
      if (e.target !== field && !list.contains(e.target as Node)) open(undefined)
    }, { capture: true, ...watch })
    return () => controller.abort()
  }, [input, marked, spans])

  useEffect(() => {
    if (marked) menu.current?.querySelectorAll<HTMLElement>('[role=option]')[index]?.scrollIntoView({ block: 'nearest' })
  }, [marked, index])

  return <div className="prompt-entry">
    <textarea id={id} ref={input} aria-label={label} placeholder={placeholder} rows={1} value={value} maxLength={480}
      spellCheck={false} autoComplete="off" enterKeyHint="send" aria-autocomplete="list"
      aria-invalid={spans.length ? true : undefined} aria-describedby={spans.length ? uid + '-error' : undefined}
      aria-controls={marked ? uid : undefined} aria-activedescendant={marked ? uid + '-' + index : undefined}
      onInput={e => {
        show()
        const next = e.currentTarget.value
        change(next, revisedMarks(value, next, spans))
      }}
      onScroll={e => { if (mirror.current) mirror.current.scrollTop = e.currentTarget.scrollTop }}
      onPointerMove={e => { e.currentTarget.style.cursor = spans.length && at(e.clientX, e.clientY) ? 'pointer' : '' }}
      onClick={e => show(at(e.clientX, e.clientY))}
      onBlur={() => { if (marked) show() }}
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
          } else if (key === 'Enter') accept(index)
          else select(i => (i + (key === 'ArrowDown' ? 1 : -1) + options.length) % options.length)
        } else if (key === 'Enter' && !e.shiftKey) {
          e.preventDefault()
          submit()
        } else if (marked) show()
      }} />
    {spans.length > 0 && <>
      <div ref={mirror} className="prompt-ink" aria-hidden="true">
        {spans.map((m, i) => <span key={m.start}>{value.slice(spans[i-1]?.end ?? 0, m.start)}<mark>{value.slice(m.start, m.end)}</mark></span>)}
        {value.slice(spans.at(-1)!.end)}{'\u200b'}
      </div>
      <span className="sr-only" id={uid + '-error'} role="status">
        Unsupported {spans.map(m => m.issue.text).join(', ')}. Click the underlined text or press Down to choose a replacement.
      </span>
    </>}
    {marked && createPortal(<div id={uid} ref={menu} className="prompt-options" role="listbox" aria-label="Supported replacements"
      onMouseDown={e => e.preventDefault()}>
      {options.map(({ key, label, value: replacement }, i) => <div key={key} role="option" id={uid + '-' + i}
        aria-selected={i === index} aria-disabled={value.length - marked.issue.text.length + replacement.length > 480}
        onPointerMove={e => { if (e.pointerType === 'mouse') select(i) }}
        onClick={() => accept(i)}>{label}</div>)}
    </div>, document.body)}
  </div>
}
