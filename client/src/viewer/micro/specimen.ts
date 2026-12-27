import { Box3,BufferAttribute,type BufferGeometry,Mesh,Vector3 } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { scan } from '../flow/scan.ts'
import { tissuePath } from '../flow/cortex.ts'
import { unpack } from '../geometry.ts'

type Contact={id:string,kind:number,pre:number[],post:number[]}
export type Specimen=Awaited<ReturnType<typeof specimen>>

export async function specimen(tissue:ArrayBuffer,encoded:(id:string)=>string|undefined,field?:ArrayBuffer){
  async function cell(id:string) {
    const [{geometry,scale}]=await unpack(id,encoded(id))
    const positions=Float32Array.from(geometry.attributes.position.array,n=>n*scale*100)
    geometry.setAttribute('position',new BufferAttribute(positions,3))
    geometry.computeBoundingSphere()
    return geometry
  }
  const [full,fine,{scene}]=await Promise.all([cell('neuron'),cell('detail'),new GLTFLoader().parseAsync(tissue,'')])
  const layers=new Map<string,BufferGeometry>()
  const {neuron,site,contacts,routes}=scene.userData as {neuron:number,site:Contact,contacts:Contact[],routes:number[][][]}
  if(neuron!==751294744||!contacts?.length||!site||!routes?.length)throw Error('Incomplete cortical reference')
  for(const item of scene.children)if(item instanceof Mesh) {
    if(layers.has(item.name))throw Error('Duplicate cortical surface')
    layers.set(item.name,item.geometry)
    item.geometry.computeVertexNormals()
    item.material.dispose()
  }
  for(const layer of ['somata','foot','astrocytes','dendrites','axons','myelin','afferent','bouton','postsynaptic'])
    if(!layers.has(layer))throw Error('Missing cortical surface '+layer)
  const pre=new Vector3().fromArray(site.pre),post=new Vector3().fromArray(site.post)
  const contact=post.clone().lerp(pre,.5)
  const box=new Box3().setFromCenterAndSize(contact,new Vector3(1.3,1.42,1.35))
  const volume=field&&scan(field)
  const dispose=()=>{
    volume?.dispose()
    for(const g of layers.values())g.dispose()
    full.dispose()
    fine.dispose()
  }
  return {full,fine,volume,layers,pre,post,contact,contacts,box,dispose,routes:routes.map(tissuePath)}
}
