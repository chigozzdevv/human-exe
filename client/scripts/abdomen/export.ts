import { readFileSync,writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { join } from 'node:path'
import { Box3,Mesh,Vector3,type Triangle } from 'three'
import { fascicles } from '../../src/viewer/neural/paths.ts'
import { kinds } from '../../src/simulation/nerves.ts'
import { outerShell,triangles } from '../alignment/surface.ts'
import { prepare } from '../../src/viewer/atlas/assets.ts'
import type { Body } from '#player'
import { fitTract,type Tract } from '../../src/viewer/gut/fit.ts'
import { unpack } from '../../src/viewer/gut/format.ts'
import { referenceTract } from '../tract.ts'

const buffer=(id:string)=>Uint8Array.from(gunzipSync(readFileSync('assets/'+id+'.bin.gz'))).buffer
const tissue=['diaphragm','ribs_l','ribs_r','sternum','pelvis','sacrum','spine_lumbar','spine_thoracic','liver','spleen','kidney_l','kidney_r','pancreas','gallbladder','bladder','aorta','vena_cava_inferior','adrenal_l','adrenal_r','lung_l','lung_r','heart','skin',
  'ureter_l','ureter_r','urethra','deferent_l','deferent_r','testis_l','testis_r','epididymis_l','epididymis_r','seminal','prostate',
  'vagina','fallopian_tubes','ovary_l','ovary_r','uterus','cervix','pelvic_floor']
const header=(...n:number[])=>Buffer.from(Uint32Array.from(n).buffer)
export async function generate(destination:string,verify?:(body:Body,tract:Tract)=>void,candidate?:ArrayBuffer){
  const scaffold=verify?unpack(candidate??buffer('tract')):referenceTract()
  for(const body of ['female','male'] as const) {
    const source=buffer
    const high=await prepare(source('anatomy-'+body),'anatomy-'+body)
    const low=await prepare(source('overview-'+body),'overview-'+body)
    const station=high.vessels!.branches.find(b=>b.from==='gut')!.stations[0]
    const tract=fitTract(body,scaffold,station)
    const data=[header(1,body==='female'?1:0,tract.positions.count)]
    const coords=new Float32Array(4*tract.positions.count)
    for(let i=0;i<tract.positions.count;i++){
      new Vector3().fromBufferAttribute(tract.positions,i).multiplyScalar(1000).toArray(coords,i*4)
      coords[4*i+3]=tract.axis.getW(i)
    }
    data.push(Buffer.from(coords.buffer))
    for(const f of tract.groups)data.push(header(f.length),Buffer.from(Uint32Array.from(f).buffer))
    const area=new Box3(new Vector3(-154,737,-72),new Vector3(154,body==='female'?1190:1274,158))
    function append(key:string,faces:Triangle[]) {
      const box=new Box3()
      const xyz:number[]=[]
      for(const {a,b,c} of faces) {
        if(!box.makeEmpty().expandByPoint(a).expandByPoint(b).expandByPoint(c).intersectsBox(area))continue
        for(const v of key==='skin'?[a,c,b]:[a,b,c])xyz.push(v.x,v.y,v.z)
      }
      if(xyz.length)data.push(header(key.length,xyz.length/9),Buffer.from(key),Buffer.from(Float32Array.from(xyz).buffer))
    }
    for(const a of [high,low]){
      for(const key of tissue){
        const part=a.parts.get(key)
        if(!part)continue
        const faces=triangles(part)
        append(key,key==='skin'?outerShell(faces):faces)
      }
      append('blood',triangles(a.vessels!.fluid))
      if(verify&&!candidate){
        const region=[...a.parts.values()].filter(m=>m.geometry.userData.regions)
        const box=new Box3()
        for(const mesh of [...region,...a.vessels!.arbor!.grafts]){
          mesh.geometry.computeBoundingBox()
          box.copy(mesh.geometry.boundingBox!).applyMatrix4(mesh.matrixWorld)
          box.min.multiplyScalar(1000)
          box.max.multiplyScalar(1000)
          if(area.intersectsBox(box))append('regional',triangles(mesh))
        }
      }
    }
    for(const key of ['abdominal_muscles','iliopsoas_l','iliopsoas_r']) {
      const full=high.parts.get(key)!,base=low.parts.get(key)!
      const same=(a:ArrayLike<number>,b:ArrayLike<number>)=>a.length===b.length&&Array.prototype.every.call(a,(x:number,i:number)=>x===b[i])
      if(!same(full.geometry.attributes.position.array,base.geometry.attributes.position.array)||!same(full.geometry.index!.array,base.geometry.index!.array))
        throw Error('Different muscle contours across detail levels for '+key)
      append(key,triangles(full))
    }
    const nerve=new Mesh(fascicles(body))
    const fibre=nerve.geometry.attributes.bundle
    const index=nerve.geometry.index!
    const strands=triangles(nerve)
    for(const [k,kind] of kinds.entries()){
      if(kind==='gastric')continue
      append('nerve_'+kind,strands.filter((_,i)=>fibre.getX(index.getX(3*i))===k))
    }
    nerve.geometry.dispose()
    for(const material of [ nerve.material ].flat())material.dispose()
    writeFileSync(join(destination,body+'.mesh'),Buffer.concat(data))
    verify?.(body,tract)
    for(const m of tract.surfaces)m.geometry.dispose()
    high.dispose()
    low.dispose()
  }
}
