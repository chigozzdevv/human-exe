import { costalFrame } from './cartilage.ts'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Box3,Mesh,Triangle,Vector3 } from 'three'
import pulmonary from '../../../data/parameters/lung.json' with {type:'json'}
import type { Body } from '#player'
import { referenceAtlas } from '../alignment/pack.ts'
import { prepare } from '../../src/viewer/atlas/assets.ts'
import { registerChest,sourceChest } from '../alignment/airways.ts'
import { facets,lumen } from './lumen.ts'
import { seedTract } from '../tract.ts'
import { openings } from '../../src/viewer/gut/storage.ts'
import { cardiacPoint } from '../../src/viewer/heart/motion.ts'
import { kinds } from '../../src/simulation/nerves.ts'
import { fascicles } from '../../src/viewer/neural/paths.ts'
import { swallowingEnvelope } from '../neural/space.ts'
import { outerShell,triangles,vertices,surface } from '../alignment/surface.ts'

const word=(n:number)=>Buffer.from(Uint32Array.of(n).buffer)
const bones=['ribs_l','ribs_r','sternum','clavicle_l','clavicle_r','scapula_l','scapula_r','spine_cervical','spine_thoracic']
const pair=['lung_l','lung_r'] as const

function lobes(segments:Mesh[]){
  const points:Vector3[]=[]
  const remap=new Map<string,number>()
  const parents:number[]=[]
  const root=(a:number):number=>parents[a]===a?a:parents[a]=root(parents[a])
  const index:number[]=[]
  for(const mesh of segments) {
    const ids=vertices(mesh).map(p=>{
      const k=p.toArray().map(x=>Math.round(x*10000)).join()
      if(!remap.has(k)){
        remap.set(k,points.length)
        parents.push(points.length)
        points.push(p)
      }
      return remap.get(k)!
    })
    const e=mesh.geometry.index!.array
    for(let i=0;i<e.length;i+=3){
      const a=ids[e[i]],b=ids[e[i+1]],c=ids[e[i+2]]
      parents[root(b)]=root(a)
      parents[root(c)]=root(a)
      index.push(a,b,c)
    }
  }
  const map=new Map<number,Triangle[]>()
  function patch(a:number,b:number,c:number) {
    const k=root(a)
    const list=map.get(k)??[]
    list.push(new Triangle(points[a],points[b],points[c]))
    map.set(k,list)
  }
  for(let i=0;i<index.length;i+=3)patch(index[i],index[i+1],index[i+2])
  for(const rim of openings(Uint16Array.from(index))){
    const center=rim.reduce((q,j)=>q.add(points[j]),new Vector3()).divideScalar(rim.length)
    const at=points.push(center)-1
    for(const [j,k]of rim.entries())patch(rim[(j+1)%rim.length],k,at)
  }
  const centroid=(wall:Triangle[])=>wall.reduce((h,t)=>h+t.a.y,0)/wall.length
  return Array.from(map.values()).sort((a,b)=>centroid(b)-centroid(a))
}

