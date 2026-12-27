import {writeFileSync} from 'node:fs'
import iliac from '../../../data/parameters/iliac.json' with {type:'json'}
import viscera from '../../../data/parameters/viscera.json' with {type:'json'}
import {backbone,column} from '../../src/viewer/flow/routes.ts'
import {divide,refine} from '../../src/viewer/flow/iliac.ts'
import {network} from '../pelvis/config.ts'
import {channels} from '../pelvis/targets.ts'
import {load} from './source.ts'

for(const body of ['female','male'] as const){
  const key=`anatomy-${body}` as const
  const parts=await load(key,true)
  const supply=divide(backbone(key,parts),network,iliac.set[key],false)
  const branches=refine(supply,channels,viscera.set[key],false)
  for(const [record,lines] of [[iliac,supply],[viscera,branches]] as const){
    const values=record.volumes[body]
    if(values.length!==lines.length)throw Error('Rebuild the pelvic branches before updating vascular volumes')
    for(const [i,line] of lines.entries()){
      const {volumeMl}=column(line.stations)
      if(!Number.isFinite(volumeMl)||volumeMl<=0)throw Error('Invalid volume for '+line.from+' to '+line.to)
      if(Math.abs(volumeMl-values[i])>1e-8)values[i]=volumeMl
    }
    console.log(body,lines.length,'channels',values.reduce((sum,v)=>sum+v,0).toFixed(3),'mL')
  }
}
for(const [id,record] of Object.entries({iliac,viscera}))
  writeFileSync('../data/parameters/'+id+'.json',JSON.stringify(record)+'\n')
