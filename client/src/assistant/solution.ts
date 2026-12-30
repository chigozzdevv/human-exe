import type { Frame,Player } from '#player'
import type { Intent } from './intent.ts'
import type { Experience } from '#events'
import { sceneAt } from '../player/place.ts'
import type { Role } from '../simulation/exposure/path.ts'
import type { Observation } from '../simulation/activity.ts'
import { chemicalFormula,molarMass } from '../simulation/molecular/composition.ts'
import { sampleText,singleText } from '../simulation/molecular/solution.ts'

function palette(elements:Set<string>){
  const colors:Record<string,string>={
    C:'gold carbon',H:'white hydrogen',O:'red oxygen',N:'blue nitrogen',S:'yellow sulfur',F:'green fluorine',
    ZN:'blue zinc',FE:'rust red iron',MG:'green magnesium',BR:'brown bromine',I:'violet iodine',
    CL:'green chlorine',NA:'violet sodium',P:'orange phosphorus',CA:'cyan calcium',K:'purple potassium',
  }
  return [...elements].map(e=>colors[e]).filter(Boolean).join(', ')+'.'
}

const vascularSites:Record<string,string>={vein:'venous',artery:'arterial',sinusoid:'liver',lungs:'lung',barrier:'brain'}

function links(event:Experience,frame:Frame,state?:Observation){
  if(frame.volume)return [frame.volume.key]
  if(state?.molecular&&state.molecular.weight>.5)return state.molecular.readings
  const place=state?.medicine?.site??state?.visit?.site??sceneAt(event,frame,state)
  const site=vascularSites[place]??place
  const role=site==='lung'?'lungs':site
  const key=state?.exposure?.labels[role as Role]?.key
  return [...(key?[key]:[]),'region.'+site,'region.met.'+site,site]
}

export function selectedPose(event:Experience,frame:Frame,state?:Observation){
  if(frame.volume||frame.solute||state?.cortical?.place)return
  const stage=state?.molecular
  if(stage&&stage.weight>.5)return stage.script.omitLigand?undefined:'component-'+stage.script.structure
  const place=event.journey?.reference(frame)
  if(place&&event.journey)return 'bound-'+event.journey.sites[place]
  if((state?.visit??state?.medicine)?.site==='binding'){
    const site=state?.medicine?.binding??state?.binding
    if(site)return 'bound-'+site.id
  }
}

