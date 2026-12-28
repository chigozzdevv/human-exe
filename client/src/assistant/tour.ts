import type { Frame } from '#player'
import { onSection } from '../player/transit.ts'
import { coffeeDetail } from '../simulation/caffeine/transport.ts'
import type { Tour } from '../player/experience.ts'

export const tourHelp='I can explain a visual cue, read a model value or compare a time interval. Personal outcomes are outside this example.'

export function explainTour(tour: Tour) {
  const { explanations } = tour
  return function explain(text: string, frame: Frame): string {
    const { minutes, run } = frame
    if (run.track) throw TypeError('Expected a caffeine calculation')
    if(onSection(frame)&&/\b(micrograph|measured|electron|microscope|colors?|colours?|real|accurate)\b/.test(text))return coffeeDetail(frame)
    if(frame.view==='synapse'&&/\b(synapse|inhibitory|axon|dendrite|surfaces?)\b/.test(text))return coffeeDetail(frame)
    if(/^(?:what|why|explain).*\b(synapse|synaptic contact|synaptic cleft)\b/.test(text))
      return 'A synapse is a contact where one cell can signal to another. Say “Show a synapse” to inspect a contact from H01.'
    if((frame.view==='receptor'||frame.view==='adenosine')&&/\b(dots?|dotted|dashes|dashed|contacts?|lines?|angstroms?)\b/.test(text))
      return 'The small dots mark nitrogen and oxygen atoms across the pocket that lie 2.4–3.5 Å apart. They indicate proximity, without proving a bond.'
    if(/\b(astrocytes?|teal branches|blue branches|neighbou?ring cells)\b/.test(text))
      return 'Around the capillary, teal marks selected astrocyte processes from H01. Around the larger arteriole, the surrounding cells and vessel lining are reconstructed.'
    const values = run.at(minutes)
    if (run.field) {
      const summary=values
      const fmt=(v:number)=>v.toFixed(2)
      if ('myocardium' in tour.signals && /\b(how much|amount|level|concentration|where)\b/.test(text) && !/\bparaxanthine\b/.test(text)){
        if (/\b(vein in (?:my|the) arm|arm vein|venous blood)\b/.test(text))
          return 'The arm vein model gives '+summary.venous.toFixed(3)+' mg/L, compared with '+summary.plasma.toFixed(3)+' mg/L at the aortic outlet.'
        for(const [key,match,title] of [
          ['myocardium',/\b(heart|heart muscle|myocardium)\b/,'heart muscle'],
          ['gonadal',/\b(gonads?|gonadal tissue|ovaries|ovary|testes|testis)\b/,'the paired gonadal tissue pool'],
          ['bladderWall',/\b(bladder wall|vesical tissue)\b/,'the bladder wall tissue'],
          ['pelvic',/\b(pelvic (pool|bed|tissue)|pelvis)\b/,'the combined pelvic tissue pool'],
          ['bowelTissue',/\b(intestinal tissue|gut tissue)\b/,'intestinal tissue after uptake'],
          ['lungTissue',/\blungs?\b/,'lung tissue'],
          ['spleenTissue',/\bspleen\b/,'spleen tissue'],
          ['renalTissue',/\b(renal|kidney) tissue\b/,'kidney tissue'],
        ] as const){
          if(match.test(text))return 'The model estimates '+summary[key].toFixed(3)+' mg of caffeine in '+title+', excluding blood in the vessels.'
        }
      }
      if ('primaryMass' in tour.signals && /\bparaxanthine\b/.test(text)) {
        if(/\b(urine|urinary|bladder|excreted|voided)\b/.test(text))
          return 'The bladder holds '+fmt(summary.primaryBladder)+' mg of paraxanthine. '+fmt(summary.primaryVoided)+' mg has left the body.'
        if(/\b(how much|remaining|left|formed|where|now)\b/.test(text))
          return 'Blood and tissues hold '+fmt(summary.primaryMass)+' mg of paraxanthine. Of the '+fmt(summary.primaryFormed)+' µmol formed, '+fmt(summary.primaryCleaved)+' µmol has undergone further metabolism.'
      }
      if (/^(?:(?:where is|where's) (?:the )?(?:caffeine|coffee|energy drink|it)|how much (?:caffeine )?(?:is )?(?:left|remains|is in the body))(?: now)?$/.test(text))
        return fmt(summary.systemic)+' mg systemic including '+fmt(summary.blood)+' mg in blood and '+fmt(summary.brain)+' mg in model brain tissue. '+fmt(summary.gut-summary.pending)+' mg is in transit or the gut. '+fmt(summary.converted)+' mg has been transformed. '+fmt(summary.pending)+' mg is still in the cup.'
      if (/\b(bladder|urine|voided|excreted|left the body)\b/.test(text))
        return 'The bladder holds '+fmt(summary.bladderParent)+' mg caffeine and '+fmt(summary.bladderProduct)+' mg equivalent of products. '+fmt(summary.outside)+' mg equivalent has left the body.'
      if (/\b(brain|barrier|bbb|kidneys?|heart|lungs?|stomach|liver|portal vein|intestine|absorption|metabolism)\b/.test(text)) {
        const view=/kidney/.test(text)?'kidney':/brain|barrier|bbb/.test(text)?'brain':/lung/.test(text)?'lungs':
          /heart/.test(text)?'heart':/stomach/.test(text)?'stomach':/liver|metabolism/.test(text)?'liver':'gut'
        return coffeeDetail({...frame,view,inspecting:true})
      }
    }
    if (/^(?:explain this|what is this|what(?:'s| is) happening(?: here| now)?|what does caffeine do here|why is this happening)$/.test(text)) return coffeeDetail(frame)
    if (/\b(gold|golden|dots?|particles?|tracer)\b/.test(text)) return 'Gold marks caffeine. In circulation, brightness follows relative tracer levels. The dots illustrate transport and cannot be counted as molecules. Violet traces breakdown products through the circulation and urinary system.'
    if (/\b(blood brain barrier|bbb)\b/.test(text)) return explanations.brain
    if (/\b(measured|study|pet|published)\b/.test(text)&&/\b(occupancy|a2a|receptors?)\b/.test(text))
      return 'A PET study measured A₂A occupancy in the striatum of five people with Parkinson’s disease at other doses. It cannot supply a percentage for this model or the cortical sample.'
    if (/\b(occupancy|receptors?|binding|adenosine|a2a)\b/.test(text)) return explanations.receptor
    if (/\b(neuron|cell|synapse)\b/.test(text)) return explanations.cell
    if (/\b(paraxanthine|metabolism|cyp1a2)\b/.test(text)) return explanations.liver
    if (/\b(absorption|absorbed|intestine|portal vein)\b/.test(text)) return explanations.gut
    if (/\b(brain|liver|kidney|heart)\b/.test(text))
      return explanations[text.match(/\b(brain|liver)\b/)?.[1] ?? ''] ?? 'No organ-specific amount is available.'
    if (/^(why|what does|explain)\b/.test(text)) {
      return explanations[tour.views[frame.view].explanation]
    }
    if (/^(?:(?:where is|where's) (?:the )?(?:caffeine|coffee|energy drink|it)|how much (?:caffeine )?(?:is )?(?:left|remains|is in the body))(?: now)?$/.test(text))
      return values.systemic.toFixed(2) + ' mg systemic, ' + values.gut.toFixed(2) + ' mg in the gut and ' + values.removed.toFixed(2) + ' mg removed.'
    if (/^(?:when (?:is|was) (?:the )?(?:model )?peak|peak)$/.test(text))
      return 'The ' + run.halfLife + ' h model reaches peak '+(run.field?'arterial concentration':'plasma proxy')+' at ' + run.peak.toFixed(2) + ' min, independent of the camera hold.'
    if (/^(?:what is (?:the )?)?(plasma proxy|removal rate|gut amount|systemic amount)(?: now)?$/.test(text))
      return 'At ' + minutes.toFixed(2) + ' min the gut holds ' + values.gut.toFixed(2) +
        ' mg, systemic caffeine is ' + values.systemic.toFixed(2) + ' mg, the plasma proxy is ' +
        values.plasma.toFixed(3) + ' mg/L and removal is ' + values.rate.toFixed(2) + ' mg/h.'
    return tourHelp
  }
}
