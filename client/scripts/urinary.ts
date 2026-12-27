import { lining } from './pelvis/lining.ts'
import { reference } from './reference.ts'

for(const body of ['female','male'] as const){
  const {select,save}=reference(process.argv[2],body)
  const parts=select(name=>/^(kidney_capsule|renal_(column|pyramid|pelvis|papilla)|outer_cortex_of_kidney|minor_calyx|major_calyx|ureter|left_ureter|right_ureter|fundus_of_urinary_bladder|urinary_bladder_neck|trigone_of_urinary)/.test(name))
  if(body==='female')parts.push(lining(parts))
  for(const part of parts) part.name=part.name.replace(/^left_ureter$/,'ureter_L').replace(/^right_ureter$/,'ureter_R')
  console.log(body,parts.length,parts.reduce((t,p)=>t+p.indices.length/3,0))
  save('renal',parts,'Selected urinary components in world coordinates with colours removed and ureter names normalized.'+
    (body==='female'?' Reconstructed the inner bladder dome from its boundary and outer surface.':''))
}
