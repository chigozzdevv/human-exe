import { surfaceNormals } from '../normals.ts'
import { BufferAttribute,BufferGeometry,Float32BufferAttribute,Matrix4,Mesh,Uint8BufferAttribute,Vector3 } from 'three'
import { decode } from '../geometry.ts'
import type { WallRegion,walls } from '../flow/walls.ts'
import { sleeve,type Arbor,type Link } from './graft.ts'
import type { Bed } from './bed.ts'

type Circuit=ReturnType<typeof walls>
type Partition={record:WallRegion,link:Link}
type Branch={stationAt:(t:number)=>number,to:string,flow:number,index:number}

function inletFor(g:BufferGeometry){
  if(!g.hasAttribute('tracerInlet'))
    g.setAttribute('tracerInlet',new Float32BufferAttribute(new Float32Array(g.attributes.position.count*2).fill(-1),2))
  return g.attributes.tracerInlet
}

// A depth-first interval selects every parent leading to a chosen vessel in one shader test.
function subtrees(links:Link[]){
  if(links.length>65535)throw RangeError('Regional field exceeds 16 bits')
  const children=Array.from({length:links.length},()=>[] as number[])
  const first=new Uint16Array(links.length),last=first.slice()
  let n=0
  function visit(i:number){
    first[i]=++n
    for(const next of children[i])visit(next)
    last[i]=n
  }
  for(const {parent,patch}of links)if(parent>=0)children[parent].push(patch)
  for(const {parent,patch}of links)if(parent<0)visit(patch)
  if(n!==links.length)throw Error('Incomplete regional hierarchy')
  return {first,last}
}

