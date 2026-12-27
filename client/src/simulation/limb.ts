import type { models } from './circulation.ts'
import { regionalFlow, passed } from './perfusion.ts'
import type { Vitals } from './vitals.ts'

type Branch=typeof models.female[number]
export type Bed={side?:'l'|'r',region:'thigh'|'forearm',supply:{branch:Branch},drain:{branch:Branch}}

export function splitLimb(bed:Bed,vital:Vitals,load:number|null=null) {
  const leg=bed.region==='thigh'
  const {work,lung}=vital
  const from=bed.supply.branch,to=bed.drain.branch
  const input=regionalFlow(from,vital)
  const output=regionalFlow(to,vital)
  if(!(input>0) || Math.abs(input-output)>1e-7)throw Error('Unbalanced limb perfusion')
  const share=leg?.64:.47
  const volume=passed(from,vital)
  const local=share*input
  const distal=input-local
  const oxygen=lung.oxygen.arterial,carbon=lung.carbon.arterial
  const basal=oxygen-lung.oxygen.venous
  let extraction=Math.max(0,basal)
  if(work) {
    const consumed=leg?work.use:lung.oxygen.metabolism-work.use
    const through=work.output*(leg?work.share:1-work.share)
    extraction=Math.min(.93*oxygen,Math.max(0,consumed/through))
  }
  const available=oxygen>0?extraction/oxygen:0
  const activity=leg&&load!=null?Math.min(1,Math.max(0,load/.5)):0
  const drive=leg&&vital.stride?vital.stride[bed.side??'l'].activation:undefined
  const contraction=drive??activity*(.5-.5*Math.cos(2*Math.PI*(vital.seconds*.68)))
  const length=1-.055*contraction
  const radius=1/Math.sqrt(length)
  const uptake=local*extraction
  return {
    input,output,volume,local,distal,through:volume*share,activity,contraction,length,radius,
    oxygen,carbon,uptake,release:uptake*.8,available,
    returned:{oxygen:oxygen-extraction,carbon:carbon+.8*extraction},
  }
}
export type Use=ReturnType<typeof splitLimb>
