import type { Frame,Player } from '#player'
import { coffeePlace } from '../simulation/caffeine/transport.ts'
import type { Role } from '../simulation/exposure/path.ts'
import type { Observation } from '../simulation/activity.ts'
import { normalize } from './normalize.ts'
import { chemicalFormula,molarMass } from '../simulation/molecular/composition.ts'
import { sampleText,singleText } from '../simulation/molecular/solution.ts'

const single=/^(?:show|inspect|open|magnify|zoom into)(?: me)? (?:a |an |1 |1 single )?(?:single )?(?:(.+?) )?(?:molecule|ion)(?: of (.+?))?$/
const count=/^(?:how many (?:molecules|ions|particles)(?: (?:of|in|are in) (.+?))?(?: (?:are there|are here|are in (?:the |this )?(?:blood|plasma|sample)|per cubic micromet(?:er|re)|are present|is that|right now|now))?|(?:show (?:me )?)?(?:the )?(?:number of (?:molecules|ions)|(?:molecule|particle|ion) count))$/
const show=/^(show|inspect|open|replay|follow)(?: me)? (?:the |a |an )?(?:(.*?) )??(?:molecular |molecule |concentration |solute |blood |plasma )?sample(?: (?:of|in|from) (.+?))?(?: (?:at )?half speed)?$/
const details=/^(?:what (?:is this|molecule is this|am i (?:seeing|looking at)|does this mean|is happening(?: here)?|is going on)|what's (?:this|going on|happening(?: here)?)|explain (?:this|the sample)|where am i|identify|show readings|is (?:this|it) (?:real|accurate|measured))$/

function parse(text:string){
  const query=text.replace(/ (?:are )?(?:(?:from |in |at )?here|(?:at|in|from) this (?:site|organ|region|reaction))(?= (?:at )?half speed$|$)/,'')
    .replace(/sample of (?:this (?:molecule|ion)|it)$/,'sample')
    .replace(/^(show|inspect|open|magnify|zoom into)( me)? this (molecule|ion)$/,'$1$2 a single $3')
  return {local:text!==query,action:show.exec(query),question:count.exec(query),close:isolated(query)}
}

export function sampleRequest(text:string){
  const {action,question,close}=parse(normalize(text.replace(/0\.5[×x]/gi,'half speed')))
  return !!(action||question||close)
}

function isolated(text:string){
  if(!/\b(?:a |an |1 |single |of )/.test(text)||/\b(?:the|active|bound|other|original|new|product|starting)\b/.test(text))return
  return single.exec(text)
}

function palette(elements:Set<string>){
  const colors:Record<string,string>={
    C:'gold carbon',H:'white hydrogen',O:'red oxygen',N:'blue nitrogen',S:'yellow sulfur',F:'green fluorine',
    CL:'green chlorine',NA:'violet sodium',P:'orange phosphorus',CA:'cyan calcium',K:'purple potassium',
  }
  return [...elements].map(e=>colors[e]).filter(Boolean).join(', ')+'.'
}

const vascularSites:Record<string,string>={vein:'venous',artery:'arterial',sinusoid:'liver',lungs:'lung',barrier:'brain'}

function links(frame:Frame,state?:Observation){
  if(frame.volume)return [frame.volume.key]
  if(state?.molecular&&state.molecular.weight>.5)return state.molecular.readings
  const place=frame.run.track?state?.medicine?.site??state?.visit?.site??frame.view:coffeePlace(frame)
  const site=vascularSites[place]??place
  const role=site==='lung'?'lungs':site
  const key=state?.exposure?.labels[role as Role]?.key
  return [...(key?[key]:[]),'region.'+site,'region.met.'+site,site]
}

export function sampleAnswer(player:Player,text:string,now:number){
  const frame=player.current()
  if(/^(?:replay|show(?: me)?|follow) (?:the )?(?:blood|plasma) sample(?: (?:at )?half speed)?$/.test(text))return
  const {local,action,question,close}=parse(text)
  if(!action&&!question&&!close){
    const v=frame.solute??frame.volume
    if(!v)return
    if(details.test(text))return frame.volume?sampleText(frame.volume):singleText(v)
    if(/\b(colou?rs?|red|blue|yellow|white|gold)\b/.test(text)){
      const elements=new Set(v.model.atoms.map(a=>String(a[0])))
      if(v.model.hydration){elements.add('O');elements.add('H')}
      return v.model.name+' · '+palette(elements)
    }
    if(/\b(formula|mol(?:ar|ecular) (?:weight|mass)|atomic composition)\b/.test(text)){
      return v.model.name+' · '+chemicalFormula(v.model)+' · '+molarMass(v.model).toFixed(2)+' g/mol for the represented chemical form.'
    }
    if(/\b(source|structure|what is bound|resolution|pdb|species)\b/.test(text))return singleText(v)
    if(/\b(calculated?|work this out|counted|why (?:so many|so few|none|zero))\b/.test(text)){
      if(!frame.volume)return singleText(v)
      const eq=v.model.equivalence
      if(eq?.unit===frame.volume.unit)return 'This model uses '+eq.pmol+' pmol/L for each '+eq.unit+' of '+v.model.name+
        '. The result in mol/L is multiplied by the volume in litres and Avogadro’s constant, then rounded.'
      const mass=/mol\//.test(frame.volume.unit)?'':' The reference molar mass is '+molarMass(v.model).toFixed(2)+' g/mol.'
      return 'The concentration in mol/L is multiplied by Avogadro’s constant and the volume in litres. A cubic micrometre is one femtolitre. The displayed count is rounded to the nearest whole number.'+mass
    }
    return
  }
  const raw=[action?.[2],action?.[3]].filter(Boolean).join(' ')||question?.[1]||close?.[2]||close?.[1]
  const sought=raw?.replace(/^(?:the |a |an )/,'').replace(/^(?:blood|plasma|sample|this sample)$/,'')
  const all=player.sampler?.fields??[]
  const {specimens=[],depiction}=player.event
  const state=local||frame.inspecting?depiction?.sample(frame):undefined
  const stage=state?.molecular&&state.molecular.weight>.5?state.molecular:undefined
  const related=links(frame,state).flatMap(k=>all.filter(f=>f.key===k))
  const fields=local?related:[...related,...all.filter(f=>!related.includes(f))]
  const shown=frame.solute??frame.volume??specimens.find(s=>s.name===stage?.free)
  const aliases=(f:typeof specimens[number])=>[f.name,f.model.name,...f.model.aliases??[]].map(normalize)
  const matches=(f:typeof specimens[number])=>aliases(f).includes(sought??'')
  const words=(s:string)=>normalize(s).replace(/\b(?:my|the|in|of|are|at|now|and|from)\b/g,' ').split(/[\s·]+/).filter(Boolean)
  const wanted=words(sought??'')
  const available=fields.filter(f=>{
    const keys=words([...aliases(f),f.label].join(' '))
    return wanted.length&&wanted.every(k=>keys.includes(k))
  })
  const match=sought?fields.find(f=>matches(f)||normalize(f.label)===sought)||
    available.find(f=>f.key===frame.volume?.key)||available[0]:undefined
  const list=(items:typeof specimens)=>[...new Set(items.map(f=>f.model.name))].join(', ')+'.'
  if(close&&specimens.length){
    const ion=text.includes(' ion')
    if(local&&!sought&&!shown&&stage?.pair!=null)return 'Choose a molecule by name. The comparison shows more than one.'
    const visible=shown??(local?related[0]:undefined)
    const selected=specimens.find(matches)??match??(!sought?(visible??
      (!local?specimens.find(s=>(s.model.atoms.length===1)===ion)??specimens[0]:undefined)):undefined)
    if(!selected)return 'Available structures include '+list(specimens)
    player.sample(selected.name,true)
    return singleText(selected)
  }
  if(!player.sampler)return 'This run has no absolute concentration linked to a single chemical structure. A molecule count would be speculative.'
  if(!fields.length)return 'No absolute concentration is linked to this view. Available samples include '+list(all)
  if(sought&&!match)return (local?'No matching concentration is linked to this view. ':'')+'Available samples include '+list(fields)
  const linked=shown&&fields.find(f=>f.model===shown.model)
  if(!sought&&shown&&!linked)return 'There is no concentration for '+shown.model.name+' in this view. Available samples include '+list(fields)
  const field=match||linked||related[0]||fields.find(f=>f.key===frame.signal)||fields[0]
  const sample=player.sampler.read(field.key,frame.values,frame.source)
  const description=(local&&stage?'Linked measurement for '+stage.script.title+'. ':'')+sampleText(sample)
  if(action?.[1]==='replay'){
    const rate=text.endsWith('half speed')?.5:1
    player.replay('sample-'+field.key,rate,now)
    return 'Replaying '+field.model.name+' · '+field.label+' at '+rate+'×. The volume stays fixed as the concentration changes. Each shape is enlarged for visibility.'
  }
  if(action&&sample.count!=null)player.sample(field.key)
  return description
}
