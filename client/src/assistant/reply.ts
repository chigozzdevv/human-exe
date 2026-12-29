import { directedSites } from '../simulation/sites.ts'
import { orientation } from './orientation.ts'
import { sampleAnswer } from './solution.ts'
import { directedFocus,inspectAtoms,molecularAnswer } from './molecular.ts'
import { identifyStructure,molecularRequest } from '../simulation/molecular/terms.ts'
import type { Player } from '#player'
import { replayChapters,replayRange } from '../player/replay.ts'
import { answerRecording } from './recording.ts'
import { follow,followRequest } from './follow.ts'
import { passage } from './routes.ts'
import { normalize, minutes } from './normalize.ts'

const views = new Map(Object.entries({
  hepatocyte:'hepatocyte',hepatocytes:'hepatocyte','liver cell':'hepatocyte','endoplasmic reticulum':'hepatocyte',
  cyp1a2:'cyp','liver enzyme':'cyp',heme:'cyp',haem:'cyp',
  sinusoid:'sinusoid',sinusoids:'sinusoid','liver sinusoid':'sinusoid','hepatic sinusoid':'sinusoid',conversion:'conversion',paraxanthine:'conversion',
  villus:'villus', villi:'villus', 'intestinal villi':'villus',enterocyte:'enterocyte',enterocytes:'enterocyte',microvilli:'enterocyte',
  tubule:'tubule','renal tubule':'tubule','kidney tubule':'tubule',nephron:'glomerulus','proximal tubule':'tubule',
  'peritubular capillary':'tubule','peritubular capillaries':'tubule',reabsorption:'tubule',
  glomerulus:'glomerulus', 'kidney filter':'glomerulus',bladder:'bladder',ureter:'ureter',ureters:'ureter',
  heart:'heart', lungs:'lungs', stomach:'stomach', kidney:'kidney', kidneys:'kidney', oesophagus:'swallow', esophagus:'swallow',
  'blood brain barrier':'barrier',barrier:'barrier',bbb:'barrier','brain capillary':'barrier',
  'whole body':'body','small intestine':'gut','intestinal lining':'enterocyte','brain cells':'cell',cells:'cell',
  body: 'body', intestine: 'gut', gut: 'gut', brain: 'brain', liver: 'liver', blood: 'blood',
  bloodstream:'blood', circulation: 'blood', 'blood vessels': 'blood', 'blood flow': 'blood',
  'electron micrograph':'micrograph', 'electron microscopy':'micrograph', em:'micrograph', 'tissue section':'micrograph',
  'a synapse':'synapse', 'synaptic contact':'synapse', 'synaptic cleft':'synapse', 'cortical synapse':'synapse', neuron:'cell',
  'adenosine bound':'adenosine', 'caffeine bound':'receptor', 'caffeine receptor':'receptor',
  receptor: 'receptor', 'a2a receptor': 'receptor', cell: 'cell', 'cellular level': 'cell', 'cell surface': 'surface',
}))

const processes = new Map(Object.entries({
  'where it entered the blood':'absorption','where caffeine entered the blood':'absorption','entry into blood':'absorption',
  villus:'absorption',villi:'absorption','intestinal villi':'absorption',microvilli:'absorption',
  tubule:'reabsorption','renal tubule':'reabsorption','kidney tubule':'reabsorption',nephron:'kidney','tubular return':'reabsorption',
  glomerulus:'filtration',bladder:'drainage',ureter:'drainage',urine:'drainage',drainage:'drainage',
  recirculation:'recirculation',
  'renal artery':'recirculation','hepatic return':'recirculation',
  filtration:'filtration',kidneys:'kidney',kidney:'kidney','renal filtration':'kidney',elimination:'kidney',
  swallowing:'swallow', swallow:'swallow', stomach:'stomach', oesophagus:'swallow', esophagus:'swallow',
  absorption:'absorption', 'intestinal absorption':'absorption', portal:'portal','portal vein':'portal', 'portal circulation':'portal',
  'right heart':'right-heart','right atrium':'right-heart','right ventricle':'right-heart',
  'left heart':'left-heart','left atrium':'left-heart','left ventricle':'left-heart',
  lungs:'lungs',lung:'lungs','pulmonary circulation':'lungs','gas exchange':'lungs',
  'pulmonary artery':'lungs','pulmonary veins':'lungs','pulmonary vein':'lungs',
  carotid:'carotid','carotid artery':'carotid','carotid arteries':'carotid','left carotid artery':'carotid',
  heart:'heart', 'heart and lungs':'heart', bloodstream:'blood', 'blood plasma':'plasma', plasma:'plasma',
  arteriole:'arteriole', 'cerebral arteriole':'arteriole', 'brain arteriole':'arteriole',
  capillary:'capillary', capillaries:'capillary', 'brain capillary':'capillary', 'brain capillaries':'capillary',
  'cerebral microcirculation':'capillary','cerebral capillary':'capillary','capillary network':'capillary',
  'cerebral return':'cerebral-return','venous return from the brain':'cerebral-return',
  'cerebral venous return':'cerebral-return','brain vein':'cerebral-return','brain veins':'cerebral-return',
  barrier:'barrier', 'blood brain barrier':'barrier', 'barrier crossing':'barrier', 'caffeine crossing the blood brain barrier':'barrier',
  binding:'binding', 'receptor binding':'binding', 'adenosine':'binding','a₂a':'binding','binding site':'binding', 'a2a':'binding', 'caffeine at the receptor':'binding',
  sinusoid:'sinusoid','liver sinusoid':'sinusoid','hepatic sinusoid':'sinusoid',conversion:'sinusoid',
  cyp1a2:'transformation',heme:'transformation',hepatocyte:'transformation','liver cell':'transformation',
  metabolism:'liver', 'caffeine breakdown':'liver', clearance:'liver', 'paraxanthine':'transformation',
}))

