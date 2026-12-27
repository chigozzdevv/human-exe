import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Matrix4, Quaternion, Vector3 } from 'three'
import { saveMesh,meshParts } from './glb.ts'
import female from '../../studio/assets/bodies/female.json' with {type:'json'}
import male from '../../studio/assets/bodies/male.json' with {type:'json'}

type Sex='female'|'male'
export type ReferenceMesh={name:string,positions:Float32Array,indices:Uint32Array}
export function reference(path:string,sex:Sex){
  const expected=sex==='male'?male:female
  const bytes=readFileSync(join(path,sex+'.glb'))
  const sha=createHash('sha256').update(bytes).digest('hex')
  if(sha!==expected.source_sha256) throw Error('Expected Human Reference Atlas v1.10 '+sex)
  const end=20+bytes.readUint32LE(12)
  const file=JSON.parse(bytes.subarray(20,end).toString())
  function accessor(index:number) {
    const a=file.accessors[index],v=file.bufferViews[a.bufferView]
    const offset=bytes.byteOffset+end+8+(a.byteOffset??0)+(v.byteOffset??0)
    if(a.componentType===5126) return new Float32Array(bytes.buffer,offset,3*a.count)
    return a.componentType===5123?new Uint16Array(bytes.buffer,offset,a.count):new Uint32Array(bytes.buffer,offset,a.count)
  }
  function select(include:(name:string)=>boolean) {
    const parts:ReferenceMesh[]=[]
    function visit(index:number,parent:Matrix4){
      const n=file.nodes[index]
      const local=n.matrix ? new Matrix4().fromArray(n.matrix) : new Matrix4().compose(
        new Vector3(...(n.translation??[])),new Quaternion(...(n.rotation??[])),new Vector3(...(n.scale??[1,1,1])))
      const matrix=parent.clone().multiply(local)
      const name=n.name?.replace(/^VH_[MF]_/,'')
      if(n.mesh!=null && name && include(name)){
        const mesh=file.meshes[n.mesh]
        if(mesh.primitives.length!==1) throw Error('Unexpected reference mesh '+name)
        const primitive=mesh.primitives[0]
        const positions=Float32Array.from(accessor(primitive.attributes.POSITION))
        const p=new Vector3()
        for(let i=0;i<positions.length;i+=3) p.fromArray(positions,i).applyMatrix4(matrix).toArray(positions,i)
        parts.push({name,positions,indices:Uint32Array.from(accessor(primitive.indices))})
      }
      for(const child of n.children??[]) visit(child,matrix)
    }
    for(const root of file.scenes[0].nodes) visit(root,new Matrix4())
    return parts
  }
  function save(name:string,parts:ReferenceMesh[],changes:string,extras?:object) {
    const asset={version:'2.0',generator:'Human.exe',copyright:expected.credit,extras:{sha,changes}}
    const model=meshParts(asset,parts,extras)
    saveMesh(name+'-'+sex,model.info,model.raw)
  }
  return {select,save}
}
