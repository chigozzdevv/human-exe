import { existsSync,mkdirSync,readFileSync,writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'

export const release='https://h01-release.storage.googleapis.com/data/20210601/'
export type Grid=[number,number,number]

export type Shards={
  hash:string
  minishard_bits:number
  shard_bits:number
  preshift_bits:number
  minishard_index_encoding:string
  data_encoding?:string
}

type Range={start:number,end:number}
type Block=Range&{key:number}
const integer=(bytes:Buffer,slot:number)=>Number(bytes.readBigUInt64LE(slot*8))

export function spatialCode(xyz:Grid,grid:Grid) {
  let code=0,bit=1
  for(let i=1;i<Math.max(...grid);i*=2)for(let k=0;k<3;k++) {
    if(i>=grid[k])continue
    if(i&xyz[k])code+=bit
    bit*=2
  }
  return code
}

function contents(source:Buffer,base:number){
  let key=0,offset=base
  const count=source.length/24
  if(!Number.isInteger(count))throw Error('Corrupt H01 index')
  return Array.from({length:count},(_,i)=>{
    key+=integer(source,i)
    const start=offset+integer(source,i+count)
    offset=start+integer(source,i+2*count)
    return {key,start,end:offset}
  })
}

export function* blocks(shard:Buffer,bits:number,selected:Map<number,Grid>,compressed=true) {
  const base=16*2**bits
  for(let i=0;i<2**bits;i++){
    const a=base+integer(shard,2*i),b=base+integer(shard,2*i+1)
    if(a===b)continue
    for(const {key,start,end} of contents(gunzipSync(shard.subarray(a,b)),base)){
      const q=selected.get(key)
      if(!q)continue
      const bytes=shard.subarray(start,end)
      yield {q,raw:compressed?gunzipSync(bytes):bytes}
    }
  }
}

async function concurrent<T>(jobs:T[],run:(job:T)=>Promise<void>){
  let index=0
  await Promise.all(Array.from({length:5},async()=>{
    while(index<jobs.length)await run(jobs[index++])
  }))
}

// The H01 relationship index uses the low bits of MurmurHash3 x86_128 on an eight-byte cell number.
function cellKey(id:number) {
  if(id>0xffffffff)throw RangeError('Cell key too large')
  const finish=(v:number)=>{
    const a=Math.imul(v^(v>>>16),0x85ebca6b)
    const b=Math.imul(a^(a>>>13),0xc2b2ae35)
    return b^(b>>>16)
  }
  const a=Math.imul(id,0x239b961b)
  const b=(Math.imul((a<<15)|(a>>>17),0xab0e9789)^8)+24
  return (finish(b)+3*finish(8+b))>>>0
}

export function archive(cache:string) {
  mkdirSync(cache,{recursive:true})
  async function source(path:string,start=0,end=0) {
    const limit=end-start
    const file=join(cache,path.replaceAll('/','-')+'_'+start+'_'+end)
    if(existsSync(file))return readFileSync(file)
    for(let i=0;;i++){
      try {
        const request=await fetch(release+path,{headers:limit?{Range:`bytes=${start}-${end-1}`}:{},signal:AbortSignal.timeout(30000)})
        if(request.status!==(limit?206:200))throw Error(path+' response '+request.status)
        const data=Buffer.from(await request.arrayBuffer())
        if(limit&&data.length!==limit)throw Error('Incomplete '+path)
        writeFileSync(file,data)
        return data
      }catch(e){if(i===3)throw e}
    }
  }
  async function shards(path:string,s:Shards,ids:Set<number>) {
    if(!['identity','murmurhash3_x86_128'].includes(s.hash)||!['gzip','raw'].includes(s.data_encoding??'raw')||s.minishard_index_encoding!=='gzip')throw Error('Unexpected H01 encoding')
    const buckets=new Map<string,Set<number>>()
    const groups=2**s.minishard_bits,base=16*groups
    for(const id of ids) {
      const v=Math.floor(id/(2**s.preshift_bits))
      const u=s.hash==='identity'?v:cellKey(v)
      const shard=(Math.floor(u/groups)%2**s.shard_bits).toString(16).padStart(Math.ceil(s.shard_bits/4),'0')
      const keys=buckets.get(shard)??new Set<number>()
      keys.add(u%groups)
      buckets.set(shard,keys)
    }
    const jobs:{file:string,blocks:Block[]}[]=[]
    await concurrent([...buckets],async([shard,groups])=>{
      const file=path+'/'+shard+'.shard'
      const header=await source(file,0,base)
      for(const index of groups) {
        const start=base+integer(header,2*index),end=base+integer(header,2*index+1)
        if(end===start)continue
        const blocks=contents(gunzipSync(await source(file,start,end)),base)
        let batch:Block[]=[]
        for(const block of blocks)if(ids.has(block.key)) {
          if(batch.length&&(block.start-batch.at(-1)!.end>8000||block.end-batch[0].start>3e6))batch=[]
          if(!batch.length)jobs.push({file,blocks:batch})
          batch.push(block)
        }
      }
    })
    const data=new Map<number,Buffer>()
    await concurrent(jobs,async({file,blocks})=>{
      const offset=blocks[0].start
      const bytes=await source(file,offset,blocks.at(-1)!.end)
      for(const {key,start,end} of blocks){
        const raw=bytes.subarray(start-offset,end-offset)
        data.set(key,s.data_encoding==='gzip'?gunzipSync(raw):raw)
      }
    })
    return data
  }
  return {source,shards}
}

export type Archive=ReturnType<typeof archive>
