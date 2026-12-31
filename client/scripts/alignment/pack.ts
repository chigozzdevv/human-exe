import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { abdominal,organs } from '../abdomen/archive.ts'
import { pelvic } from '../pelvis/archive.ts'
import { lungSupply } from '../pleura/registry.ts'
import { pleura } from '../pleura/archive.ts'
import { arbor } from '../arbor/archive.ts'
import { vesselArchive } from '../walls/archive.ts'
import { embed } from '../walls/embed.ts'
import { alignVessel } from './corridor.ts'
import atlas from '../../../studio/assets/atlas/manifest.json' with {type:'json'}
import fits from '../../../data/parameters/tract.json' with {type:'json'}
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'

await Promise.all([MeshoptDecoder.ready,MeshoptEncoder.ready])

interface Correction {source:string,shifts:Record<string,number[]>}
interface Spine {source:string,back:number[][],meshes:Record<string,{position:number[],index:number[]}>}

function spinal(id:string,digest:string){
  const file=readFileSync('../studio/assets/alignment/spine/'+id+'.json.gz')
  const data=JSON.parse(gunzipSync(file).toString()) as Spine
  const model=fits[id.endsWith('female')?'female':'male']
  if(data.source!==digest||JSON.stringify(data.back)!==JSON.stringify(model.back))throw Error('Stale spine for '+id)
  return data.meshes
}

function thorax(id:string) {
  const body=id.endsWith('female')?'female':'male'
  const file=readFileSync('../studio/assets/alignment/thorax/'+body+'.json.gz')
  const data=JSON.parse(gunzipSync(file).toString()) as Pick<Spine,'source'|'meshes'>&{neck:number[][]}
  if(data.source!==atlas[`anatomy-${body}`]||JSON.stringify(data.neck)!==JSON.stringify(fits[body].neck))throw Error('Stale thoracic attachment for '+id)
  if(id.startsWith('anatomy-'))return {diaphragm:data.meshes.diaphragm,liver:data.meshes.liver}
  return data.meshes
}

export function referenceAtlas(id:string,wall=true,viscera=false) {
  const raw=readFileSync('../studio/assets/atlas/'+id+'.glb')
  const digest=createHash('sha256').update(raw).digest('hex')
  if(digest!==atlas[id as keyof typeof atlas])throw Error('Unknown reference '+id)
  return Uint8Array.from(aligned(raw,id,digest,{final:false,wall,viscera})).buffer
}

type FitOptions={
  final?:boolean,wall?:boolean,viscera?:boolean,vascular?:boolean,arbor?:boolean,
  renal?:Awaited<ReturnType<typeof import('../renal/corpuscle.ts').corpuscle>>,
}

