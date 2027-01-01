import { catalog, directed, find, library, resolve } from '#events'
import type { Body, Player } from '#player'
import { recordedRange, replayChapters } from '../player/replay.ts'
import { anatomy } from '../viewer/atlas/request.ts'
import { operations, type Issue, type Operation } from './intent.ts'
import { validate } from './validate.ts'
import { context, viewLabels } from './scene.ts'
import { planFor } from './plan.ts'

export type Mark = { start: number, end: number, issue: Issue }
export type Option = { key: string, label: string, value: string }

export function issueMessage(issue: Issue, hasChoices: boolean) {
  switch (issue.kind) {
    case 'seconds': return 'Playback must be 10–120 seconds.'
    case 'minutes': return issue.event && find(issue.event).kind === 'recorded'
      ? 'This event has a fixed timeline.' : 'Choose 1–24 hours of simulated time.'
    case 'rate': return 'Choose a supported playback speed.'
    case 'combination': return hasChoices ? 'This combination isn’t supported. Choose one event.' : 'Try one event at a time.'
    case 'event': {
      const name = issue.text.trim()
      if (name.length > 42 || (issue.categories?.length ?? 0) > 1) return 'This request isn’t supported yet.'
      return name.charAt(0).toUpperCase() + name.slice(1) + ' isn’t supported yet.'
    }
    case 'selection': return 'This preparation isn’t available.'
    case 'focus': case 'target': case 'chapter': case 'view': return 'This view isn’t available here.'
    case 'operation': return 'This action isn’t available here.'
  }
}

export function marks(prompt: string, issues: Issue[]): Mark[] {
  const spans: Mark[] = []
  for (const issue of issues) {
    if (!issue.text.trim()) continue
    let start = prompt.indexOf(issue.text)
    while (start >= 0) {
      const end = start + issue.text.length
      const conflict = spans.find(m => m.start < end && start < m.end)
      if (!conflict) {
        spans.push({ start, end, issue })
        break
      }
      start = prompt.indexOf(issue.text, conflict.end)
    }
  }
  return spans.sort((a, b) => a.start - b.start)
}

export function revisedMarks(before: string, after: string, spans: Mark[]): Mark[] {
  if (!spans.length || before === after) return spans
  let start = 0, end = before.length
  const shift = after.length - end
  while (start < Math.min(before.length, after.length) && before[start] === after[start]) start++
  while (end > start && end + shift > start && before[end - 1] === after[end + shift - 1]) end--
  const inserted = after.slice(start, end + shift)
  return spans.flatMap(mark => {
    if (mark.end < start || mark.end === start && !inserted[0]?.trim()) return [mark]
    if (mark.start > end || mark.start === end && !inserted.at(-1)?.trim())
      return [{ ...mark, start: mark.start + shift, end: mark.end + shift }]
    return []
  })
}

export function replaceMark(text: string, spans: Mark[], mark: Mark, replacement: string) {
  const value = text.slice(0, mark.start) + replacement + text.slice(mark.end)
  const caret = mark.start + replacement.length
  const offset = caret - mark.end
  const remaining = spans.filter(s => s !== mark).map(s =>
    s.start < mark.end ? s : { ...s, start: s.start + offset, end: s.end + offset })
  return { value, caret, remaining }
}

export function suggestions(issue: Issue, body: Body, player?: Player): Option[] {
  if (issue.editOnly) return []
  const choices = new Map<string, Option>()
  function add(key: string, label: string, value = label) {
    if (!label || value === issue.text) return
    choices.set(key, { key, label, value })
  }
  const event = issue.event && catalog.has(issue.event) ? issue.event : player?.event.id
  if (issue.kind === 'event' || issue.kind === 'combination') {
    for (const [i, key] of issue.options.entries()) {
      const entry = catalog.get(key)
      if (!entry || choices.has(key)) continue
      const label = entry.playback.kind === 'directed' ? entry.playback.title : entry.name
      if (issue.kind === 'combination') {
        const phrase = issue.phrases?.[i]
        if (phrase && issue.text.includes(phrase)) add(key, label, phrase)
      } else if (issue.categories?.includes(entry.category)) {
        add(key, label)
      }
    }
    return [...choices.values()].slice(0, issue.kind === 'event' ? 3 : 6)
  } else if (issue.kind === 'seconds') {
    for (const n of [10, 20, 30, 60, 90, 120]) add(String(n), n + ' seconds')
  } else if (issue.kind === 'minutes') {
    if (event && find(event).kind === 'recorded') add('recorded', 'Use recorded duration', 'the recorded duration')
    else for (const n of [1, 2, 4, 8, 12, 24]) add(String(n), n === 1 ? '1 hour' : n + ' hours')
  } else if (issue.kind === 'rate') {
    for (const n of [.5, 1, 2]) add(String(n), n + '×')
  } else if (issue.kind === 'selection' && event) {
    library.get(event)!.tracks.forEach((track, i) => add(String(i), track.title))
  } else if (event && ['focus', 'target', 'chapter', 'view'].includes(issue.kind)) {
    const selection = issue.selection ?? (player?.event.id === event ? player.event.selection : undefined)
    const plan = planFor({ event, selection }, body)
    const current = player?.event.id === event && player.event.selection === plan.selection
    const run = current ? player.event : resolve(event, plan.selection)
    const cut = current ? player.cut : run.direct(plan)
    const chapters = replayChapters(run, cut, body)
    const views = viewLabels(run, body)
    const options = issue.kind === 'chapter' ? chapters :
      issue.kind === 'view' ? Object.keys(views) :
      issue.kind === 'target' ? [...new Set([...chapters, ...Object.keys(views)])] :
      run.track ? chapters.filter(k => run.depiction?.timing && recordedRange(run.depiction, k, body)) : directed(event).focuses
    for (const key of options) {
      const title = key === 'run' ? 'Entire run' : views[key] ?? run.chapters[key] ?? key.replaceAll('-', ' ')
      add(key, title)
    }
  } else if (issue.kind === 'target') {
    for (const [key, label] of Object.entries(anatomy(body))) add(key, label)
  } else if (issue.kind === 'operation') {
    const scene = player && context(player)
    for (const op of Object.keys(operations) as Operation[]) {
      if (validate({ op }, body, scene)) add(op, operations[op])
    }
  }
  const ranked = issue.options.flatMap(key => choices.has(key) ? [choices.get(key)!] : [])
  return ranked.length ? [...new Set(ranked)] : [...choices.values()]
}
