import type { Entry } from '#events'
import type { Track } from '#simulation'
export function sources(container: HTMLElement, entry?: Entry, track?: Track) {
  container.replaceChildren()
  if (!entry) return
  const add = <K extends keyof HTMLElementTagNameMap>(tag: K, text: string) => {
    const node = document.createElement(tag)
    node.textContent = text
    container.append(node)
    return node
  }
  add('h3', entry.name)
  for (const text of new Set([entry.route, track ? track.origin : entry.focus, track ? null : entry.evidence, entry.gap, entry.limit,
    track?.note, track?.missing, track?.detail, track?.credit, track?.case, entry.terms])) {
    if (typeof text === 'string' && text) add('p', text)
  }
  if (track) add('p', 'Readings use the most recent sample at or before the cursor. Lines between samples are visual guides. Blank spans are unavailable.')
  const urls = new Map<string, string>()
  for (const [key, value] of Object.entries(entry.refs)) if (value) urls.set(value, key)
  if (track?.citation) urls.set(track.citation, 'Run source')
  for (const [url, title] of urls) {
    if (typeof url !== 'string' || !url.startsWith('https://')) continue
    const link = add('a', title)
    link.href = url
    link.target = '_blank'
    link.rel = 'noopener noreferrer'
    container.append(' · ')
  }
}
