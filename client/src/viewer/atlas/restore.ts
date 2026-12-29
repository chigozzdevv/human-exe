export type AtlasFile={sha256:string,bytes:number,transfer:number,columns?:number[][],shared?:number[][]}

export async function inflate(source: Blob) {
  return new Response(source.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}

export type Payload = { source: Blob, file: AtlasFile, shared?: Uint8Array[] }

export async function decode({ source, file, shared }: Payload) {
  return restore(await inflate(source), file, shared)
}

export function retain(source:ArrayBuffer,shared:number[][]){
  return shared.map(([,size,offset])=>{
    if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(size)||size<1||offset+size>source.byteLength)
      throw Error('Invalid overview range')
    return new Uint8Array(source.slice(offset,offset+size))
  })
}

export function restore(buffer:ArrayBuffer,{bytes,columns,shared}:Omit<AtlasFile,'sha256'|'transfer'>,overview?:Uint8Array[]) {
  if(buffer.byteLength!==bytes)throw Error('Incomplete atlas')
  if(shared?.length){
    if(overview?.length!==shared.length)throw Error('Missing overview geometry')
    const data=new Uint8Array(buffer)
    let end=0
    for(const [i,[offset,size]] of shared.entries()){
      if(!Number.isSafeInteger(offset)||offset<end||size!==overview[i].length||offset+size>bytes)
        throw Error('Invalid shared geometry')
      data.set(overview[i],offset)
      end=offset+size
    }
  }
  if(!columns?.length)return buffer
  let limit=0,longest=0,next=0
  for(const [offset,count,lanes,size] of columns){
    const length=count*lanes*size
    if((size!==2&&size!==4)||!Number.isInteger(offset)||offset%size||offset<limit||
      !Number.isSafeInteger(count)||count<=0||!Number.isInteger(lanes)||lanes<1||lanes>4||offset+length>bytes)
      throw Error('Invalid atlas column')
    if(shared){
      while(next<shared.length&&shared[next][0]+shared[next][1]<=offset)next++
      if(next<shared.length&&shared[next][0]<offset+length)throw Error('Overlapping atlas column')
    }
    longest=Math.max(longest,length)
    limit=offset+length
  }
  const source=new Uint8Array(longest)
  for(const [offset,count,lanes,size] of columns){
    const words=lanes*count
    source.set(new Uint8Array(buffer,offset,words*size))
    const out=size===2?new Uint16Array(buffer,offset,words):new Uint32Array(buffer,offset,words)
    for(let axis=0;axis<lanes;axis++){
      let value=0,k=axis*count*size
      for(let i=axis;i<words;i+=lanes,k++){
        let delta=source[k]|source[k+count]<<8
        if(size===4)delta|=source[k+2*count]<<16|source[k+3*count]<<24
        value=value+((delta>>>1)^-(delta&1))|0
        out[i]=value
      }
    }
  }
  return buffer
}