for(const [view,id] of Object.entries(directedSites)){
  for(const name of [id,'PDB '+id,'structure '+id]){
    views.set(normalize(name),view)
    processes.set(normalize(name),processes.get(view)??(view==='cyp'?'transformation':'binding'))
  }
}

export function directedView(player:Player,request:string) {
  if(!player.event.journey)return
  const name=normalize(request).replace(/^(?:show|inspect|follow|take me to|go to|zoom into|focus on)(?: me)? /,'').replace(/^(?:the|a|an) /,'')
  const view=molecularRequest(name)?directedFocus(player):views.get(name)??name
  if(view&&!['wide','end','back'].includes(view)&&Object.hasOwn(player.event.views,view))return view
}

export function returning(text:string) {
  return /^(?:(?:go |take me )?back|return)(?: to (?:my |the |that )?(?:saved |previous |original )?(?:position|moment|view|run|time|journey))?$/.test(text)
}

export function reply(player: Player, raw: string, now: number): string {
  const text = normalize(raw.replace(/0\.5[×x]/gi, 'half speed'))
  const frame = player.current()
  const { event } = player
  if(returning(text)) {
    if(!player.marked)return 'There is no saved moment in this run.'
    player.restore()
    return 'Returned to the saved moment.'
  }
  if (/^(make it twice as fast|double playback speed|half speed|normal speed)$/.test(text)) {
    const rate = text === 'half speed' ? 0.5 : text === 'normal speed' ? 1 : 2
    player.clock.speed(rate, now)
    return 'Film speed is ' + rate + '×. Press Play to continue.'
  }
  const tracking=followRequest(event,text)
  if(tracking){
    const recorded=tracking.origin&&passage(player,text,now,true)
    if(recorded)return recorded
    return follow(player,tracking,now,name=>event.journey?processes.get(name)??directedView(player,name):undefined)
  }
  const response=sampleAnswer(player,text,now)??inspectAtoms(player,text)
  if(response)return response
  const state=event.depiction?.sample(frame)
  const explanation=molecularAnswer(text,frame,state)??orientation(text,event,frame,state)
  if(explanation)return explanation
  const route=passage(player,text,now)
  if(route)return route
  if (event.track) return answerRecording(player, text, now)
  const jump = text.match(/^(?:go|jump|seek) to (\d+) *(h|hours?|min|minutes?)$/)
  if (jump) {
    const t = minutes(jump[1], jump[2])
    if (t > frame.run.horizon) return 'That time is beyond this run.'
    player.jump(t)
    return 'At ' + t + ' minutes after intake.'
  }
  const delta = text.match(/^what changed (?:in|over) the last (\d+) *(h|hours?|min|minutes?)$/)
  if (delta) {
    const start = frame.minutes - minutes(delta[1], delta[2])
    if (start < 0 && frame.minutes === 0) return 'The interval starts before intake. No earlier data is available.'
    const [name, unit] = event.signals[frame.signal]
    if (frame.run.track) throw TypeError('Expected an analytic run')
    const before = frame.run.at(Math.max(0,start))[frame.signal]
    const after = frame.values[frame.signal]
    if (after == null) return 'Reading unavailable.'
    const elapsed=frame.minutes<1?Number((frame.minutes*60).toPrecision(3))+' s':Number(frame.minutes.toFixed(2))+' min'
    const interval = start < 0 ? 'This covers the '+elapsed+' since intake. ' : ''
    return interval + name + ' changed from ' + before.toFixed(2) + ' to ' + after.toFixed(2) + ' ' + unit +
      ' (' + (after - before).toFixed(2) + ' ' + unit + ').'
  }
  if (/^(?:show me )?what(?:['’]s| is) happening at (?:the )?cellular level$/.test(text)) {
    player.inspect('cell')
    return event.explain('cell', player.current())
  }
  if(identifyStructure(text)&&event.journey)return event.journey.detail(frame)
  const target=directedView(player,text)
  if (target) {
    player.inspect(target)
    return 'Inspecting at '+frame.minutes.toFixed(2)+' min. '+(event.journey?.detail(player.current())??'')
  }
  const replay = text.match(/^(?:replay|show(?: me)?) (?:the )?([a-z0-9₂ ]+?)(?: part)?(?: (?:at )?(half speed))?$/)
  if (replay) {
    const chapter = molecularRequest(replay[1])?(directedFocus(player)==='cyp'?'transformation':'binding'):processes.get(replay[1]) ??
      (replayChapters(event,player.cut).includes(replay[1])?replay[1]:views.get(replay[1]))
    if (!chapter || !replayRange(event,player.cut,chapter)) return 'That chapter is outside this edit.'
    const rate = replay[2] ? 0.5 : 1
    player.replay(chapter, rate, now)
    return 'Replaying ' + replay[1] + ' at ' + rate + '×.'
  }
  if (/^what if (?:it|caffeine) cleared (more slowly|slower|faster)$/.test(text)) {
    player.compare(text.endsWith('faster') ? 3 : 8)
    return 'Both models share the same elapsed time. Only the half-life changes.'
  }
  return event.explain(text, frame)
}
