import { MeshoptEncoder } from 'meshoptimizer'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { Mesh } from 'three'
import layout from '../../../data/parameters/pial.json' with {type:'json'}
import { treePair } from '../../src/viewer/flow/tree.ts'
import { wall } from './wall.ts'
import { capillaryWall,clearances } from '../cortex/wall.ts'
import { plexus } from '../../src/viewer/flow/plexus.ts'
import bed from '../../../data/parameters/capillaries.json' with {type:'json'}
import atlas from '../../../studio/assets/atlas/manifest.json' with {type:'json'}

export async function packCortex(raw:Buffer){
  await MeshoptEncoder.ready
  const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(raw).buffer,'')
  const cortex=scene.getObjectByName('cortex')
  if(!(cortex instanceof Mesh))throw Error('Missing cortical atlas')
  scene.updateMatrixWorld(true)
  const offset=20+raw.readUInt32LE(12)
  const info=JSON.parse(raw.subarray(20,offset).toString())
  const body=raw.subarray(offset+8)
  if(info.buffers.length!==1||info.buffers[0].byteLength!==body.length)throw Error('Unexpected cortical buffer')
  const blocks:Buffer[]=[body]
  const ext='EXT_meshopt_compression'
  info.extensionsUsed=info.extensionsRequired=[ext,'KHR_mesh_quantization']
  const fallback={byteLength:0,extensions:{[ext]:{fallback:true}}}
  info.buffers.push(fallback)
  function accessor(data:Uint8Array,mode:'ATTRIBUTES'|'TRIANGLES',count:number,byteStride:number,attrs:object) {
    const encoded=mode==='TRIANGLES'?MeshoptEncoder.encodeIndexBuffer(data,count,byteStride):
      MeshoptEncoder.encodeVertexBuffer(data,count,byteStride)
    const vertices=mode==='ATTRIBUTES'
    const packed={buffer:0,byteOffset:info.buffers[0].byteLength,byteLength:encoded.length,mode,count,byteStride}
    const view={
      buffer:1,byteOffset:fallback.byteLength,byteLength:count*byteStride,target:vertices?34962:34963,
      ...vertices?{byteStride}:{},extensions:{[ext]:packed},
    }
    const pad=Buffer.alloc((-encoded.length)&3)
    blocks.push(Buffer.from(encoded),pad)
    info.buffers[0].byteLength+=encoded.length+pad.length
    fallback.byteLength+=view.byteLength
    const bufferView=info.bufferViews.push(view)-1
    return info.accessors.push({bufferView,count,...attrs})-1
  }
  if(atlas.cortical!==bed.source.cortical)throw Error('Stale cortical sample')
  const {paths,capillary,points}=plexus(bed)
  for(const side of [1,-1,0]){
    const tree=side>0?layout.left:layout.right
    const {geometry,inlet}=side?wall(treePair(cortex,tree,side)):capillaryWall(paths,new Set(capillary))
    const {position,normal,territory}=geometry.attributes
    const index=Uint32Array.from(geometry.index!.array)
    const n=position.count
    const directions=new Int8Array(n*4),details=new Uint8Array(n*4)
    for(let i=0;i<n;i++){
      for(let j=0;j<3;j++)directions[4*i+j]=Math.round(normal.array[3*i+j]*127)
      details[i*4]=Math.round(territory.getX(i)*255)
      details[i*4+1]=Math.round(territory.getY(i)*255)
    }
    geometry.computeBoundingBox()
    const {min,max}=geometry.boundingBox!
    const attributes={
      POSITION:accessor(new Uint8Array(position.array.buffer),'ATTRIBUTES',n,12,{
        componentType:5126,type:'VEC3',min:min.toArray(),max:max.toArray(),
      }),
      NORMAL:accessor(new Uint8Array(directions.buffer),'ATTRIBUTES',n,4,{componentType:5120,type:'VEC3',normalized:true}),
      _TERRITORY:accessor(details,'ATTRIBUTES',n,4,{componentType:5121,type:'VEC2',normalized:true}),
    }
    const indices=accessor(new Uint8Array(index.buffer),'TRIANGLES',index.length,4,{componentType:5125,type:'SCALAR'})
    const mesh=info.meshes.push({primitives:[{attributes,indices}]})-1
    const name=side===0?'cortical_bed':side>0?'pial_l':'pial_r'
    const source=side?tree:{...bed,clearance:clearances(geometry,paths,points)}
    const node=info.nodes.push({mesh,name,scale:[1e-6,1e-6,1e-6],extras:{pial:{side,inlet,tree:source}}})-1
    info.scenes[0].nodes.push(node)
    geometry.dispose()
  }
  const meta=Buffer.from(JSON.stringify(info))
  const length=info.buffers[0].byteLength,padded=(meta.length+3)&~3
  const head=Uint32Array.of(0x46546c67,2,28+padded+length,padded,0x4e4f534a)
  const bin=Uint32Array.of(length,0x004e4942)
  return Buffer.concat([Buffer.from(head.buffer),meta,Buffer.alloc(padded-meta.length,32),Buffer.from(bin.buffer),...blocks])
}
