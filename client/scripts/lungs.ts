import { traceAirways } from './airways.ts'
import { reference } from './reference.ts'

for(const body of ['female','male'] as const) {
  const {select,save}=reference(process.argv[2],body)
  const parts=select(n=>/bronchopulmonary|bronch(us|i)$|^trachea$|^tracheal_cartilage$|^carina$|^right_posterior_basal$|^cartilage_of_.*_bronchus_[LR]$/.test(n))
  const {paths,extensions}=traceAirways(parts)
  console.log(body,parts.length,parts.reduce((v,p)=>v+p.indices.length/3,0),paths.length,extensions.length)
  save('chest',parts,'Selected lung segments, trachea, carina, bronchi and cartilage with reconstructed air paths in source metres.',{paths,extensions})
}
