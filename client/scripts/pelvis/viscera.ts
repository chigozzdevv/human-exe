import { writeFileSync } from 'node:fs'
import type { Mesh,Triangle } from 'three'
import type { Body } from '#player'
import { load } from '../vascular/source.ts'
import { surface,triangles } from '../alignment/surface.ts'
import { backbone,column } from '../../src/viewer/flow/routes.ts'
import { divide,refine,type Insertion } from '../../src/viewer/flow/iliac.ts'
import { walls } from '../../src/viewer/flow/walls.ts'
import iliac from '../../../data/parameters/iliac.json' with {type:'json'}
import { passage } from '../walls/lumen.ts'
import { network } from './config.ts'
import { connectBeds } from './course.ts'
import { updates,targets,channels } from './targets.ts'
import { region,coordinates,checkBladder } from './space.ts'

const set:Record<string,Insertion[]>={},volumes:Record<string,number[]>={}
let failures=0
function parent(parts:Map<string,Mesh>,key:string,id:keyof typeof iliac.set,film:boolean) {
  return divide(backbone(key,parts),network,iliac.set[id],film)
}
function check(parts:Map<string,Mesh>,id:keyof typeof iliac.set,key:string,body:Body,film:boolean,barriers:Map<string,ReturnType<typeof surface>>) {
  const major=parent(parts,key,id,film)
  const branches=refine(major,channels,set[id],film)
  const net=walls(parts,branches)
  const faces=triangles(net.fluid)
  const whole=surface(faces.slice())
  if(!film)checkBladder(body,parts.get('bladder')!,faces,net.labels,branches)
  const active=faces.filter((_,i)=>net.labels[i]>=network.length)
  const intersections=active.filter(t=>whole.intersects(t))
  if(intersections.length){
    failures++
    console.warn(key,'self',intersections.length,coordinates(intersections[0].a),coordinates(intersections.at(-1)!.a))
  }
  if(!film)for(const [i,goal] of targets(body,film).entries()){
    const {name}=goal
    const first=network.length+i*5
    const local=faces.filter((_,j)=>net.labels[j]>first&&net.labels[j]<first+4)
    for(const [part,barrier]of barriers){
      if(part===name||part==='abdominal_muscles'&&name.startsWith('testis_'))continue
      const clashes=local.filter(t=>barrier.intersects(t))
      if(!clashes.length)continue
      failures++
      console.warn(key,i,part,clashes.length,coordinates(clashes[0].a),coordinates(clashes.at(-1)!.a))
    }
    const organ=surface(triangles(parts.get(name)!))
    const bed=branches[first+2]
    const outside=bed.stations.filter(({p})=>!organ.inside(p.clone().multiplyScalar(1000)))
    if(outside.length){
      failures++
      console.warn(key,name,'outside',outside.length,outside[0].p.toArray())
    }
  }
  if(key.startsWith('anatomy-'))volumes[body]=branches.map(b=>column(b.stations).volumeMl)
  net.dispose()
}
async function build(body:Body,film:boolean){
  const id=film?body:`anatomy-${body}` as const
  if(process.argv.length>2&&!process.argv.slice(2).includes(id))return
  const source=film?null:await region(body,'iliac')
  const parts=source?.high.parts??await load(id)
  const geometry=source?.geometry??new Map<string,Triangle[]>()
  const base=parent(parts,id,id,film)
  if(!source){
    const fixed=walls(parts,base)
    geometry.set('vessels',triangles(fixed.fluid))
    fixed.dispose()
  }else{
    const skin=[source.high,source.low].flatMap(a=>triangles(a.parts.get('skin')!).filter(t=>t.a.y>719&&t.a.y<1170))
    geometry.set('skin',skin)
  }
  console.log(id)
  const gut=source?.vessels.branches.find(b=>b.from==='gut')?.stations[0]
  const motion=gut&&passage(body,gut,0,'outer')
  set[id]=connectBeds(targets(body,film),geometry,base,motion?.clearance)
  const barriers=new Map([...geometry].filter(([k,t])=>t.length&&k!=='vessels').map(([k,t])=>[k,surface(t)]))
  check(parts,id,id,body,film,barriers)
  if(source)check(source.low.parts,id,source.low.id,body,false,barriers)
  source?.dispose()
}
for(const body of ['female','male']as const)for(const film of [false,true])await build(body,film)
if(failures)throw Error('Unresolved vascular contacts')
if(Object.keys(set).length===4){
  const data={
    sources:['https://www.ncbi.nlm.nih.gov/books/NBK470201/','https://pmc.ncbi.nlm.nih.gov/articles/PMC6334244/',
      'https://www.ncbi.nlm.nih.gov/books/NBK537311/','https://psec.uchicago.edu/Simulation/icrpp89.pdf#page=156'],
    basis:'The model assigns 1 mL/min to each gonad and 2 mL/min to each side of the bladder wall at rest. These illustrative allocations use the order of magnitude of ICRP 89 section 7.7.2. Both references use one common flow model.',
    changes:updates,volumes,set,
  }
  writeFileSync('../data/parameters/viscera.json',JSON.stringify(data)+'\n')
}