export function bind(packed:Arbor,parts:Map<string,Mesh>,circuit:Circuit,high:boolean,branches:Branch[]) {
  const {order,links,fields}=packed
  const groups=order.map(key=>{
    const wall=parts.get(key)!
    const {geometry}=wall
    const regions=geometry.userData.regions as WallRegion[]
    const marks=new Uint16Array(decode(fields[key]).buffer)
    if(marks.length!==geometry.attributes.position.count)throw Error('Mismatched vascular field for '+key)
    return {key,wall,geometry,regions,marks}
  })
  const regions=groups.flatMap(g=>g.regions)
  const assigned=new Map<WallRegion,Link>(),joins=new Map<number,number>()
  const byId:Partition[]=[]
  const grafts:Mesh[]=[],flows:Mesh[]=[],beds:Bed[]=[]
  const surfaces=new Map<WallRegion,BufferGeometry>()
  if(regions.length!==links.length)throw Error('Incomplete vascular atlas')
  for(const link of links){
    const {patch,parent,route,share,transit}=link
    if(!Number.isFinite(link.origin??0)||!transit||transit.length!==4||!transit.every(Number.isFinite)||transit[0]<0||transit[0]>1.00000001||![0,1].includes(transit[1])||transit[2]<0||transit[3]<=transit[2]||transit[3]>1.00000001)
      throw RangeError('Invalid branch timing at '+patch)
    const record=regions[patch]
    const parentLink=byId[parent]
    if(!record||assigned.has(record)||!(share>0&&share<=1)||!circuit.pulses[route])throw Error('Invalid regional vessel '+patch)
    if(parent<0?-1-parent!==route:!parentLink||parentLink.link.route!==route||parentLink.record.vein!==record.vein)
      throw Error('Broken vascular connection at '+patch)
    byId[patch]={record,link}
    joins.set(parent,(joins.get(parent)??0)+share)
    assigned.set(record,link)
  }
  for(const [parent,total]of joins){
    const upstream=parent<0?1:byId[parent].link.share
    if(Math.abs(total-upstream)>1e-9)throw Error('Invalid flow partition at '+parent)
  }

  const ranges=subtrees(links)
  function stream(geometry:BufferGeometry,wall:Mesh,address:Float32Array,phase:Float32Array,span:Uint16Array){
    geometry.setAttribute('tributaries',new BufferAttribute(span,2))
    geometry.setAttribute('currentPhase',new BufferAttribute(phase,1))
    geometry.setAttribute('currentAddress',new BufferAttribute(address,2))
    const mesh=new Mesh(geometry,wall.material)
    mesh.name=wall.name
    mesh.frustumCulled=false
    flows.push(mesh)
    circuit.fluid.add(mesh)
  }

  for(const {key,wall,geometry,regions,marks}of groups){
    const signal=new Float32Array(2*marks.length),timing=new Float32Array(marks.length)
    const phases:number[]=[],sleeves:number[]=[]
    const span=new Uint16Array(2*marks.length)
    const position:number[]=[],index:number[]=[],channels:number[]=[],supply:number[]=[]
    const fittings:WallRegion[]=[]
    let count=0
    for(const record of regions){
      const link=assigned.get(record)!
      const {route,patch}=link
      const [entry,exit,low,peak]=link.transit
      const step=(peak-low)/65535,sign=exit?1:-1,origin=link.origin??0
      const start=circuit.offsets[route],line=branches[route]
      const station=(u:number)=>start+line.stationAt(entry+(exit-entry)*u)
      if(!record.reconstructed)count+=record.length
      for(let i=record.first;i<record.first+record.count;i++){
        const u=low+marks[i]*step
        timing[i]=origin+sign*u
        span[2*i]=ranges.first[patch]
        span[2*i+1]=ranges.last[patch]
        signal[2*i]=station(u)
        signal[2*i+1]=route
      }
      if(!link.sleeve)continue
      const path=sleeve(link.sleeve,high?10:7)
      const first=position.length/3
      for(const i of path.indices)index.push(first+i)
      for(const [i,p]of path.vertices.entries()){
        position.push(.001*p.x,.001*p.y,.001*p.z)
        supply.push(Number(record.vein===(key==='pulmonary_vessels')))
        const u=low+path.samples[i]*step
        phases.push(origin+sign*u)
        sleeves.push(ranges.first[patch],ranges.last[patch])
        channels.push(station(u),route)
      }
      const region={...record,first,count:path.vertices.length,length:path.indices.length}
      fittings.push(region)
      assigned.set(region,link)
    }
    if(count){
      let field=geometry
      if(count!==geometry.index!.count){
        const partial=new BufferGeometry()
        const ix=geometry.index!.array
        const use=ix.slice(0,count)
        let from=0,to=0
        for(const r of regions){
          if(!r.reconstructed){use.set(ix.subarray(from,from+r.length),to);to+=r.length}
          from+=r.length
        }
        for(const [name,value]of Object.entries(geometry.attributes))partial.setAttribute(name,value)
        partial.setIndex(new BufferAttribute(use,1))
        field=partial
      }
      stream(field,wall,signal,timing,span)
      for(const r of regions)if(!r.reconstructed)surfaces.set(r,field)
    }
    if(!index.length)continue
    const tube=new BufferGeometry()
    tube.setIndex(index)
    tube.setAttribute('position',new Float32BufferAttribute(position,3))
    tube.setAttribute('supply',new Uint8BufferAttribute(supply,1))
    tube.userData.regions=fittings
    for(const r of fittings)surfaces.set(r,tube)
    surfaceNormals(tube)
    const graft=new Mesh(tube,wall.material)
    graft.name=key
    graft.renderOrder=wall.renderOrder
    wall.add(graft)
    graft.updateMatrixWorld()
    grafts.push(graft)
    circuit.repairs.push(graft)
    stream(tube,graft,Float32Array.from(channels),Float32Array.from(phases),Uint16Array.from(sleeves))
  }

  // Both vertebral arteries feed the common basilar trunk despite the single parent used for surface timing.
  const basilar=new Set<number>()
  const confluences=new Map<number,{name:string,routes:number[]}>()
  for(const {patch,parent}of links){
    if(byId[patch].record.label==='Basilar artery'||basilar.has(parent))basilar.add(patch)
  }
  if(basilar.size){
    const feeds=branches.filter(b=>b.to==='basilar')
    const total=feeds.reduce((sum,b)=>sum+b.flow,0)
    if(feeds.length!==2||!(total>0))throw Error('Missing vertebral inflow')
    const slot=circuit.mix(feeds.map(b=>({route:b.index,position:1,share:b.flow/total})))
    confluences.set(slot,{name:'Basilar artery',routes:feeds.map(b=>b.index)})
    for(const [record,g]of surfaces){
      if(!basilar.has(assigned.get(record)!.patch))continue
      const inlet=inletFor(g)
      for(let i=record.first;i<record.first+record.count;i++)inlet.setXY(i,slot,-1)
    }
  }

  // Returning branches carry the inlet mixture up to their first confluence.
  function register(bed:Bed,wall:Mesh){
    const channel=branches.length+beds.length
    if(channel>=255)throw RangeError('Too many lumen channels')
    function map(g:BufferGeometry,first:number,count:number,id:number,node?:number){
      const inlet=inletFor(g)
      for(let i=first;i<first+count;i++){
        const blend=node==null?bed.junction(i):bed.blend[node]
        const address=blend.feeds.length===1?blend.primary.address:circuit.mix(blend.feeds)
        inlet.setXY(i,address,id)
      }
    }
    const g=bed.mesh.geometry
    map(g,0,g.attributes.position.count,channel)
    for(const {site,node} of bed.returns){
      if(links.some(link=>link.parent===site.patch))throw Error('A terminal vein already drains another region')
      for(const [r,geometry]of surfaces){
        if(assigned.get(r)?.patch===site.patch)map(geometry,r.first,r.count,-1,node)
      }
    }
    beds.push(bed)
    circuit.fluid.add(bed.mesh)
    bed.lining.name=wall.name
    bed.lining.matrixAutoUpdate=false
    bed.lining.matrix.copy(wall.matrixWorld).invert()
    wall.add(bed.lining)
  }

  function patch(id:string,route:number,local:Matrix4,at?:number) {
    const matches=byId.filter(p=>p.record.id===id&&p.link.route===route&&(at==null||p.link.patch===at))
    if(matches.length!==1)throw RangeError('Ambiguous vascular patch '+id)
    const {record,link}=matches[0]
    const group=groups.find(g=>g.regions.includes(record))!
    const {geometry,wall,regions}=group
    const pose=new Matrix4().multiplyMatrices(local,wall.matrixWorld)
    const points=new Float32Array(record.count*3)
    const v=new Vector3()
    for(let i=0;i<record.count;i++){
      v.fromBufferAttribute(geometry.attributes.position,i+record.first).applyMatrix4(pose).toArray(points,3*i)
    }
    let start=0
    for(const r of regions){
      if(r===record)break
      start+=r.length
    }
    const indices=geometry.index!.array.subarray(start,start+record.length)
    const mesh=new BufferGeometry()
    mesh.setAttribute('position',new BufferAttribute(points,3))
    mesh.setIndex(Array.from(indices,i=>i-record.first))
    return {mesh,record,link}
  }

  function dispose(){
    for(const {mesh,lining} of beds){
      mesh.removeFromParent()
      lining.removeFromParent()
      mesh.geometry.dispose()
    }
    beds.length=0
    surfaces.clear()
    for(const m of flows){
      m.removeFromParent()
      if(m.geometry!==parts.get(m.name)!.geometry&&!grafts.some(q=>q.geometry===m.geometry))m.geometry.dispose()
    }
    assigned.clear()
  }
  return {byId,grafts,flows,surfaces,beds,assigned,confluences,patch,register,dispose,order:ranges.first}
}
