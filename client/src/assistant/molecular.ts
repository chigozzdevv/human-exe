import { sourceLabel } from '../simulation/molecular/reference.ts'
import { coffeePlace } from '../simulation/caffeine/transport.ts'
import { profile } from '../simulation/oral.ts'
import complexes from '../../../data/parameters/receptor.json' with {type:'json'}
import { bindingSite,receptorPose } from '../simulation/sites.ts'
import { compartment,compound,protein,residue } from '../simulation/molecular/library.ts'
import { separation } from '../simulation/molecular/contacts.ts'
import type { Observation } from '../simulation/activity.ts'
import type { Frame } from '#player'

const distance=/\b(?:how (?:close|far)|distance|angstroms?|closest (?:atoms?|contact)|dotted (?:lines?|links?)|what (?:are|do) (?:these |the |those )?(?:lines|dots|contacts))\b/
const evidence=/^(?:is (?:this|that|it) (?:real|accurate|measured|an? (?:real |measured )?(?:structure|binding pose|interaction|prediction))|what (?:is|was) (?:real|measured|observed|modeled|modelled)(?: here)?|where (?:does|did) (?:this|the) (?:structure|model) come from|which structure is this|what is bound(?: here)?|is (?:it|the drug) (?:actually )?bound)$/
export const directedSites={
  receptor:complexes.caffeine.id,
  adenosine:complexes.adenosine.id,
  cyp:profile.solutes.caffeine.enzyme,
}

const reference=/^(?:is (?:this|it|that|the (?:protein|structure|receptor|model|enzyme)) (?:human|(?:a )?human (?:protein|structure|receptor|enzyme)|from a human|an? (?:animal|prediction|human model))|(?:what|which) (?:animal|species|organism|source|resolution|method|experiment|pdb(?: id)?)(?: is (?:this|it|that)(?: from)?| was used)?|(?:what(?:'s| is) the |show (?:me )?(?:the )?)?(?:species|resolution|protein source|structure source|experimental method|pdb(?: id)?))$/
const glossary=/^(?:what (?:are|do) (?:those |the |these )?colou?rs(?: mean| represent)?|explain (?:the )?colou?rs)$/

export function molecularAnswer(text:string,frame:Frame,state?:Observation){
  const measure=distance.test(text)
  const palette=glossary.test(text)
  const origin=reference.test(text)
  if(!measure&&!palette&&!origin&&!evidence.test(text))return
  const sample=state?.molecular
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
    if(origin){
      if(free||sample.pair!=null)return 'The free molecules are chemical structures. The protein reference for this step is '+source
      return model.name+' · '+source
    }
    if(sample.pair!=null){
      if(measure)return 'The two free structures share a display scale. The space between them has no physical meaning.'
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
    const detail=molecule?molecule.name+' · '+('cid'in molecule?'PubChem CID '+molecule.cid:
      'pdb'in molecule?'PDB '+molecule.pdb:'PDB chemical component '+molecule.ccd)+'. ':''
    return detail+model.name+' · '+source+' '+script.evidence
  }
  const site=state?.medicine?.binding??state?.binding
  const here=state?.visit?.site??state?.medicine?.site
  const place=!frame.run.track?coffeePlace(frame):undefined
  const current=here==='binding'?site:place==='cyp'?bindingSite(directedSites.cyp):
    place==='receptor'||place==='adenosine'?bindingSite(complexes[receptorPose(frame)].id):undefined
  if(!current)return
  if(measure)return separation(current)
  if(palette)return 'The atom colours distinguish elements. Red marks oxygen and blue marks nitrogen. Colour does not measure concentration or binding strength.'
  const label=current.name+' · '+current.target+' · PDB '+current.id+'. '+sourceLabel(current.reference)
  if(origin)return label
  return label+(place==='cyp'?' The heme position is deposited. Caffeine is shown separately.':
    ' The binding pose comes from a deposited structure. This run does not measure occupancy in a person.')
}
