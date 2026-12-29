export type AtlasFile={sha256:string,bytes:number,columns?:number[][]}

export function restore(buffer:ArrayBuffer,{bytes,columns}:Pick<AtlasFile,'columns'|'bytes'>) {
  if(buffer.byteLength!==bytes)throw Error('Incomplete atlas')
  if(!columns?.length)return buffer
  let limit=0,longest=0
  for(const [offset,count,lanes,size] of columns){
    const length=count*lanes*size
    if((size!==2&&size!==4)||!Number.isInteger(offset)||offset%size||offset<limit||
      !Number.isSafeInteger(count)||count<=0||!Number.isInteger(lanes)||lanes<1||lanes>4||offset+length>bytes)
      throw Error('Invalid atlas column')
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
