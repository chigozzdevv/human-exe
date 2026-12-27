import type { ArteryView } from './state.ts'
import type { Body } from '#player'
import { nerves } from '../../simulation/nerves.ts'
import { structures, type Scale, type System } from './catalog.ts'

export type Destination =
  | { trip: true }
  | { head: true }
  | { artery: ArteryView }
  | { system: System }
  | { scale: Scale, key: string | null }

function names(body: Body) {
  const map = new Map<string, Destination>()
  for (const scale of ['body', 'brain', 'cortical'] as const) {
    for (const part of structures(body, scale)) {
      const target = { scale, key: part.key }
      const name = part.label.toLowerCase()
      const side = name.match(/^(.*) \(([lr])\)$/)
      if (side) map.set((side[2] === 'l' ? 'left ' : 'right ') + side[1], target)
      map.set(name, target)
      map.set(part.key.replaceAll('_', ' '), target)
    }
  }
  for(const [kind,name] of Object.entries(nerves)) {
    const target={scale:'body' as const,key:'nerve_'+kind}
    const term=name.toLowerCase()
    map.set(term,target)
    if(term.endsWith(' nerve')) {
      map.set(term+'s',target)
      map.set(term.slice(0,-6),target)
    }
  }
  map.set('spine nerves',{scale:'body',key:'spinal_cord'})
  map.set('peroneal nerve',{scale:'body',key:'nerve_fibular'})
  map.set('fibular nerve',{scale:'body',key:'nerve_fibular'})
  map.set('vagal nerves',{scale:'body',key:'nerve_vagus'})
  map.set('motor nerves',{scale:'body',key:'nerve_motor'})
  const groups: Record<System, string[]> = {
    all: ['body', 'whole body', 'full body'],
    skeleton: ['skeleton', 'skeletal system', 'bones'],
    muscles: ['muscle', 'muscles', 'muscular system'],
    vessels: ['vessels', 'blood vessels', 'circulatory system', 'circulation', 'blood flow', 'arteries and veins'],
    nerves: ['nerves', 'brain and nerves', 'nervous system'],
    organs: ['organs', 'internal organs'],
  }
  for (const key of Object.keys(groups) as System[])
    for (const term of groups[key]) map.set(term, { system: key })
  for (const label of ['cerebral artery', 'brain artery', 'artery', 'cerebral arteriole', 'arteriole']) map.set(label, { artery: 'cutaway' })
  map.set('inside the artery', { artery: 'lumen' })
  map.set('artery wall', { artery: 'wall' })
  map.set('brain', { scale: 'brain', key: null })
  for (const word of ['cells','the cells','cell','brain cells','cortical sample','cortical cells','cellular level','cellular view','surrounding cells'])
    map.set(word, { scale: 'cortical', key: null })
  for (const word of ['inside','inside the vessel','inside the artery','inside the arteriole','bloodstream','lumen','enter the vessel','enter the artery'])
    map.set(word, { artery: 'lumen' })
  for (const word of ['vessel wall','arteriole wall','the wall','wall']) map.set(word, { artery: 'wall' })
  const pelvic=(term:string,key:string)=>map.set(term,{scale:'body',key})
  for(const term of ['kidneys','renal system','urinary system','urinary tract','ureters'])
    pelvic(term,'urinary')
  for(const term of ['reproductive','reproductive system','reproductive organs','pelvic organs','pelvic circulation','pelvic blood supply'])
    pelvic(term,'pelvic')
  if(body==='female'){
    for(const term of ['womb','uterine wall','uterine artery','uterine circulation'])pelvic(term,'uterus')
    for(const term of ['ovaries','ovarian anatomy'])pelvic(term,'pelvic')
    pelvic('fallopian tube','fallopian_tubes')
  }else{
    for(const term of ['vas deferens','deferent ducts','epididymis','testis','testes','testicles'])pelvic(term,'pelvic')
    pelvic('seminal vesicles','seminal')
    pelvic('prostatic plexus','prostate')
    pelvic('prostate gland','prostate')
  }
  map.set('head', { head:true })
  map.set('face', { head:true })
  map.set('brain vessel', { artery:'cutaway' })
  map.set('blood vessel', { artery:'cutaway' })
  for(const word of ['synapse','a synapse','synaptic contact','synaptic cleft','cortical synapse'])
    map.set(word,{scale:'cortical',key:'synapse'})
  map.set('brain tissue', { scale:'cortical', key:null })
  return map
}
const targets = { female: names('female'), male: names('male') }

export function destination(input: string, body: Body) {
  const text = input.toLowerCase().trim().replace(/[.? !]+$/, '').replace(/\s+/g, ' ')
  if (/^(?:(?:please|show|take|me|zoom|travel|go|from|the|whole|body|down|in|into|to|human|brain|cortical) )*cells? (?:and|then) (?:back|return)(?: to (?:the )?(?:whole )?body)?$/.test(text))
    return { trip:true } as const
  const name = text.replace(/^(?:please )?(?:show (?:me )?|open |view |inspect |explore |look at |zoom (?:in )?on |zoom (?:into|to) |take me (?:to|into) |go (?:to|into) |focus on )?(?:the |my )?/, '')
  return targets[body].get(name)
}
