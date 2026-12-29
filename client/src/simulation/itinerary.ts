export const names={
  pituitary:'Pituitary gland',ovary:'Ovary',testis:'Testis',steroid:'Steroidogenic cells',uterus:'Uterus',prostate:'Prostate',
  lipoprotein:'LDL particle',plasma:'Blood plasma',leukocyte:'White blood cell',barrier:'Blood–brain barrier',csf:'Cerebrospinal fluid',
  joint:'Knee',adipose:'Adipose tissue',skin:'Skin',infusion:'Peripheral vein',
  adrenal:'Adrenal gland',medulla:'Adrenal medulla',pancreas:'Pancreas',islet:'Pancreatic islet',
  swallow:'Oesophagus',lacteal:'Lacteal',lymph:'Lymph node',duct:'Thoracic duct',
  mouth:'Mouth',trachea:'Trachea',airway:'Airways',alveolus:'Alveolus',
  channel:'Acetylcholine channel',binding:'Binding site',body:'Body',stomach:'Stomach',gut:'Small intestine',absorption:'Absorption',portal:'Portal vein',
  liver:'Liver',sinusoid:'Liver sinusoid',vein:'Vena cava',artery:'Aorta',heart:'Heart',lungs:'Lungs',brain:'Brain',
  pressure:'Arterial pressure',gland:'Gastric gland',kidney:'Kidney',glomerulus:'Glomerulus',tubule:'Tubule',carrier:'NKCC2',
  ureter:'Ureter',bladder:'Bladder',muscle:'Muscle',junction:'Neuromuscular junction',
} as const

export type Site=keyof typeof names
export type Stop={id:Site,title:string,from:number,to:number,arrival?:number,transferEnd?:number}

export function itinerary() {
  const stops:Stop[]=[]
  const places:Record<string,string>={}
  const sections:Record<string,[number,number]>={}
  function step(id:Site,to:number) {
    const from=stops.at(-1)?.to??0
    if(!(to>from&&to<=1))throw RangeError('Interrupted visit to '+id)
    stops.push({id,title:names[id],from,to})
    places[id]=names[id]
    sections[id]=[sections[id]?.[0]??from,to]
  }
  const select=(progress:number,id?:string)=>{
    if(!(progress>=0&&progress<=1)||stops.at(-1)?.to!==1)throw RangeError('Invalid journey position')
    const index=Math.max(0,stops.findLastIndex(s=>progress>=s.from))
    const current=stops[index]
    const fraction=(progress-current.from)/(current.to-current.from)
    const site=id && Object.hasOwn(names,id)?id as Site:current.id
    const before=stops[index-1]?.id
    return {site,from:before??('body' as Site),next:id?undefined:stops[index+1]?.id,phase:id?0.5:fraction,locked:!!id,
      ...(!id&&current.transferEnd?{transferEnd:current.transferEnd}:{}),
      ...(!id&&before==='body'&&site==='swallow'?{approached:true}:{})}
  }
  return {select,places,sections,stops,step}
}

export type Visit=ReturnType<ReturnType<typeof itinerary>['select']>
