import { BufferAttribute, DataTexture, FloatType, RGBAFormat } from 'three'

export type Exchange={index:number,parent:number,phase:number[]}
export type Inflow={route:number,position:number,share:number}
export const steps=512

export function palette(sections:number[][][],count:number,beds:Exchange[],vertices:number) {
  // Every vertex on a vessel ring shares one sample, even at a change of resolution.
  const address=new BufferAttribute(new Uint16Array(vertices*2),2)
  let next=count
  const pulses=sections.slice(0,count).map(rings=>new Float32Array(rings.length))
  const offsets=pulses.map((row,i)=>{
    const start=next
    for(const ring of sections[i]){
      for(const v of ring)address.setXY(v,next,i)
      next++
    }
    return start
  })
  const exchange=new Map<number,number>()
  for(const {index,parent,phase}of beds){
    if(!exchange.has(parent)){
      exchange.set(parent,next)
      next+=steps+1
    }
    const start=exchange.get(parent)!
    for(let i=0;i<phase.length;i++){
      const slot=start+Math.round(steps*phase[i])
      for(const v of sections[index][i])address.setXY(v,slot,parent)
    }
  }
  if(next>65536)throw Error('Vascular signal table exceeds 16-bit addressing')
  const rows=Math.ceil(next/256)+1
  const length=256*rows*4
  const values=new Float32Array(length*2)
  const signal=new BufferAttribute(values.subarray(0,length),4)
  const tracer=new BufferAttribute(values.subarray(length),4)
  const relative=new Float32Array(tracer.count)
  const texture=new DataTexture(values,256,2*rows,RGBAFormat,FloatType)
  const blends=new Map<Inflow[],number>()
  function mix(inflows:Inflow[]){
    const slot=blends.get(inflows)
    if(slot!=null)return slot
    if(next>=tracer.count)throw Error('No sample available for a vascular junction')
    blends.set(inflows,next)
    return next++
  }
  return {address,exchange,signal,tracer,relative,texture,offsets,pulses,blends,mix}
}

export const samplePalette=`
  attribute vec2 currentAddress;
  uniform highp sampler2D bloodField;
  vec4 readStation(int i){
    return texelFetch(bloodField,ivec2(i&255,i>>8),0);
  }
  vec4 perfusion(float offset){
    int i=int(offset);
    vec4 at=readStation(i);
    if(fract(offset)>0.)at=mix(at,readStation(i+1),fract(offset));
    return at;
  }
  vec4 mixtureAt(float offset){
    return perfusion(offset+float(128*textureSize(bloodField,0).y));
  }
`
