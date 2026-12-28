import type { Archive,Shards } from './archive.ts'
import { anchor,map3 } from './volume.ts'

export const neuron=751294744

export async function synapses(input:Archive) {
  const base='c2/synapses/precomputed/'
  const meta=JSON.parse(String(await input.source(base+'info')))
  if(meta.annotation_type!=='LINE'||meta.properties[0].type!=='uint32'||
    meta.properties[0].enum_values.join()!=='1,2'||meta.properties[0].enum_labels.join()!=='inhibitory,excitatory')throw Error('Unexpected synapse data')
  const resolution=map3(i=>meta.dimensions['xyz'[i]][0]*1e9)
  const key='post_synaptic_cell'
  const {sharding}=meta.relationships.find((r:{key:string})=>r.key===key) as {sharding:Shards}
  const bytes=(await input.shards(base+key,sharding,new Set([neuron]))).get(neuron)
  if(!bytes)throw Error('Missing H01 synapse index')
  const n=Number(bytes.readBigUInt64LE(0))
  if(bytes.length!==8+n*36)throw Error('Invalid H01 synapse record')
  return Array.from({length:n},(_,i)=>{
    const p=8+i*28
    const point=(offset:number)=>map3(j=>Math.round(bytes.readFloatLE(p+offset+4*j)*resolution[j]-anchor[j])*.001)
    const pre=point(0),post=point(12)
    const kind=bytes.readUInt32LE(p+24)
    const id=bytes.readBigUInt64LE(8+28*n+8*i).toString()
    return {id,pre,post,kind}
  })
}
