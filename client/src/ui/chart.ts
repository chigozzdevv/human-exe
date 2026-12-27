import type { Elements } from './elements.ts'
import type { Frame } from '#player'
import type { AnalyticRun, Field, Run, Samples, Signals } from '#simulation'
const padding = 68, width = 468, bottom = 287, height = 261
const format = (value: number) => Number(value.toPrecision(4))
const shown = (value: number | null) => value == null ? 'Unavailable' : String(value)

function metadata(field: Field, i: number) {
  let text = shown(field.values[i])
  if (field.sd?.[i] != null) text += ' (SD ' + field.sd[i] + ')'
  if (field.sem?.[i] != null) text += ' (SEM ' + field.sem[i] + ')'
  if (field.meanChange?.[i] != null)
    text += ' · Δ ' + field.meanChange[i] + ' (SD ' + field.sdOfChange?.[i] + ') ' + field.changeUnit
  return text
}

export function createChart(elements: Elements, seek: (time: number) => void) {
  const { plot, ticks, curve, comparison, marker, point, second, minutes, table } = elements
  let lastRun: Run, lastComparison: AnalyticRun | null, lastSignal: string
  let x: (time: number) => number, y: (value: number) => number
  let other: Samples | null, from: number

  function draw(frame: Frame, signals: Signals) {
    const { run, signal, comparison: branch } = frame
    const [label, unit] = signals[signal]
    from = run.start ?? 0
    const span = run.horizon - from
    const samples = run.time ?? Array.from({ length: run.horizon + 1 }, (_, i) => i)
    const field = run.channels?.[signal]
    const values = field?.values ?? samples.map(t => run.at(t)[signal])
    const paired = field && run.track && run.fields.find(f => f.group === field.group && f.key !== signal)
    other = (paired || undefined)?.values ?? (branch && samples.map(t => branch.at(t)[signal]))
    let min = 0, max = 0
    for (const series of [values, other ?? []]) for (const v of series) {
      if (v != null) { min = Math.min(min, v); max = Math.max(max, v) }
    }
    if (max === min) max++
    min *= 1.05
    max *= 1.05
    x = t => padding + (t - from) / span * width
    y = v => bottom - (v - min) / (max - min) * height
    function path(series: Samples) {
      return series.map((v, i) => v == null ? '' : (series[i - 1] == null ? 'M' : 'L') +
        x(samples[i]).toFixed(2) + ' ' + y(v).toFixed(2)).join('')
    }
    curve.setAttribute('d', path(values))
    comparison.setAttribute('d', other ? path(other) : '')
    minutes.min = String(from)
    minutes.max = String(run.horizon)
    minutes.step = run.time ? 'any' : '1'
    elements.axis.textContent = run.unit ? 'Source (' + run.unit + ')' : 'Elapsed minutes'
    const primary = label + ' (' + unit + ')' + (field ? '' : ' · ' + run.halfLife + ' h half-life')
    const secondary = (paired || undefined)?.name ?? (branch ? branch.halfLife + ' h' : '')
    elements['chart-label'].textContent = primary + (secondary ? ' / ' + secondary + ' dashed' : '')
    let labels = ''
    for (let i = 0; i <= 4; i++) {
      const f = i / 4, t = from + f * span, v = min + f * (max - min)
      labels += '<line x1="68" x2="536" y1="' + y(v) + '" y2="' + y(v) + '"/>' +
        '<text x="59" y="' + (y(v) + 5) + '" text-anchor="end">' + format(v) + '</text>' +
        '<text x="' + x(t) + '" y="315" text-anchor="middle">' +
        (run.time ? format(t) + run.unit : format(t / 60) + 'h') + '</text>'
    }
    ticks.innerHTML = labels
    lastRun = run
    lastComparison = branch
    lastSignal = signal
  }

  function update(frame: Frame, signals: Signals) {
    if (lastRun !== frame.run || lastSignal !== frame.signal || lastComparison !== frame.comparison)
      draw(frame, signals)
    minutes.value = String(frame.source)
    minutes.setAttribute('aria-valuetext', format(frame.source) + ' ' + (frame.run.unit ?? 'min'))
    marker.setAttribute('x1', String(x(frame.source)))
    marker.setAttribute('x2', String(x(frame.source)))
    function place(dot: SVGCircleElement, v: number | null | undefined) {
      dot.style.display = v == null ? 'none' : ''
      if (v != null) {
        dot.setAttribute('cx', String(x(frame.sampled)))
        dot.setAttribute('cy', String(y(v)))
      }
    }
    place(point, frame.values[frame.signal])
    place(second, frame.other?.[frame.signal] ?? other?.[frame.row])
  }

  function showTable(frame: Frame, signals: Signals) {
    const { run, comparison: branch, signal } = frame
    const field = run.channels?.[signal]
    elements['table-title'].textContent = [...signals[signal], field?.statistic].filter(Boolean).join(' · ')
    table.replaceChildren()
    const head = table.createTHead(), body = table.createTBody()
    function row(data: string[], header = false) {
      const tr = (header ? head : body).insertRow()
      data.forEach((value, i) => {
        const cell = document.createElement(header || !i ? 'th' : 'td')
        if (header || !i) cell.scope = header ? 'col' : 'row'
        cell.textContent = value
        tr.append(cell)
      })
    }
    if (run.track && field) {
      const fields = run.fields.filter(f => f.group === field.group)
      row([run.clock, ...fields.map(f => [f.name, f.studyGroup, f.n && 'n=' + f.n].filter(Boolean).join(' · '))], true)
      run.time.forEach((t, i) => row([(i === frame.row ? 'Now · ' : '') + t, ...fields.map(f => metadata(f, i))]))
    } else {
      if (run.track) throw RangeError("Unknown recorded signal")
      const models = [run, branch].filter(m => m !== null)
      const times = new Set([frame.source, run.horizon, ...models.map(m => m.peak)])
      for (let t = 0; t < run.horizon; t += 15) times.add(t)
      row(['Elapsed min', ...models.map(m => m.halfLife + ' h')], true)
      for (const t of [...times].sort((a, b) => a - b))
        row([(t === frame.source ? 'Now · ' : '') + t.toFixed(2), ...models.map(m => m.at(t)[signal].toFixed(3))])
    }
    elements['table-dialog'].showModal()
  }

  plot.addEventListener('click', e => {
    const local = new DOMPoint(e.clientX, e.clientY).matrixTransform(plot.getScreenCTM()!.inverse())
    const fraction = Math.max(0, Math.min(1, (local.x - padding) / width))
    seek(from + fraction * (lastRun.horizon - from))
  })
  minutes.addEventListener('input', () => seek(Number(minutes.value)))
  return { update, showTable }
}
