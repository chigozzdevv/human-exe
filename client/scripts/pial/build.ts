import { createHash } from 'node:crypto'
import { readFileSync,writeFileSync } from 'node:fs'
import { Vector3 } from 'three'
import { queue } from '../../src/viewer/queue.ts'
import { load,positions } from '../vascular/source.ts'
import { boundaries } from './clearance.ts'
import { cortex } from './branch.ts'

const folder=process.argv[2]
if(!folder)throw Error('Supply the brain_modeling directory from https://doi.org/10.5281/zenodo.14638706')
const brain=await load('brain')
const reserve=await boundaries()
const vertices=positions(brain.get('cortex')!)
const input={
  artery:['93dc533aefb0a45e447462f60ee3e2baab218fcc815a122c6f33f951e2eaa8d3','f4afe6e6fb920d3fd5ffa9c024e81bb5e2a10eb7d9f3832d5ddc5363059a26ed'],
  vein:['c0d988598c699363e6855d7f2ff31bfdf738b4dc029a2377442e229f3cabc520','1faaf1a0dae09efe62c0ccf38b6f50685702f881208e6a96344173d9fa5d27ff'],
}

function landmarks(id:keyof typeof input,sign:number) {
  function read(file:string,hash:string) {
    const raw=readFileSync(folder+'/input_'+id+'/'+id+'_'+file+'.dat')
    if(createHash('sha256').update(raw).digest('hex')!==hash)throw Error('Source mismatch for '+file)
    return raw.toString('ascii').trim().split(/\r?\n/)
  }
  const side=read('right_or_left',input[id][1]).slice(1)
  return read('input',input[id][0]).flatMap((row,i)=>{
    if(sign!==(Number(side[i])?-1:1))return []
    const [x,y,z]=row.split(/\s+/).map(Number)
    return [new Vector3((82.3-x)*.91,(z-64.4)*1.12+14,(79-y)*1.12)]
  })
}

function nodes(sign:number) {
  const origin=new Vector3(sign*27,13,-1)
  const sites=new Map<number,{index:number,distance:number,dir:Vector3}>()
  const code=(x:number,y:number,z:number)=>(x+100)*1e6+(y+100)*1e3+z
  for(const [index,p] of vertices.entries()) {
    if(p.x*sign<1.3)continue
    const dir=p.clone().sub(origin)
    const distance=dir.length()
    dir.normalize().multiplyScalar(30)
    const key=code(Math.round(dir.x),Math.round(dir.y),Math.round(dir.z))
    if((sites.get(key)?.distance??0)<distance)sites.set(key,{index,distance,dir})
  }
  const records=Array.from(sites.values())
  const lookup=new Map([...sites.keys()].map((k,i)=>[k,i]))
  const graph=records.map(({dir,index})=>{
    const near:[number,number][]=[]
    const x=Math.round(dir.x),y=Math.round(dir.y),z=Math.round(dir.z)
    for(let i=x-3;i<=x+3;i++)for(let j=y-3;j<=y+3;j++)for(let k=z-3;k<=z+3;k++) {
      const v=lookup.get(code(i,j,k))
      if(v==null||records[v].index===index)continue
      const angle=records[v].dir.distanceTo(dir)
      if(angle>3.06)continue
      const length=vertices[records[v].index].distanceTo(vertices[index])
      if(length>9)continue
      near.push([v,length])
    }
    return near
  })
  const points=records.map(s=>vertices[s.index])
  function nearest(p:Vector3,exclude?:Set<number>) {
    let best=Infinity,j=-1
    for(let i=0;i<points.length;i++) {
      if(graph[i].length<6||exclude?.has(i))continue
      const d=p.distanceToSquared(points[i])
      if(d<best){best=d;j=i}
    }
    if(j<0)throw Error('No cortex near '+p.toArray())
    return j
  }
  return {points,records,graph,nearest}
}

type Step={total:number,id:number}

function connect(graph:[number,number][][],sources:number[],venous:boolean) {
  const front=queue<Step>()
  const distance=new Float64Array(graph.length).fill(Infinity)
  const older=new Int32Array(graph.length).fill(-1)
  for(const id of sources) {
    distance[id]=0
    front.push({id,total:0})
  }
  while(front.heap.length) {
    const {total,id}=front.pop()
    if(total!==distance[id])continue
    for(const [next,length] of graph[id]) {
      const variation=1+.59*Math.sin((venous?91.7:361.39)*id+next)**2
      const score=total+length*variation
      if(score>=distance[next])continue
      older[next]=id
      distance[next]=score
      front.push({total:score,id:next})
    }
  }
  return {distance,older}
}

function hemisphere(sign:number) {
  const {points,records,graph,nearest}=nodes(sign)
  function place(id:keyof typeof input) {
    const visited=new Set<number>()
    for(const p of landmarks(id,sign))visited.add(nearest(p,visited))
    return [...visited]
  }
  const supply=place('artery'),drain=place('vein')
  const terminals=[...new Set([...supply,...drain])]
  const gap=new Float64Array(graph.length).fill(Infinity)
  for(let i=0;i<512;i++) {
    if(i===terminals.length) {
      let best=0
      for(let j=1;j<gap.length;j++)if(gap[j]>gap[best])best=j
      terminals.push(best)
    }
    const p=points[terminals[i]]
    for(let j=0;j<gap.length;j++)gap[j]=graph[j].length<8?0:Math.min(gap[j],p.distanceToSquared(points[j]))
  }

  function tree(seeds:number[],venous:boolean) {
    const anchor=venous?new Vector3(7*sign,63,-21):new Vector3(62*sign,8,13)
    const trunks=connect(graph,[nearest(anchor)],venous)
    const distal=connect(graph,seeds,venous)
    const ids=new Map<number,number>()
    const branches:number[][]=[]
    function path(id:number,parent:Int32Array) {
      if(ids.has(id))return ids.get(id)!
      const route=[]
      while(id>=0&&!ids.has(id)) {
        if(!Number.isFinite(trunks.distance[id]))throw Error('Disconnected cortical vertex '+id)
        route.push(id)
        id=parent[id]
      }
      let prev=ids.get(id)??-1
      for(const v of route.reverse()) {
        branches.push([prev,records[v].index])
        prev=branches.length-1
        ids.set(v,prev)
      }
      return prev
    }
    const roots=seeds.map(k=>path(k,trunks.older))
    const tips=terminals.map(k=>path(k,distal.older))
    console.log(sign,venous?'vein':'artery',seeds.length,branches.length,tips.length)
    return {branches,tips,roots}
  }
  return cortex(tree(supply,false),tree(drain,true),sign,vertices,reserve.get(sign)!)
}

const result={left:hemisphere(1),right:hemisphere(-1)}
writeFileSync(process.argv[3]??'../data/parameters/pial.json',JSON.stringify(result)+'\n')
