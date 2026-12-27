export const wallRegions=['esophagus','stomach','small_intestine','colon'] as const
export type Region=typeof wallRegions[number]
export const tractHeader=0x32544947

export type Motion={ids:Uint16Array,origin:Float32Array,delta:Int16Array,steps:number,sections:Int16Array}

export function unpack(buffer:ArrayBuffer,source:'playback'|'reference'='playback') {
  const header=new Uint32Array(buffer,0,2+2*wallRegions.length)
  const count=header[1]
  if(header[0]!==tractHeader || count<15600 || count>=65536)throw Error('Unsupported digestive scaffold')
  const xyz=new Int16Array(buffer,header.byteLength,3*count)
  const stage=new Int16Array(buffer,header.byteLength+xyz.byteLength,count)
  let offset=stage.byteOffset+stage.byteLength
  const groups=Array.from(header.slice(2),size=>{
    const group=new Uint16Array(buffer,offset,size)
    offset+=group.byteLength
    if(!size || size%3 || group.some(i=>i>=count)) throw Error('Invalid digestive surface')
    return group
  })
  function motion():Motion {
    const [size,steps]=new Uint16Array(buffer,offset,2)
    if(size!==1584 || steps!==17)throw Error('Invalid tissue motion')
    const ids=new Uint16Array(buffer,offset+4,size)
    if(ids.some(i=>i>=count)||new Set(ids).size!==size)throw Error('Invalid motion indices')
    const origin=new Float32Array(buffer,ids.byteOffset+ids.byteLength,3*size)
    if(origin.some(p=>!Number.isFinite(p)))throw Error('Invalid motion position')
    const delta=new Int16Array(buffer,origin.byteOffset+origin.byteLength,3*size*(steps-1))
    offset=delta.byteOffset+delta.byteLength
    const sections=new Int16Array(buffer,offset,steps*374*4)
    offset+=sections.byteLength
    for(let j=3;j<sections.length;j+=4)if(sections[j]<=0||sections[j]>4000)
      throw Error('Invalid intestinal radius')
    return {ids,origin,delta,steps,sections}
  }
  const poses=source==='playback'?{female:motion(),male:motion()}:undefined
  if(offset!==buffer.byteLength)
    throw Error('Unsupported digestive scaffold')
  return {xyz,stage,groups,count,poses}
}
