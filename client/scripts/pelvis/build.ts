import { writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { Box3, CatmullRomCurve3, TubeGeometry, Vector3 } from 'three'
import { MeshoptSimplifier } from 'meshoptimizer'
import { reference,type ReferenceMesh } from '../reference.ts'
import { folder,signature,type Part,type Pelvis } from './archive.ts'
import { lining } from './lining.ts'
import { subdivide } from './smooth.ts'
import { pelvicFrame } from '../../src/viewer/pelvis/fit.ts'
import config from '../../../data/parameters/pelvis.json' with {type:'json'}
import female from '../../../studio/assets/bodies/female.json' with {type:'json'}
import male from '../../../studio/assets/bodies/male.json' with {type:'json'}

function key(name:string) {
  if(name.includes('urinary_bladder')||name.startsWith('ureteral_orifice'))return 'bladder'
  if(name==='right_ovary')return 'ovary_r'
  if(name==='left_ovary')return 'ovary_l'
  if(/^(ampulla|isthmus|fibria|abdominal_ostium|uterine_tube_).*?(uterine_tube|fallopian_tube|infundibulum)/.test(name))return 'fallopian_tubes'
  if(/^(posterior_wall_of_uterus|anterior_wall_of_uterus)$/.test(name))return 'uterus'
  if(/^(cervix|cervicovaginal_junction|lower_uterine_segment)$/.test(name))return 'cervix'
  if(name==='vagina')return name
  if(/^(prostatic|other)_urethra/.test(name))return 'urethra'
  if(/^(vas_deferens|seminal_vesicle|ejaculatory_duct)/.test(name))return 'seminal'
  if(/prostate|^prostatic_utricle/.test(name))return 'prostate'
}

function bend(p:Vector3,y:number,z:number){
  const t=Math.max(0,Math.min(config.outlet.length-1,(z+15-.6*(y+4))*.1))
  const i=Math.min(config.outlet.length-2,Math.floor(t))
  const [a,b]=config.outlet[i],[c,d]=config.outlet[i+1]
  p.x*=1-.68*Math.max(0,(t-11)/8)
  p.y+=(a+(c-a)*(t-i))/1000
  p.z+=(b+(d-b)*(t-i))/1000
}

function femaleOutlet(parts:ReferenceMesh[]) {
  const neck=parts.find(p=>p.name.startsWith('urinary_bladder_neck'))!
  const box=new Box3().setFromArray(neck.positions)
  const start=box.getCenter(new Vector3())
  start.y=box.min.y+.00028
  const path=new CatmullRomCurve3([start,start.clone().add(new Vector3(0,-.009,.004)),
    new Vector3(.0001,.8345,-.025),new Vector3(.0001,.820,-.019)])
  const tube=new TubeGeometry(path,52,.00164,12)
  parts.push({name:'other_urethra',positions:Float32Array.from(tube.attributes.position.array),indices:Uint32Array.from(tube.index!.array)})
  tube.dispose()
}

function append(target:Part,part:ReferenceMesh,overview:boolean) {
  const {positions,indices}=part
  const ratio=/wall_of_uterus/.test(part.name)?1:/prostate_duct|ejaculatory|utricle/.test(part.name)?overview?.012:.075:overview?.28:1
  const faces=ratio===1||indices.length<900?indices:MeshoptSimplifier.simplify(indices,positions,3,
    Math.max(360,3*Math.floor(indices.length/3*ratio)),overview?.004:.0005)[0]
  const ids=new Map<number,number>()
  for(const v of faces){
    if(!ids.has(v)){
      ids.set(v,target.position.length/3)
      for(let i=0;i<3;i++)target.position.push(Math.round(positions[3*v+i]*1e7))
    }
    target.index.push(ids.get(v)!)
  }
}

await MeshoptSimplifier.ready
for(const body of ['female','male'] as const){
  const {select}=reference(process.argv[2],body)
  const parts=select(name=>!!key(name))
  if(body==='female')parts.push(lining(parts))
  const transform=pelvicFrame(body)
  const p=new Vector3()
  for(const {name,positions} of parts)for(let i=0;i<positions.length;i+=3){
    p.fromArray(positions,i).applyMatrix4(transform)
    if(body==='female' && ['ovary_l','ovary_r','fallopian_tubes'].includes(key(name)!)){
      const {inner,outer,height,anterior}=config.adnexa
      const t=Math.min(1,Math.max(0,(Math.abs(p.x)*1000-inner)/(outer-inner)))
      const weight=t*t*(3-2*t)/1000
      p.y+=height*weight
      p.z+=anterior*weight
    }
    if(name==='other_urethra')bend(p,positions[i+1]*1000,positions[i+2]*1000)
    p.toArray(positions,i)
  }
  if(body==='female')femaleOutlet(parts)
  for(const level of ['anatomy','overview']){
    const pack:Pelvis={
      source:signature(body),credit:(body==='female'?female:male).credit,
      changes:'Grouped, registered and simplified internal pelvic organs and ducts. Reconstructed female inner bladder dome and urinary outlet. Refitted male outlet.',
      meshes:{},
    }
    for(const part of parts){
      const name=key(part.name)!
      const source=name.startsWith('ovary')?subdivide(part,level==='anatomy'?2:1):part
      append(pack.meshes[name]??={position:[],index:[]},source,level==='overview')
    }
    writeFileSync(folder+'/'+level+'-'+body+'.json.gz',gzipSync(JSON.stringify(pack),{level:9}))
    console.log(body,level,Object.entries(pack.meshes).map(([name,p])=>name+' '+p.index.length/3).join(', '))
  }
}
