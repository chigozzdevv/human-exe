import type { Body, Player } from '#player'
import { apiOrigin } from '../api.ts'
import { catalog, library, prepareEvent } from '#events'
import { context } from './scene.ts'
import { issueKinds, type Decision, type Operation } from './intent.ts'
import { marks } from './corrections.ts'
import { validate } from './validate.ts'

export async function direct(prompt: string, body: Body, view: string, player: Player | undefined,
  previous: readonly Operation[], cancel: AbortSignal): Promise<Decision> {
  const scene = player ? context(player) : undefined
  const response = await fetch(apiOrigin + '/api/assistant', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt, body, view, scene, previous: previous.slice(-4) }),
    signal: AbortSignal.any([AbortSignal.timeout(28000), cancel]),
  })
  if (response.status === 429) throw Error('Chat is busy. Try again in a moment.')
  if (response.status === 422) throw Error('I couldn’t resolve that request. Try rephrasing it.')
  if (!response.ok) throw Error('Chat is unavailable. Try sending your message again.')
  const decision: Decision = await response.json()
  if (decision?.issues && !decision.intent) {
    const { issues } = decision
    if (Array.isArray(issues) && issues.length > 0 && issues.length <= 5 && issues.every(issue =>
      issue && issueKinds.includes(issue.kind) && typeof issue.text === 'string' &&
      Array.isArray(issue.options) && issue.options.length <= 6 && issue.options.every(v => typeof v === 'string') &&
      (issue.categories === undefined || Array.isArray(issue.categories) && issue.categories.length <= 5 &&
        issue.categories.every(v => typeof v === 'string')) &&
      (issue.kind !== 'combination' || Array.isArray(issue.phrases) && issue.phrases.length === issue.options.length &&
        issue.phrases.every(v => typeof v === 'string' && v.trim() && v !== issue.text && issue.text.includes(v))) &&
      (issue.event === undefined || catalog.has(issue.event)) &&
      (issue.selection === undefined || Number.isInteger(issue.selection) && (issue.event || scene?.event))
    ) && marks(prompt, issues).length === issues.length) {
      const needed = new Set<string>()
      for (const { kind, event, selection } of issues) {
        if (event && (selection !== undefined || ['selection', 'focus', 'target', 'chapter', 'view'].includes(kind)))
          needed.add(event)
      }
      await Promise.all([...needed].map(id => prepareEvent(id, cancel)))
      if (issues.every(({ selection, event }) => selection === undefined ||
        !!library.get(event ?? scene!.event)?.tracks[selection])) return decision
    }
  }
  if (decision?.intent && !decision.issues) {
    const { op, event } = decision.intent
    if (op === 'start' && event && catalog.has(event)) await prepareEvent(event, cancel)
    if (validate(decision.intent, body, scene)) return decision
  }
  throw Error('That action is unavailable in this view.')
}