export async function extract(dir:string,body:Body,directory:string){
  const tract=seedTract()
  const load=(id:string)=>prepare(referenceAtlas(id),id,tract)
  const high=await load('anatomy-'+body),low=await load('overview-'+body)
  const swallow=high.digestive!.swallow
  const cables=new Mesh(fascicles(body))
  const {bundle,strand}=cables.geometry.attributes
  const nerveIndex=(i:number)=>cables.geometry.index!.getX(i*3)
  const nerve=triangles(cables).filter((_,i)=>kinds[bundle.getX(nerveIndex(i))]!=='pulmonary')
  const heart=high.parts.get('heart')!,center=high.bounds.get('heart')!.getCenter(new Vector3())
  const contracted=triangles(heart,vertices(heart).map(p=>cardiacPoint(p.multiplyScalar(.001),center,1,p).multiplyScalar(1000)))
  const end=vertices(cables).map((v,i)=>kinds[bundle.getX(i)]!=='cardiac'?v:
    cardiacPoint(v.multiplyScalar(.001),center,strand.getW(i),v).multiplyScalar(1000))
  const leads=triangles(cables,end).filter((_,i)=>kinds[bundle.getX(nerveIndex(i))]==='cardiac')
  const sw=swallowingEnvelope(high.digestive!)
  const oesophagus=triangles(high.parts.get('esophagus')!,sw.map(p=>p.multiplyScalar(1000)))
  const blood=[high,low].flatMap(a=>{
    const {fluid,labels,branches}=a.vessels!
    return triangles(fluid).filter((_,i)=>branches[labels[i]].pool!=='pulmonary'&&branches[labels[i]].to!=='la')
  })
  const firstUnit=Math.min(...Array.from(high.vessels!.acini.values(),unit=>unit.first/3))
  const circulation=triangles(high.vessels!.fluid)
  const units=[...high.vessels!.acini.values()]
  const exchange=surface(circulation.slice(firstUnit,Math.max(...units.map(q=>q.limit))/3))
  const taps=units.map(q=>q.tap)
  const pulmonaryWall=surface(circulation.slice(0,firstUnit).filter((_,i)=>{
    const {labels,branches}=high.vessels!
    const edge=branches[labels[i]]
    return edge.pool==='pulmonary'||edge.to==='la'
  }))
  const cage=body==='female'?[...bones,'intercostals_l','intercostals_r']:bones
  const boundaries=[high,low].flatMap(a=>cage.flatMap(k=>triangles(a.parts.get(k)!)))
  const skin=outerShell(triangles(high.parts.get('skin')!))
  const frame=await costalFrame(directory,high,low,nerve,circulation,skin)
  const cartilage=frame.costal_cartilage
  const costal=facets({positions:Float32Array.from(cartilage.position,x=>x*1e-7),indices:Uint32Array.from(cartilage.index)},1000)
  const diaphragm=triangles(high.parts.get('diaphragm')!),rest=triangles(heart)
  const thorax=surface([...boundaries,...costal,...diaphragm,...rest,...contracted])
  const chest=await registerChest(sourceChest(body),high,thorax)
  const {shell,wall}=lumen(body,chest)
  const viscera=['liver','spleen','kidney_l','kidney_r','stomach'].flatMap(k=>triangles(high.parts.get(k)!))
  const parts:Record<string,number[]>={}
  try {
    for(const key of pair){
      const right=key==='lung_r'
      const raw=chest.segments.filter(m=>m.name.startsWith('right')===right)
      const fields=lobes(raw)
      if(fields.length!==(right?3:2))throw Error('Wrong lobe count for '+key)
      const box=high.bounds.get(key)!
      parts[key]=[...box.min.toArray(),...box.max.toArray()]
      const extent=new Box3().copy(box).applyMatrix4(heart.matrixWorld.clone().makeScale(1000,1000,1000))
      for(const m of raw)for(const p of vertices(m))extent.expandByPoint(p)
      extent.expandByScalar(10)
      const frame:number[]=[...extent.min.floor().toArray(),...extent.max.ceil().toArray()]
      const bytes=[Buffer.from(Float32Array.from(frame).buffer),word(Math.round(pulmonary[body].offset*1000))]
      const bound=new Box3()
      const records=(id:string,faces:Triangle[],clip=false)=>{
        const values:number[]=[]
        for(const {a,b,c} of faces){
          if(clip&&!bound.makeEmpty().expandByPoint(a).expandByPoint(b).expandByPoint(c).intersectsBox(extent))continue
          for(const p of [a,b,c])values.push(p.x,p.y,p.z)
        }
        bytes.push(word(id.length),Buffer.from(id),word(values.length/9),Buffer.from(Float32Array.from(values).buffer))
      }
      for(const [i,faces] of fields.entries())records('lobe'+i,faces)
      records('diaphragm',diaphragm)
      records('heart',rest)
      records('beat',contracted)
      records('viscera',viscera,true)
      records('bone',boundaries,true)
      records('cartilage',costal,true)
      records('esophagus',oesophagus,true)
      records('vessels',blood,true)
      records('nerves',[...nerve,...leads],true)
      records('skin',skin,true)
      writeFileSync(join(dir,body+'-'+key+'.input'),Buffer.concat(bytes))
    }
  }finally{
    chest.release()
    cables.geometry.dispose()
    for(const m of [cables.material].flat())m.dispose()
    high.dispose()
    low.dispose()
  }
  return {bounds:parts,frame,airways:chest.airways,blood:pulmonaryWall,exchange,taps,shell,wall,swallow,common:chest.common}
}
