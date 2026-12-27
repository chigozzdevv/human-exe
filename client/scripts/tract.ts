import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { Vector3 } from 'three'
import { unpack, wallRegions, tractHeader } from '../src/viewer/gut/format.ts'

type Face={nodes:number[],region:number,side:number}
const mean=(v:Vector3[])=>v.reduce((p,a)=>p.add(a),new Vector3()).divideScalar(v.length)
const key=(a:number,b:number)=>Math.min(a,b)*65536+Math.max(a,b)

function boundary(cells:number[][]) {
  const faces=new Map<string,Face>()
  for(const [element,cell] of cells.entries()) {
    const region=element<160?0:element<356?1:element<3236?2:3
    for(const side of [0,1]){
      const nodes=[...new Set(cell.slice(4*side,4*side+4))]
      if(nodes.length<3) continue
      const id=nodes.slice().sort((a,b)=>a-b).join('/')
      if(!faces.delete(id)) faces.set(id,{nodes,region,side})
    }
  }
  const ordered=[...faces.values()].sort((a,b)=>a.side-b.side||a.region-b.region)
  for(const side of [0,1]){
    const count=ordered.filter(f=>f.side===side).length
    if(count!==7584) throw Error('Unrecognized gut wall')
  }
  return ordered
}

function stations(cells:number[][]) {
  const s=Array<number>(15600).fill(277).fill(25,0,700)
  function assign(start:number,count:number,width:number,offset:number) {
    for(let i=0;i<width*count;i++) {
      const ring=offset+Math.floor(i/width)
      cells[start+i].forEach((id,j)=>{ s[id]=ring+Number(j%4>=2) })
    }
  }
  assign(0,23,8,0)
  assign(240,9,12,27)
  assign(356,240,12,36)
  for(let i=7284;i<s.length;i++)s[i]=278+Math.floor((i-7284)/63)
  return s
}

function refine(v:Vector3[],faces:Face[],s:number[]) {
  const average=(indices:number[])=>indices.reduce((a,i)=>a+s[i],0)/indices.length
  const edges=new Map<number,{i:number,a:number,b:number,faces:Vector3[]}>()
  const out=v.slice()
  const groups=Array.from({length:wallRegions.length*2},()=>[] as number[])
  const around=v.map(()=>({centers:[] as Vector3[],near:[] as number[],boundary:[] as number[]}))
  for(const {nodes,side,region} of faces) {
    const center=mean(nodes.map(i=>v[i]))
    const mid=out.push(center)-1
    s.push(average(nodes))
    const rims=nodes.map((a,i)=>{
      const b=nodes[(i+1)%nodes.length]
      const id=key(a,b)
      let edge=edges.get(id)
      if(!edge) {
        edge={a,b,i:out.push(new Vector3())-1,faces:[]}
        s.push((s[a]+s[b])*.5)
        edges.set(id,edge)
        around[a].near.push(b)
        around[b].near.push(a)
      }
      edge.faces.push(center)
      around[a].centers.push(center)
      return edge.i
    })
    const indices=groups[side*wallRegions.length+region]
    nodes.forEach((a,i)=>{
      const prev=rims[(i+rims.length-1)%rims.length]
      indices.push(a,rims[i],mid,a,mid,prev)
    })
  }
  for(const {i,a,b,faces} of edges.values()) {
    if(faces.length===1) {
      around[a].boundary.push(b)
      around[b].boundary.push(a)
      out[i].lerpVectors(v[a],v[b],.5)
    } else if(faces.length===2) out[i]=mean([v[a],v[b],...faces])
    else throw Error('Non-manifold digestive wall')
  }
  for(const [i,{centers,near,boundary}] of around.entries()) {
    const n=near.length
    if(!n) continue
    if(boundary.length===2) out[i]=v[i].clone().lerp(mean(boundary.map(j=>v[j])),.25)
    else if(n===centers.length)
      out[i]=mean(centers).add(mean(near.map(j=>v[j]))).addScaledVector(v[i],n-2).divideScalar(n)
    else throw Error('Broken digestive seam')
  }
  return {out,groups}
}

export function fittedTract(source=readFileSync('../studio/assets/interiors/tract.vtk'),fits?:Buffer[]){
  const motion=['female','male'].map((body,i)=>gunzipSync(fits?.[i]??readFileSync('../studio/assets/alignment/abdomen/'+body+'.bin.gz')))
  return Buffer.concat([packTract(source),...motion])
}

export function seedTract(){
  const fits=['female','male'].map(body=>readFileSync('../studio/assets/alignment/abdomen/reference-'+body+'.bin.gz'))
  return unpack(Uint8Array.from(fittedTract(undefined,fits)).buffer)
}

export function referenceTract() {
  const raw=packTract(readFileSync('../studio/assets/interiors/tract.vtk'))
  return unpack(Uint8Array.from(raw).buffer,'reference')
}

export function packTract(source:Buffer) {
  const lines=source.toString('ascii').trim().split(/\r?\n/)
  if(lines[4]!=='POINTS 15600 double'||lines[15605]!=='CELLS 8448 76032') throw Error('Unsupported tract')
  const v=lines.slice(5,15605).map(row=>new Vector3().fromArray(row.trim().split(/\s+/).map(Number)))
  const cells=lines.slice(15606,24054).map(row=>row.trim().split(/\s+/).slice(1).map(Number))
  const station=stations(cells)
  const {out,groups}=refine(v,boundary(cells),station)
  if(out.length>=65536) throw Error('Tract group too large')
  const header=Uint32Array.of(tractHeader,out.length,...groups.map(g=>g.length))
  const xyz=new Int16Array(3*out.length)
  for(const [i,p] of out.entries()) {
    if(!Number.isFinite(p.length())||p.length()>1638) throw Error('Unrepresentable scaffold point')
    p.clone().multiplyScalar(20).round().toArray(xyz,i*3)
  }
  return Buffer.concat([Buffer.from(header.buffer),Buffer.from(xyz.buffer),Buffer.from(Int16Array.from(station,s=>Math.round(s*8)).buffer),...groups.map(g=>Buffer.from(Uint16Array.from(g).buffer))])
}
