export type Mode = 'choose' | 'readings'

export type Elements =
  & Record<'app', HTMLElementTagNameMap['main']>
  & Record<'reference' | 'selection' | 'signal' | 'compare' | 'detail' | 'rate', HTMLElementTagNameMap['select']>
  & Record<'sources' | 'edit' | 'run' | 'inspect' | 'restore' | 'open-view' | 'values' | 'view' | 'reset' | 'play', HTMLElementTagNameMap['button']>
  & Record<'workspace' | 'choose' | 'readings' | 'questions' | 'stage' | 'references' | 'coffee', HTMLElementTagNameMap['section']>
  & Record<'sidebar' | 'branch' | 'recorded' | 'directed' | 'chart' | 'chart-label' | 'stage-top' | 'stage-bottom' | 'chapters' | 'elapsed', HTMLElementTagNameMap['div']>
  & Record<'describe' | 'ask', HTMLElementTagNameMap['form']>
  & Record<'prompt', HTMLElementTagNameMap['textarea']>
  & Record<'question' | 'minutes' | 'seek', HTMLElementTagNameMap['input']>
  & Record<'review' | 'caption' | 'peak' | 'answer' | 'notice', HTMLElementTagNameMap['p']>
  & Record<'kind' | 'scale' | 'hold', HTMLElementTagNameMap['small']>
  & Record<'title', HTMLElementTagNameMap['h1']>
  & Record<'value' | 'unit' | 'axis' | 'measure' | 'distance' | 'time' | 'film', HTMLElementTagNameMap['span']>
  & Record<'scene', HTMLElementTagNameMap['canvas']>
  & Record<'plot', SVGSVGElement>
  & Record<'ticks', SVGGElement>
  & Record<'curve' | 'comparison', SVGPathElement>
  & Record<'marker', SVGLineElement>
  & Record<'point' | 'second', SVGCircleElement>
  & Record<'transport', HTMLElementTagNameMap['footer']>
  & Record<'table-dialog' | 'evidence', HTMLElementTagNameMap['dialog']>
  & Record<'table-title', HTMLElementTagNameMap['h2']>
  & Record<'table', HTMLElementTagNameMap['table']>
  & Record<'credits', HTMLElementTagNameMap['pre']>

export type InputId = {
  [K in keyof Elements]: Elements[K] extends HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement ? K : never
}[keyof Elements]
