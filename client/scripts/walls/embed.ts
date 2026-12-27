import type { Archive } from './archive.ts'

interface View {
  buffer:number
  byteOffset:number
  byteStride?:number
  byteLength:number
  target?:number
  extensions?:Record<string,object>
}
interface Atlas {
  extensionsRequired?:string[]
  extensionsUsed?:string[]
  buffers:{byteLength:number,extensions?:Record<string,object>}[]
  bufferViews:View[]
  nodes:{name:string,mesh?:number,scale?:number[],translation?:number[],extras?:object}[]
  meshes:{primitives:{attributes:Record<string,number>,indices:number}[]}[]
  accessors:{bufferView:number,componentType:number,type:string,count:number,min?:number[],max?:number[]}[]
}

export function embed(info:Atlas,archive:Archive,edits:Map<number,Buffer>) {
  const ext='EXT_meshopt_compression'
  if(!info.extensionsUsed?.includes(ext)){
    info.extensionsUsed=[...info.extensionsUsed??[],ext]
    info.extensionsRequired=[...info.extensionsRequired??[],ext]
    info.buffers.push({byteLength:0,extensions:{[ext]:{fallback:true}}})
  }
  const view=(raw:string,mode:'ATTRIBUTES'|'INDICES',count:number,stride:number)=>{
    const data=Buffer.from(raw,'base64')
    const id=info.bufferViews.length
    const vertex=mode==='ATTRIBUTES'
    info.bufferViews.push({
      buffer:1,byteOffset:0,byteLength:count*stride,target:vertex?34962:34963,
      extensions:{[ext]:{buffer:0,byteOffset:0,byteLength:data.length,mode,count,byteStride:stride}},
    })
    edits.set(id,data)
    return id
  }
  for(const [name,part]of Object.entries(archive.meshes)){
    const node=info.nodes.find(n=>n.name===name)
    if(node?.mesh===undefined)throw Error('Missing vascular structure '+name)
    const mesh=info.meshes[node.mesh].primitives[0]
    delete node.scale
    delete node.translation
    node.extras={...node.extras,regions:part.regions,...name==='aorta'?{anchors:archive.anchors}:{}}
    mesh.attributes={POSITION:info.accessors.length}
    info.accessors.push({
      bufferView:view(part.position,'ATTRIBUTES',part.count,12),type:'VEC3',
      componentType:5126,count:part.count,min:part.min,max:part.max,
    })
    mesh.indices=info.accessors.length
    const wide=part.count>=65536
    info.accessors.push({
      bufferView:view(part.index,'INDICES',part.length,wide?4:2),type:'SCALAR',
      componentType:wide?5125:5123,count:part.length,
    })
  }
  compact(info,edits)
}

function compact(info:Atlas,edits:Map<number,Buffer>) {
  const used=new Map<number,number>(),views=new Map<number,number>()
  const remap=(i:number)=>{
    let key=used.get(i)
    if(key!==undefined)return key
    const a=info.accessors[i]
    const original=a.bufferView
    if(!views.has(original))views.set(original,views.size)
    a.bufferView=views.get(original)!
    key=used.size
    used.set(i,key)
    return key
  }
  for(const m of info.meshes)for(const part of m.primitives) {
    part.indices=remap(part.indices)
    for(const attr of Object.keys(part.attributes))part.attributes[attr]=remap(part.attributes[attr])
  }
  info.accessors=[...used.keys()].map(i=>info.accessors[i])
  const values=new Map(edits)
  edits.clear()
  let offset=0
  info.bufferViews=[...views.keys()].map(i=>{
    const v=info.bufferViews[i]
    if(v.buffer===1) {
      v.byteOffset=offset
      offset+=(v.byteLength+3)&~3
    }
    if(values.has(i))edits.set(views.get(i)!,values.get(i)!)
    return v
  })
  info.buffers[1].byteLength=offset
}
