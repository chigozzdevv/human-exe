import { fitKnee } from './alignment/knee.ts'
import { load } from './vascular/source.ts'
import { reference } from './reference.ts'

const pairs=['rectus_femoris','tendon_of_quadriceps_femoris','patellar_ligament','femur','patella',
  'meniscus','fibular_collateral_ligament','tibial_collateral_ligament','articular_cartilage_of_knee',
  'anterior_cruciate_ligament_of_knee','posterior_cruciate_ligament_of_knee','tibia','fibula']

function standard(name:string) {
  return name.replace('_of_knee_joint_','_of_knee_')
    .replace('collaterial','collateral')
    .replace(/^(left|right)_tibial_collateral_ligament$/,(_,side)=>'tibial_collateral_ligament_'+(side==='left'?'L':'R'))
}

for(const sex of ['female','male'] as const) {
  const {select,save}=reference(process.argv[2],sex)
  const names=new Set(pairs.flatMap(name=>[name+'_L',name+'_R']))
  const muscles=select(name=>names.has(standard(name)))
  for(const item of muscles){
    item.name=standard(item.name)
    if(!names.delete(item.name))throw Error('Duplicate limb reference '+item.name)
  }
  if(names.size)throw Error('Missing reference for '+[...names])
  const parts=await load('anatomy-'+sex,true)
  for(const side of ['l','r'] as const)fitKnee(sex,side,parts,muscles)
  save('muscle',muscles.filter(m=>!/^fibula_|^tibia_/.test(m.name)),
    'Selected bilateral quadriceps, tendons and bony landmarks. Registered the menisci, collaterals, cruciates and cartilage to the fitted skeleton in metres.')
}
