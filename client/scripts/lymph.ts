import { reference } from './reference.ts'

for(const sex of ['female','male'] as const){
  const source=reference(process.argv[2],sex)
  const parts=source.select(n=>n.startsWith('Yao_')).map(p=>({...p,name:p.name.slice(4)}))
  if(parts.length!==7)throw Error('Expected the reference lymph node layers')
  source.save('lymph',parts,'Yao lymph node, seven layers. Applied atlas transforms and retained indexed surfaces.')
}
