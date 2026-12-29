import type { Body } from '#player'
import { pelvicAdditions } from '../pelvis/fit.ts'
import { nerves } from '../../simulation/nerves.ts'
import parts from '../../../../studio/assets/atlas/catalog.json' with { type: 'json' }

export const systems = {
  all: 'Full body', organs: 'Organs', skeleton: 'Skeleton', muscles: 'Muscles',
  vessels: 'Blood vessels', nerves: 'Brain & nerves',
}
export type System = keyof typeof systems
export type Scale = 'body' | 'brain' | 'cortical'
export type Surface = 'glass' | 'surface' | 'slice'

const regions = [
  ['cortex', 'Cerebral cortex', '#d5e1e8'], ['cerebellum', 'Cerebellum', '#dd9289'],
  ['brainstem', 'Brainstem', '#f4c5a3'], ['callosum', 'Corpus callosum', '#ffe4b3'],
  ['ventricles', 'Ventricles', '#62c7cb'], ['caudate', 'Caudate nucleus', '#fc9663'],
  ['thalamus', 'Thalamus', '#ffbf61'], ['hippocampus', 'Hippocampus', '#ff7663'],
  ['amygdala', 'Amygdala', '#de5367'], ['putamen', 'Putamen', '#ff9c83'],
  ['white', 'White matter', '#efdbce'], ['deep', 'Other structures', '#e0b2b1'],
  ['neuron', 'Cortical neuron', '#f6c282'], ['capillaries', 'Blood vessels', '#c8555a'],
].map(([key, label, color]) => ({ key, label, color, system: 'organs', category: 'Nervous' }))
const excluded = {
  male: new Set(['breast_l', 'breast_r', 'uterus', 'fallopian_tubes', 'ovary_l', 'ovary_r', 'vagina']),
  female: new Set(['reproductive', 'prostate']),
}
const costal={key:'costal_cartilage',label:'Costal cartilage',system:'skeleton',category:'Thorax',color:'#d5c2b0'}
export function structures(body: Body, scale: Scale) {
  if (scale === 'body') return [...parts.filter(p => !excluded[body].has(p.key)),costal,...pelvicAdditions(body).map(k=>catalog.get(k)!)]
  return scale === 'brain' ? regions.slice(0, 12) : regions.slice(12)
}
export const catalog = new Map([...regions, ...parts,costal].map(p => [p.key, p]))
for(const [key,label,color] of [['urethra','Urethra','#ce9586'],['cervix','Cervix','#db9187'],['seminal','Seminal vesicles and ducts','#d4a682']]){
  catalog.set(key,{key,label,color,system:'organs',category:key==='urethra'?'Urinary':'Reproductive'})
}
for(const side of ['l','r'])for(const [name,item,color] of [
  ['testis','Testis','#ecb196'],['epididymis','Epididymis','#bf7d70'],['deferent','Vas deferens','#eed5ae'],
]){
  const key=name+'_'+side,label=item+' ('+side.toUpperCase()+')'
  catalog.set(key,{key,label,color,system:'organs',category:'Reproductive'})
}
for(const [name,label] of Object.entries(nerves)) {
  const key='nerve_'+name
  catalog.set(key,{key,label,color:'#f6d795',system:'nerves',category:'Nervous'})
}
catalog.set('urinary',{key:'urinary',label:'Urinary system',color:'#edaf89',system:'organs',category:'Urinary'})
catalog.set('pelvic',{key:'pelvic',label:'Reproductive system',color:'#dd9289',system:'organs',category:'Reproductive'})
catalog.set('synapse',{key:'synapse',label:'Cortical synapse',color:'#9ab2b9',system:'organs',category:'Nervous'})
export const brainNames = regions.map(r => r.key)

// These muscle surfaces support the arterial wall, respiration and pelvic registration even when hidden.
const anchors = new Set(['abdominal_muscles', 'diaphragm', 'pelvic_floor'])
export const muscleLayers = new Set(parts.filter(p => p.system === 'muscles' && !anchors.has(p.key)).map(p => p.key))

const central = new Set(['brain', 'cerebellum', 'brainstem', 'eye_l', 'eye_r', 'pituitary'])
export const belongs = (key: string, system: System) => {
  const group = catalog.get(key)?.system
  if (system === 'all') return group !== 'muscles' && !key.startsWith('breast_')
  if (system === 'nerves' && central.has(key)) return true
  if (system === 'vessels' && key === 'heart') return true
  return group === system
}

export function pigment(key: string, scale: Scale) {
  if (scale !== 'body') return brainNames.indexOf(key) + 1
  const group = catalog.get(key)?.system
  if (key === 'skin') return 15
  if (key==='costal_cartilage')return 27
  if (group === 'skeleton') return 16
  if (group === 'muscles') return 17
  if (group === 'nerves') return 18
  if (group === 'vessels') return key.startsWith('ve') ? 19 : 20
  if (key === 'heart') return 21
  if (key.startsWith('lung')) return 22
  if (key === 'liver') return 23
  if (key === 'gallbladder') return 32
  if (key === 'pancreas') return 33
  if (key.startsWith('kidney_')) return 34
  if (key === 'spleen') return 35
  if (key.startsWith('adrenal_')) return 36
  if (key === 'brain' || key === 'cerebellum') return 24
  if (key === 'small_intestine' || key === 'stomach') return 25
  if (key === 'colon') return 26
  if (key.includes('bronchi') || key === 'trachea' || key.includes('eye')) return 27
  if(key==='uterus'||key==='prostate'||key==='vagina')return 29
  if(key==='seminal'||key==='fallopian_tubes'||key==='cervix'||key==='urethra')return 30
  if(key.startsWith('epididymis_')||key.startsWith('deferent_'))return 30
  if(key.startsWith('testis_')||key.startsWith('ovary_'))return 31
  return 28
}