export function aligned(raw:Buffer,id:string,digest:string,options:FitOptions={}) {
  const {final=true,wall=true,viscera=final,vascular=final}=options
  const saved=readFileSync('../studio/assets/alignment/'+id+'.json.gz')
  const {source,shifts}=JSON.parse(gunzipSync(saved).toString()) as Correction
  if(source!==digest) throw Error('Stale registration for '+id)
  const muscle=wall?abdominal(id):{}
  for(const key of Object.keys(muscle))delete shifts[key]
  const offset=20+raw.readUInt32LE(12)
  const info=JSON.parse(raw.subarray(20,offset).toString())
  const body=raw.subarray(offset+8)
  const vessels=new Set(['aorta','vena_cava_inferior','veins_abdomen','veins_thorax'])
  for(const key of vessels)shifts[key]??=[]
  const blocks:Buffer[]=[]
  const edits=new Map<number,Buffer>()
  for(const node of info.nodes) {
    if(node.mesh==null || !Object.hasOwn(shifts,node.name))continue
    const changes=shifts[node.name]
    const {attributes}=info.meshes[node.mesh].primitives[0]
    const a=info.accessors[attributes.POSITION]
    const view=info.bufferViews[a.bufferView]
    const zip=view.extensions?.EXT_meshopt_compression
    if(node.rotation||node.matrix||a.byteOffset||edits.has(a.bufferView))throw Error('Unsupported atlas transform')
    const part=zip??view
    const encoded=body.subarray(part.byteOffset,part.byteOffset+part.byteLength)
    const values=new Float64Array(a.count*3)
    if(zip) {
      if(zip.mode!=='ATTRIBUTES'||zip.byteStride!==8||a.componentType!==5122||!a.normalized) throw Error('Unexpected compression')
      const decoded=new Int16Array(a.count*4)
      MeshoptDecoder.decodeVertexBuffer(new Uint8Array(decoded.buffer),a.count,8,encoded)
      for(let j=0;j<values.length;j++)values[j]=decoded[j+Math.floor(j/3)]
    } else {
      if(a.componentType!==5126||part.byteLength!==a.count*12)throw Error('Unexpected position attribute')
      values.set(new Float32Array(Uint8Array.from(encoded).buffer))
    }
    for(let j=0;j<changes.length;j+=4) {
      const index=changes[j]
      if(index>=a.count || index<0)throw Error('Invalid registration vertex')
      for(let k=0;k<3;k++)values[index*3+k]+=changes[j+1+k]*1e-6*(zip?32767/node.scale[k]:1)
    }
    if(vessels.has(node.name))alignVessel(id.endsWith('female')?'female':'male',node.name,node.scale,node.translation,values)
    if(zip) {
      let range=32767
      for(const x of values)range=Math.max(Math.abs(x),range)
      const coords=new Int16Array(a.count*4)
      node.scale=node.scale.map((x:number)=>x*range/32767)
      for(let j=0;j<values.length;j++)coords[j+Math.floor(j/3)]=values[j]=Math.round(values[j]*32767/range)
      edits.set(a.bufferView,Buffer.from(MeshoptEncoder.encodeVertexBuffer(new Uint8Array(coords.buffer),a.count,8)))
    } else edits.set(a.bufferView,Buffer.from(Float32Array.from(values).buffer))
    delete attributes.NORMAL
    for(let k=0;k<3;k++){
      let lo=Infinity,hi=-Infinity
      for(let j=k;j<values.length;j+=3){lo=Math.min(lo,values[j]);hi=Math.max(hi,values[j])}
      a.min[k]=lo
      a.max[k]=hi
    }
  }
  if(edits.size!==Object.keys(shifts).length)throw Error('Unapplied registration for '+id)
  const lungs=final?pleura(id):undefined
  const perfusion=vascular&&id.startsWith('anatomy-')?lungSupply(id.endsWith('female')?'female':'male'):undefined
  const region=pelvic(id)
  const tissue=viscera?organs(id.endsWith('female')?'female':'male'):{}
  const arms:Spine['meshes']=id.endsWith('female')
    ?JSON.parse(gunzipSync(readFileSync('../studio/assets/alignment/arms.json.gz')).toString()):{}
  const parts={...spinal(id,digest),...thorax(id),...lungs?.meshes,...lungs?.frame,...region,...muscle,...tissue,...arms}
  const append=(data:Buffer)=>{
    const view=info.bufferViews.length
    edits.set(view,data)
    info.bufferViews.push({buffer:0,byteOffset:0,byteLength:data.length})
    return view
  }
  for(const [key,{position,index}]of Object.entries(parts)){
    let node=info.nodes.find((n:{name:string})=>n.name===key)
    if(!node && (Object.hasOwn(region,key)||key==='costal_cartilage')){
      const neighbor=key==='costal_cartilage'?'larynx':'bladder'
      const parent=info.nodes.findIndex((n:{name:string})=>n.name===neighbor)
      const siblings=info.nodes.find((n:{children?:number[]})=>n.children?.includes(parent))?.children??info.scenes[0].nodes
      const material=info.meshes[info.nodes[parent].mesh].primitives[0].material
      node={name:key,mesh:info.meshes.length}
      siblings.push(info.nodes.length)
      info.nodes.push(node)
      info.meshes.push({primitives:[{material}]})
    }
    if(tissue[key]?.duct)node.extras={...node.extras,duct:tissue[key].duct}
    if(lungs?.bounds[key])node.extras={...node.extras,referenceBounds:lungs.bounds[key],branches:lungs.meshes[key].branches,perfusion:perfusion?.[key]}
    const mesh=info.meshes[node.mesh].primitives[0]
    if(node.rotation||node.matrix||Object.hasOwn(shifts,key))throw Error('Unexpected surface transform')
    delete node.translation
    delete node.scale
    const p=Float32Array.from(position,v=>v*1e-7)
    const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity]
    for(let i=0;i<p.length;i++){
      min[i%3]=Math.min(min[i%3],p[i])
      max[i%3]=Math.max(max[i%3],p[i])
    }
    mesh.attributes={POSITION:info.accessors.length}
    info.accessors.push({bufferView:append(Buffer.from(p.buffer)),type:'VEC3',componentType:5126,count:p.length/3,min,max})
    if(p.length>3*65535||index.some(i=>i<0||3*i>=p.length))throw Error('Surface vertex index out of range')
    mesh.indices=info.accessors.length
    info.accessors.push({bufferView:append(Buffer.from(Uint16Array.from(index).buffer)),type:'SCALAR',componentType:5123,count:index.length})
  }
  if(final){
    embed(info,vesselArchive(id),edits)
    if(options.renal){
      const node=info.nodes.find((n:{name:string})=>n.name==='kidney_l')
      node.extras={...node.extras,glomerulus:options.renal.blood}
      info.asset.copyright=(info.asset.copyright??'')+' '+options.renal.source.copyright
      info.asset.extras={...info.asset.extras,glomerulus:{...options.renal.source.extras,
        changes:'Reconstructed and simplified a continuous lumen around the registered flow tracks.'}}
    }
    if(options.arbor!==false){
      const node=info.nodes.find((n:{name:string})=>n.name==='aorta')
      node.extras.arbor=arbor(id)
    }
  }
  let length=0
  for(const [i,view] of info.bufferViews.entries()) {
    const part=view.extensions?.EXT_meshopt_compression??view
    const start=part.byteOffset??0
    const value=edits.get(i)??body.subarray(start,start+part.byteLength)
    part.byteOffset=length
    part.byteLength=value.byteLength
    const pad=(-value.byteLength)&3
    blocks.push(value,Buffer.alloc(pad))
    length+=value.byteLength+pad
  }
  info.buffers[0].byteLength=length
  const meta=Buffer.from(JSON.stringify(info)),padded=(meta.byteLength+3)&~3
  const head=Uint32Array.of(0x46546c67,2,28+padded+length,padded,0x4e4f534a)
  const bin=Uint32Array.of(length,0x004e4942)
  return Buffer.concat([Buffer.from(head.buffer),meta,Buffer.alloc(padded-meta.byteLength,32),Buffer.from(bin.buffer),...blocks])
}
