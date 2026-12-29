import { surfaceNormals } from '../normals.ts'
import { yieldTask } from '../atlas/prime.ts'
import { Box3,BufferAttribute,type BufferGeometry,Mesh,Vector3 } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { micrographs } from './micrograph.ts'
import { scan } from '../flow/scan.ts'
import { tissuePath } from '../flow/cortex.ts'
import { loadGeometry } from '../geometry.ts'

type Contact={id:string,kind:number,pre:number[],post:number[]}
export type Specimen=Awaited<ReturnType<typeof specimen>>

export async function specimen(tissue:ArrayBuffer|Promise<ArrayBuffer>,field?:ArrayBuffer|Promise<ArrayBuffer>,signal?:AbortSignal){
  async function cell(id:string) {
    const [{geometry,scale}]=await loadGeometry(id,signal)
    const input=geometry.attributes.position.array
    const positions=new Float32Array(input.length)
    for(let i=0;i<input.length;i++)positions[i]=input[i]*scale*100
    geometry.setAttribute('position',new BufferAttribute(positions,3))
    geometry.computeBoundingSphere()
    return geometry
  }
  const [full,fine,{scene,parser},slice]=await Promise.all([
    cell('neuron'),cell('detail'),Promise.resolve(tissue).then(data=>new GLTFLoader().parseAsync(data,'')),field,
  ])
  const images=await micrographs(parser,scene.userData.anchor,scene.userData.sections)
  const layers=new Map<string,BufferGeometry>()
  const {neuron,site,excitatory,contacts,routes}=scene.userData as {neuron:number,site:Contact,excitatory:Contact,contacts:Contact[],routes:number[][][]}
  if(neuron!==751294744||!contacts?.length||site?.kind!==1||excitatory?.kind!==2||!routes?.length)throw Error('Incomplete cortical reference')
  let deadline=performance.now()+6
  for(const item of scene.children)if(item instanceof Mesh) {
    if(performance.now()>=deadline){
      await yieldTask()
      signal?.throwIfAborted()
      deadline=performance.now()+6
    }
    if(layers.has(item.name))throw Error('Duplicate cortical surface')
    layers.set(item.name,item.geometry)
    surfaceNormals(item.geometry)
    item.material.dispose()
  }
  for(const layer of ['somata','foot','astrocytes','dendrites','axons','myelin','afferent','bouton','postsynaptic','excitatoryAxon','excitatoryBouton','excitatoryTarget'])
    if(!layers.has(layer))throw Error('Missing cortical surface '+layer)
  function pair({id,pre:a,post:b}:Contact){
    const pre=new Vector3().fromArray(a),post=new Vector3().fromArray(b)
    return {id,pre,post,contact:post.clone().lerp(pre,.5)}
  }
  const junctions={inhibitory:pair(site),excitatory:pair(excitatory)}
  const {pre,post,contact}=junctions.inhibitory
  const box=new Box3().setFromCenterAndSize(contact,new Vector3(1.3,1.42,1.35))
  if(slice)await yieldTask()
  signal?.throwIfAborted()
  const volume=slice&&scan(slice)
  const dispose=()=>{
    volume?.dispose()
    for(const {texture} of Object.values(images))texture.dispose()
    for(const g of layers.values())g.dispose()
    full.dispose()
    fine.dispose()
  }
  return {full,fine,volume,layers,images,junctions,pre,post,contact,contacts,box,dispose,routes:routes.map(tissuePath)}
}
