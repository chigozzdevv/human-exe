import { saveMesh } from './glb.ts'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { Box3, Vector3 } from 'three'

const path=process.argv[2]
const sha='59c8e095a3defadc7ec25cb84ad0de344beb55b262edc57c1c2327c714b6e977'
if(!path || createHash('sha256').update(readFileSync(path)).digest('hex')!==sha)
  throw Error('Expected https://zenodo.org/records/4590294/files/15.tar.gz')
const source=execFileSync('tar',['-xOzf',path,'15.vtk'],{maxBuffer:195e6,encoding:'utf8'})
const words=/\s*(\S+)/y
function jump(name:string) {
  const k=source.indexOf(name)
  if(k<0) throw Error('Missing field '+name)
  words.lastIndex=source.indexOf('\n',k)+1
}
function read() {
  const n=Number(words.exec(source)?.[1])
  if(!Number.isFinite(n)) throw Error('Invalid heart reference')
  return n
}

const nodes=357934,cells=1735022
jump('POINTS ')
const xyz=Float32Array.from({length:3*nodes},()=>read()*.001)
jump('CELLS ')
const first=new Uint32Array(nodes)
const next=new Uint32Array(cells*4+1)
const key=new Float64Array(cells*4+1)
const paired=new Uint8Array(cells*4+1)
const mesh=new Uint32Array(cells*4)
let id=0
function add(a:number,b:number,c:number) {
  if(a>b) [a,b]=[b,a]
  if(b>c) [b,c]=[c,b]
  if(a>b) [a,b]=[b,a]
  ++id
  const code=b*nodes+c
  for(let i=first[a];i!==0;i=next[i]) {
    if(key[i]!==code) continue
    if(paired[i]) throw Error('Three cells on one face')
    paired[id]=paired[i]=1
    return
  }
  next[id]=first[a]
  key[id]=code
  first[a]=id
}
for(let i=0;i<mesh.length;i+=4) {
  if(read()!==4) throw Error('Expected four vertices')
  const a=read(),b=read(),c=read(),d=read()
  mesh.set([a,b,c,d],i)
  add(a,b,c);add(a,b,d);add(a,c,d);add(b,c,d)
}

const faces:number[]=[],owner:number[]=[]
const point=(i:number)=>new Vector3().fromArray(xyz,i*3)
function face(a:number,b:number,c:number,d:number,source:number) {
  const rel=point(d)
  const sign=point(a).sub(rel).dot(point(b).sub(rel).cross(point(c).sub(rel)))
  if(sign<0) faces.push(a,c,b)
  else faces.push(a,b,c)
  owner.push(source>>>2)
}
for(let i=0;i<mesh.length;i+=4) {
  const a=mesh[i],b=mesh[i+1],c=mesh[i+2],d=mesh[i+3]
  if(!paired[i+1]) face(a,b,c,d,i)
  if(!paired[i+2]) face(a,b,d,c,i)
  if(!paired[i+3]) face(a,c,d,b,i)
  if(!paired[i+4]) face(b,c,d,a,i)
}

const parent=Uint32Array.from({length:owner.length},(_,i)=>i)
function root(k:number) {
  while(parent[k]!==k) {
    parent[k]=parent[parent[k]]
    k=parent[k]
  }
  return k
}
const adjacency=new Map<number,number>()
for(let i=0;i<faces.length;i+=3) for(let j=0;j<3;j++) {
  const a=faces[i+j],b=faces[i+(j+1)%3]
  const code=Math.min(a,b)*nodes+Math.max(a,b)
  const previous=adjacency.get(code)
  if(previous!=null) parent[root(previous)]=root(i/3)
  adjacency.set(code,i/3)
}
const sizes=new Map<number,number>()
for(let i=0;i<owner.length;i++) sizes.set(root(i),1+(sizes.get(root(i))??0))
const [shell,size]=Array.from(sizes.entries()).sort((a,b)=>b[1]-a[1])[0]
if(size!==134806) throw Error('Unexpected epicardial boundary')
jump('LOOKUP_TABLE default')
const regions=Uint8Array.from({length:cells},read)
jump('VECTORS fibres')
const fibres=Float32Array.from({length:cells*3},read)

const index=new Map<number,number>()
const points:number[]=[],sourceFibres:number[]=[],tags:number[]=[],elements:number[]=[]
const bounds=new Box3()
for(let i=0;i<owner.length;i++) if(root(i)===shell) for(let j=0;j<3;j++) {
  const k=faces[3*i+j]
  if(!index.has(k)) {
    const cell=owner[i]
    index.set(k,index.size)
    const p=point(k)
    bounds.expandByPoint(p)
    points.push(p.x,p.y,p.z)
    sourceFibres.push(...fibres.subarray(3*cell,3*cell+3))
    tags.push(regions[cell])
  }
  elements.push(index.get(k)!)
}
const raw=[new Float32Array(points),new Float32Array(sourceFibres),new Float32Array(tags),new Uint32Array(elements)]
let offset=0
const bufferViews=raw.map(buffer=>{
  const view={buffer:0,byteOffset:offset,byteLength:buffer.byteLength}
  offset+=buffer.byteLength
  return view
})
const json={
  asset:{version:'2.0',generator:'Human.exe',copyright:'C. Rodero et al. (2021), CC BY 4.0 https://creativecommons.org/licenses/by/4.0/',
    extras:{source:'https://doi.org/10.5281/zenodo.4590294',sha,changes:'Outer surface of CT reference 15 in metres with one incident fibre and tissue tag per vertex.'}},
  scene:0,scenes:[{nodes:[0]}],nodes:[{name:'Epicardium',mesh:0}],
  meshes:[{primitives:[{attributes:{POSITION:0,_FIBRE:1,_REGION:2},indices:3}]}],
  buffers:[{byteLength:offset}],bufferViews,
  accessors:raw.map((v,i)=>({bufferView:i,componentType:i===3?5125:5126,type:i<2?'VEC3':'SCALAR',
    count:i<2?v.length/3:v.length,...(i?{}:{min:bounds.min.toArray(),max:bounds.max.toArray()})})),
}
saveMesh('myocardium',json,raw)
