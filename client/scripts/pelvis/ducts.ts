import { createHash } from 'node:crypto'
import { readFileSync,writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { Box3, CatmullRomCurve3, TubeGeometry, Vector3 } from 'three'
import { pairedDucts } from '../../src/viewer/pelvis/fit.ts'
import { triangles } from '../alignment/surface.ts'
import { route } from '../alignment/path.ts'
import { region,space } from './space.ts'
import { subdivide } from './smooth.ts'
import { folder,type Part } from './archive.ts'

const ids=[3133,3134,3135,3136,3138,3140,3141,3142]
const files=ids.map(id=>readFileSync(join(process.argv[2],'FJ'+id+'.obj')))
const sha=createHash('sha256').update(Buffer.concat(files)).digest('hex')
if(sha!=='29f1b625049f217973d28a12979d00464f4b3ab058ad036e94ac1ffd985e23be')throw Error('Expected BodyParts3D 4.0 ISA')
function read(id:number,offset=new Vector3()){
  const points:Vector3[]=[],cells:number[]=[]
  for(const line of files[ids.indexOf(id)].toString().split('\n')){
    if(line.startsWith('v ')){
      const [,x,y,z]=line.trim().split(/\s+/).map(Number)
      points.push(new Vector3(x+.65,z+77.99,-y-100.68).add(offset))
    }else if(line.startsWith('f ')){
      const face=line.trim().split(/\s+/).slice(1).map(v=>parseInt(v,10)-1)
      for(let i=2;i<face.length;i++)cells.push(face[0],face[i-1],face[i])
    }
  }
  const positions=Float32Array.from(points.flatMap(p=>p.toArray().map(n=>n*.001)))
  return {name:'FJ'+id,positions,indices:Uint32Array.from(cells),points}
}

const meshes:Record<string,Part>={}
function put(name:string,pos:ArrayLike<number>,ids:ArrayLike<number>){
  const target=meshes[name]??={position:[],index:[]}
  const base=target.position.length/3
  for(let i=0;i<ids.length;i++)target.index.push(base+ids[i])
  for(let i=0;i<pos.length;i++)target.position.push(Math.round(pos[i]*1e7))
}
function add(name:string,id:number,shift=new Vector3(),n=1){
  const mesh=subdivide(read(id,shift),n)
  put(name,mesh.positions,mesh.indices)
}

const {high,low,geometry,dispose}=await region('male','iliac')
const avoid=['seminal','abdominal_muscles','reproductive',...pairedDucts]
const guard=space([...geometry].filter(([key])=>!avoid.includes(key)).flatMap(([,t])=>t)
  .concat([high,low].flatMap(a=>triangles(a.parts.get('skin')!).filter(t=>t.a.y>735&&t.a.y<993))))
add('reproductive',3133)
add('reproductive',3134)
for(const side of ['r','l'] as const){
  const right=side==='r',sign=right?-1:1
  const shift=new Vector3(right?3:-1,2,-1)
  add('testis_'+side,right?3142:3138,shift,2)
  add('epididymis_'+side,right?3141:3136,shift,2)
  const start=right?new Vector3(-19.5,792.67,40):new Vector3(19,791.26,39.15)
  const end=right?new Vector3(-29.98,895.25,-37.18):new Vector3(37.19,887.89,-34.41)
  const {points}=read(right?3140:3135)
  const reference=[start]
  for(let y=797;y<=920;y+=8){
    const ring=points.filter(p=>p.z>15&&Math.abs(p.y-y)<5)
    if(ring.length)reference.push(new Box3().setFromPoints(ring).getCenter(new Vector3()))
  }
  const via=(x:number,y:number,z:number)=>{
    const p=new Vector3(sign*x,y,z)
    let best=-Infinity,q=p
    for(let i=-8;i<=8;i++)for(let j=-8;j<=8;j++)for(let k=-8;k<=8;k++){
      const t=new Vector3(i,j,k).add(p)
      const d=guard.gap(t,4)-p.distanceTo(t)*.24
      if(d>best){best=d;q=t}
    }
    return q
  }
  const loop=via(right?75:91,924,41)
  const crest=right?via(69,930,16):via(64,923,28)
  const turn=via(right?43:49,918,-8)
  const parts=[[...reference,loop],...(right?[[loop,crest],[crest,turn]]:[[loop,crest,turn]]),[turn,end]]
  const line:Vector3[]=[]
  for(const group of parts){
    const guide=new CatmullRomCurve3(group).getSpacedPoints(45)
    const leg=route(guide,guard.gap,1.03)
    if(!leg)throw Error('No duct clearance from '+group[0].toArray()+' to '+group.at(-1)!.toArray())
    line.push(...leg.sample(Math.ceil(leg.length/1.1)).slice(0,-1))
  }
  line.push(end)
  const nearest=new Vector3(),normal=new Vector3()
  for(let pass=0;pass<39;pass++)for(let k=1;k<line.length-1;k++){
    const i=pass%2?k:line.length-1-k
    const p=line[i-1].clone().lerp(line[i+1],.5).lerp(line[i],.22)
    const d=guard.nearest(p,nearest,normal,1.12)
    if(d>.2&&d<1.12)p.addScaledVector(normal.subVectors(p,nearest).normalize(),1.12-d)
    if(guard.gap(p,1.05)>=1.05)line[i]=p
  }
  const center=new CatmullRomCurve3(line)
  const curve=new TubeGeometry(center,252,.63,10)
  const positions=Float32Array.from(curve.attributes.position.array,n=>n*.001)
  put('deferent_'+side,positions,curve.index!.array)
  curve.dispose()
  const clearance=Math.min(...center.getSpacedPoints(2000).map(p=>guard.gap(p,3)))
  if(clearance<.8)throw Error('Duct intersects surrounding anatomy on '+side)
  console.log(side,center.getLength(),clearance)
}
dispose()
const result={
  sha,ids,credit:'BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International',
  source:'https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/isa_BP3D_4.0_obj_99.zip',
  changes:'Grouped, smoothed and aligned structures. Reconstructed deferent ducts between the epididymides and the Visible Human pelvic segments.',
  meshes,
}
writeFileSync(folder+'/ducts.json.gz',gzipSync(JSON.stringify(result),{level:9}))
