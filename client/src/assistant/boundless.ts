import type { Body, Player } from '#player'
import { library } from '#events'
import { context } from './scene.ts'
import { issueKinds, type Decision, type Operation } from './intent.ts'
import { marks } from './corrections.ts'
import { validate } from './validate.ts'

export async function direct(prompt: string, body: Body, view: string, player: Player | undefined,
  previous: readonly Operation[], cancel: AbortSignal): Promise<Decision> {
  const scene = player ? context(player) : undefined
  const response = await fetch('/api/assistant', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt, body, view, scene, previous: previous.slice(-4) }),
    signal: AbortSignal.any([AbortSignal.timeout(28000), cancel]),
  })
  if (response.status === 429) throw Error('Chat is busy. Try again in a moment.')
  if (response.status === 422) throw Error('I couldn’t resolve that request. Try rephrasing it.')
  if (!response.ok) throw Error('Chat is unavailable. Your message is still here.')
  const decision: Decision = await response.json()
  if (decision?.issues && !decision.intent) {
    const { issues } = decision
    if (Array.isArray(issues) && issues.length > 0 && issues.length <= 5 && issues.every(issue => {
      if (!issue || !issueKinds.includes(issue.kind) || typeof issue.text !== 'string' ||
          !Array.isArray(issue.options) || issue.options.length > 6 || issue.options.some(v => typeof v !== 'string')) return false
      if (issue.event !== undefined && !library.has(issue.event)) return false
      if (issue.selection === undefined) return true
      const event = issue.event ?? scene?.event
      return !!event && Number.isInteger(issue.selection) && !!library.get(event)?.tracks[issue.selection]
    }) && marks(prompt, issues).length === issues.length) return decision
  }
  if (decision?.intent && !decision.issues && validate(decision.intent, body, scene)) return decision
  throw Error('That action is unavailable in this view.')
}
