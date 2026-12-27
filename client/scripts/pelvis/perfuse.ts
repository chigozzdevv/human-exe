import { writeFileSync } from 'node:fs'
import { region } from './space.ts'
import { grow } from './ramify.ts'

const model:Record<string,Record<string,ReturnType<typeof grow>>>={}
for(const body of ['female','male']as const) {
  const {vessels,high,low,dispose}=await region(body)
  const data=model[body]={} as Record<string,ReturnType<typeof grow>>
  for(const bed of vessels.branches){
    if(!/(?:Gonad|Pelvic|Vesical)$/.test(bed.from))continue
    const tree=grow(body,bed,high,low)
    console.log(body,bed.from,tree.nodes.length,tree.edges.length)
    data[bed.from]=tree
  }
  dispose()
}
writeFileSync('../data/parameters/plexus.json',JSON.stringify(model)+'\n')