export function sampleAnswer(player:Player,request:Intent,now:number){
  const frame=player.current()
  const { op, target, local }=request
  const bound=op==='bound',separate=op==='free',close=op==='single'
  if(!['sample','count','replaySample','bound','free','single'].includes(op)){
    const v=frame.solute??frame.volume
    if(!v)return
    if(['explain','position','current','evidence'].includes(op))return frame.volume?sampleText(frame.volume):singleText(v)
    if(op==='colors'||op==='markers'){
      const elements=new Set(v.model.atoms.map(a=>String(a[0])))
      if(v.model.hydration){elements.add('O');elements.add('H')}
      return v.model.name+' · '+palette(elements)
    }
    if(op==='formula'){
      if(v.model.deposit)return 'These coordinates may omit atoms. A full formula or molar mass cannot be calculated from the selection.'+
        (v.model.deposit.chemical?' Ask to see the free molecule.':'')
      return v.model.name+' · '+chemicalFormula(v.model)+' · '+molarMass(v.model).toFixed(2)+' g/mol for the represented chemical form.'+
        (v.model.unspecifiedCharge?' The reference leaves the net charge unspecified.':'')
    }
    if(op==='source'||op==='reference')return singleText(v)
    if(op==='calculation'){
      if(!frame.volume)return singleText(v)
      const eq=v.model.equivalence
      if(eq?.unit===frame.volume.unit)return 'This model uses '+eq.pmol+' pmol/L for each '+eq.unit+' of '+v.model.name+
        '. The result in mol/L is multiplied by the volume in litres and Avogadro’s constant, then rounded.'
      const mass=/mol\//.test(frame.volume.unit)?'':' The reference molar mass is '+molarMass(v.model).toFixed(2)+' g/mol.'
      return 'The concentration in mol/L is multiplied by Avogadro’s constant and the volume in litres. A cubic micrometre is one femtolitre. The displayed count is rounded to the nearest whole number.'+mass
    }
    return
  }
  const all=player.sampler?.fields??[]
  const {specimens:library=[],depiction}=player.event
  const specimens=library.filter(s=>!s.model.deposit)
  const state=depiction?.sample(frame)
  const stage=state?.molecular&&state.molecular.weight>.5?state.molecular:undefined
  const pose=frame.clip?.deposit??selectedPose(player.event,frame,state)
  const resolved=frame.solute?.model.deposit?frame.solute:library.find(s=>s.name===pose)
  const free=specimens.find(s=>s.name===resolved?.model.deposit?.chemical)
  if(bound||separate){
    const selected=bound?resolved:free
    if(!selected)return bound?'No deposited ligand is available in this view. Inspect a binding site first.':
      'This view has no matching independent chemical structure.'
    if(frame.solute!==selected)player.sample(selected.name,true,separate?resolved?.name:undefined)
    return singleText(selected)
  }
  const related=local||frame.inspecting||frame.volume?links(player.event,frame,state).flatMap(k=>all.filter(f=>f.key===k)):[]
  const fields=local?related:[...related,...all.filter(f=>!related.includes(f))]
  const shown=frame.solute??frame.volume??specimens.find(s=>s.name===stage?.free)
  const match=target?fields.find(f=>f.key===target):undefined
  const list=(items:typeof specimens)=>[...new Set(items.map(f=>f.model.name))].join(', ')+'.'
  if(close){
    if(local&&!target&&!shown&&stage?.pair!=null)return 'Choose a molecule by name. The comparison shows more than one.'
    const visible=shown??(local?resolved:free)
    const selected=target?specimens.find(f=>f.name===target):visible??
      (!local?specimens.find(s=>s.name===player.event.id)??specimens[0]:undefined)
    if(!selected)return 'Available structures include '+list(specimens)
    const candidates=fields.filter(f=>f.model===selected.model)
    const locations=links(player.event,frame,state??depiction?.sample(frame))
    const field=candidates.find(f=>f===selected)??locations.map(key=>candidates.find(f=>f.key===key)).find(Boolean)??
      (!local&&(candidates.find(f=>f.key===frame.signal)??(candidates.length===1?candidates[0]:undefined)))
    const sample=field&&!frame.volume&&!frame.solute&&!frame.chart?player.sampler?.read(field.key,frame.values,frame.source):undefined
    const via=sample?.count?sample:undefined
    player.sample(selected.name,true,undefined,via?.key)
    return (via?via.label+' · ':'')+singleText(selected)
  }
  if(!player.sampler)return 'This run has no absolute concentration linked to a single chemical structure. A molecule count would be speculative.'
  if(!fields.length)return 'No absolute concentration is linked to this view. Available samples include '+list(all)
  if(target&&!match)return (local?'No matching concentration is linked to this view. ':'')+'Available samples include '+list(fields)
  const linked=shown&&fields.find(f=>f.model===shown.model)
  if(!target&&shown&&!linked)return 'There is no concentration for '+shown.model.name+' in this view. Available samples include '+list(fields)
  const field=match||linked||related[0]||fields.find(f=>f.key===frame.signal)||fields[0]
  const sample=player.sampler.read(field.key,frame.values,frame.source)
  const description=(local&&stage?'Linked measurement for '+stage.script.title+'. ':'')+sampleText(sample)
  if(op==='replaySample'){
    const rate=request.rate??1
    player.replay('sample-'+field.key,rate,now)
    return 'Replaying '+field.model.name+' · '+field.label+' at '+rate+'×. The volume stays fixed as the concentration changes. Each shape is enlarged for visibility.'
  }
  if(op==='sample'&&sample.count!=null)player.sample(field.key)
  return description
}
