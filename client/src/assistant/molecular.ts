import { chemicalSource } from '../simulation/molecular/solution.ts'
import { sourceLabel } from '../simulation/molecular/reference.ts'
import { coffeePlace } from '../simulation/caffeine/transport.ts'
import { bindingSite,receptorPose,directedSites } from '../simulation/sites.ts'
import { compartment,compound,protein,residue } from '../simulation/molecular/library.ts'
import { separation } from '../simulation/molecular/contacts.ts'
import type { Observation } from '../simulation/activity.ts'
import type { Frame,Player } from '#player'

const distance=/\b(?:how (?:close|far)|distance|angstroms?|closest (?:atoms?|contact)|dotted (?:lines?|links?)|what (?:are|do) (?:these |the |those )?(?:lines|dots|contacts))\b/
const evidence=/^(?:is (?:this|that|it) (?:real|accurate|measured|an? (?:real |measured )?(?:structure|binding pose|interaction|prediction))|what (?:is|was) (?:real|measured|observed|modeled|modelled)(?: here)?|where (?:does|did) (?:this|the) (?:structure|model) come from|which structure is this|what is bound(?: here)?|is (?:it|the drug) (?:actually )?bound)$/

const atomic=/^(?:(?:show|find|inspect|highlight|focus on|zoom in on|zoom into|take me to)(?: me)? )?(?:the )?(?:closest atoms?|closest (?:pair|contact)|atoms|atomic contact|atomic detail|active residue|contact atoms|contact pair|interacting atoms|coordinating atoms|highlighted residue|highlighted atoms|binding contact)$/

export function activeReference(f:Frame){
  if(f.run.track)return
  const place=coffeePlace(f)
  if(place==='cyp')return 'cyp'
  if(place==='receptor'||place==='adenosine')return receptorPose(f)==='adenosine'?'adenosine':'receptor'
}

export function directedFocus(player:Player){
  const frame=player.current()
  const site=player.event.journey?.place?.(frame)
  if(site&&['liver','sinusoid','hepatocyte','conversion'].includes(site)&&player.event.views.cyp)return 'cyp'
  return activeReference(frame)??'receptor'
}

export function inspectAtoms(player:Player,text:string){
  if(!atomic.test(text))return
  const f=player.current(),event=player.event
  if(f.volume||f.solute)return 'This view shows an isolated solute. No protein contact is present. Ask to go back to the tissue first.'
  const state=event.depiction?.sample(f)
  const stage=state?.molecular
  const binding=(state?.visit??state?.medicine)?.site==='binding'
  if(stage&&(!binding||stage.weight>.5)){
    const target=stage.weight>.5?stage.protein:stage.nearby?.protein??'protein'
    player.inspect(target,true)
    const selected=event.depiction!.sample(player.current()).molecular!
    const model=protein(selected.script.structure)
    const mark=residue(model,selected.script.omitLigand)
    if(mark)return mark.label+' is highlighted as a structural landmark. No bound ligand is displayed here. '+selected.script.evidence
    return separation(model)+' '+selected.script.evidence
  }
  const view=directedFocus(player)
  const pose=event.journey?bindingSite(directedSites[view]):state?.binding??state?.medicine?.binding
  if(!pose)return
  player.inspect(event.journey?view:'binding',true)
  return pose.name+' · '+pose.target+'. '+separation(pose)
}

const reference=/^(?:is (?:this|it|that|the (?:protein|structure|receptor|model|enzyme)) (?:human|(?:a )?human (?:protein|structure|receptor|enzyme)|from a human|an? (?:animal|prediction|human model))|(?:what|which) (?:animal|species|organism|source|resolution|method|experiment|pdb(?: id)?)(?: is (?:this|it|that)(?: from)?| was used)?|(?:what(?:'s| is) the |show (?:me )?(?:the )?)?(?:species|resolution|protein source|structure source|experimental method|pdb(?: id)?))$/
const glossary=/^(?:what (?:are|do) (?:those |the |these )?colou?rs(?: mean| represent)?|explain (?:the )?colou?rs)$/

export function molecularAnswer(text:string,frame:Frame,state?:Observation){
  if(frame.volume||frame.solute)return
  const measure=distance.test(text)
  const palette=glossary.test(text)
  const origin=reference.test(text)
  if(!measure&&!palette&&!origin&&!evidence.test(text))return
  const sample=state?.molecular
  if(palette&&frame.pose.atomic)return 'The brighter atoms mark the selected contact or residue. Oxygen is red, nitrogen blue and sulfur yellow. Dots indicate proximity or metal coordination.'
  if(state?.cortical?.place){
    if(measure)return 'The contact geometry is segmented and smoothed. It cannot resolve a precise synaptic cleft width or the position of individual receptors.'
    return state.detail
  }
  if(sample&&sample.weight>.5){
    const {script,free}=sample
    const organelle=sample.camera<.163?compartment(script):undefined
    if(organelle)return organelle.text+' '+script.explanation
    const model=protein(script.structure)
    const source=(model.link?'AlphaFold ':'PDB ')+model.id+'. '+sourceLabel(model.reference)
    if(free&&script.permeation){
      if(palette)return 'Red oxygen and white hydrogen atoms move together as water molecules. The surrounding atoms form the channel wall.'
      if(measure)return 'The path was fitted to the protein coordinates. Spacing and movement are illustrative. '+script.evidence
      return model.name+' · '+source+' '+script.evidence
    }
    if(origin){
      if(free||sample.pair!=null)return 'The free molecules are chemical structures. The protein reference for this step is '+source
      return model.name+' · '+source
    }
    if(sample.pair!=null){
      if(measure)return 'The two free structures share a display scale. The space between them has no physical meaning.'
      if(palette&&script.mode==='cleavage')return 'Mint highlights mark the atoms at the split. The products have a common display scale.'
      if(palette)return 'Mint highlights identify the changed region. The two molecules are aligned by their common atoms.'
      return script.evidence
    }
    const landmark=residue(model,script.omitLigand)
    if(palette)return 'Oxygen is red, nitrogen blue and hydrogen white. '+
      (free?'The carbon colour distinguishes the free molecule.':landmark?'Mint green picks out '+landmark.label+'.':
        'Warm carbon colours distinguish the selected molecule from the surrounding protein.')
    if(measure){
      if(free)return compound(free).name+' is shown separately. Measuring its distance to the protein in this view would be misleading.'
      if(landmark)return 'The highlighted residue is '+landmark.label+'. This view has no bound ligand to measure. '+script.evidence
      const measured=separation(model)
      return measured&&script.compounds?.length?measured+' '+script.evidence:measured
    }
    const molecule=free&&compound(free)
    const detail=molecule?molecule.name+' · '+chemicalSource(molecule)+'. ':''
    return detail+model.name+' · '+source+' '+script.evidence
  }
  const site=state?.medicine?.binding??state?.binding
  const here=state?.visit?.site??state?.medicine?.site
  const place=activeReference(frame)
  const current=here==='binding'?site:place?bindingSite(directedSites[place]):undefined
  if(!current)return
  if(measure)return separation(current)
  if(palette)return 'The atom colours distinguish elements. Red marks oxygen and blue marks nitrogen. Colour does not measure concentration or binding strength.'
  const label=current.name+' · '+current.target+' · PDB '+current.id+'. '+sourceLabel(current.reference)
  if(origin)return label
  return label+(place==='cyp'?' The heme position is deposited. Caffeine is shown separately.':
    ' The binding pose comes from a deposited structure. This run does not measure occupancy in a person.')
}
