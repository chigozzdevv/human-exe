import type { Track, Readings } from './types.ts'
export const units = { seconds: 's', minutes: 'min', percent: '%', hours: 'h', days: 'd' }

export function checkTrack(track: Track) {
  const { title, time, clock, groups } = track
  if (!title || !Object.hasOwn(units, clock) || time.length < 2 || !groups.length ||
      time.some((v, i) => !Number.isFinite(v) || (i && v <= time[i - 1])))
    throw RangeError('Invalid timeline for ' + title)
  for (const { name, unit, series } of groups) {
    if (!name || typeof unit !== 'string' || !series.length) throw RangeError('Incomplete signal in ' + title)
    for (const { values } of series) {
      if (values.length !== time.length || !values.some(Number.isFinite) ||
          values.some(v => v !== null && !Number.isFinite(v)))
        throw RangeError('Invalid samples in ' + title + ' / ' + name)
    }
  }
}

export function recording(track: Track) {
  checkTrack(track)
  const { time, groups, clock } = track
  const start = time[0], horizon = time.at(-1)!
  const fields = groups.flatMap(({ name, unit, series, ...stats }, g) =>
    series.map((line, i) => ({
      ...stats, ...line, group: g, key: g + '-' + i, unit,
      label: line.name && line.name !== name ? name + ' · ' + line.name : name,
    })))
  const channels = Object.fromEntries(fields.map(f => [f.key, f]))
  function index(source: number) {
    if (!Number.isFinite(source) || source < start || source > horizon) throw RangeError('Outside recording')
    let lo = 0, hi = time.length
    while (lo + 1 < hi) {
      const mid = (lo + hi) >>> 1
      if (time[mid] <= source) lo = mid
      else hi = mid
    }
    return lo
  }
  function at(source: number) {
    const i = index(source)
    const out: Readings = {}
    for (const f of fields) out[f.key] = f.values[i]
    return out
  }
  return { track, start, horizon, time, clock, unit: units[clock], fields, channels, at, index }
}
