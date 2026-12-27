import { createHash } from 'node:crypto'
import { readFileSync,writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { Mesh,Triangle,Vector3 } from 'three'
import { registerFrame } from '../../src/viewer/atlas/registration.ts'
import { fascicles } from '../../src/viewer/neural/paths.ts'
import { backbone } from '../../src/viewer/flow/routes.ts'
import { fitTract,type Tract } from '../../src/viewer/gut/fit.ts'
import { openings } from '../../src/viewer/gut/storage.ts'
import { seedTract } from '../tract.ts'
import { surface,triangles } from '../alignment/surface.ts'
import { load,positions } from '../vascular/source.ts'
import { pairs,type Patch } from '../walls/regions.ts'
import { refine,weld } from '../walls/refine.ts'
import { facets,warp } from '../walls/restore.ts'
import { barrier,gland } from './shape.ts'
import { organSource,organFile,type OrganPack } from './archive.ts'

const directory=process.argv[2]
if(!directory)throw Error('Supply the BodyParts3D 4.0 is_a OBJ directory')
const ids=[1895,2630,2817,3079,3080,3129,3130,3145,3147,2561]
const files=ids.map(id=>readFileSync(join(directory,'FJ'+id+'.obj')))
const digest=createHash('sha256').update(Buffer.concat(files)).digest('hex')
if(digest!=='656afba98788a4737c1098f7083c305cf7615c2c7c85f2a32d53746c4628e522')throw Error('Unknown abdominal organ inputs')

function original(id:number) {
  const points:Vector3[]=[],faces:number[]=[]
  for(const line of files[ids.indexOf(id)].toString().split('\n')){
    if(line.startsWith('v ')){
      const [,x,y,z]=line.split(/\s+/).map(Number)
      points.push(new Vector3(x+.648,z+78.111,-y-100.768))
    }
    if(line.startsWith('f ')){
      const row=line.trim().split(/\s+/).slice(1).map(t=>parseInt(t,10)-1)
      for(let i=2;i<row.length;i++)faces.push(row[0],row[i-1],row[i])
    }
  }
  return weld(points,faces)
}

function gut(tract:Tract) {
  const {axis,positions,groups,sweep}=tract
  return [0,.5,1].map(t=>{
    const points:Vector3[]=[]
    const faces:Triangle[]=[]
    const at=(i:number)=>{
      if(points[i])return points[i]
      const p=new Vector3().fromBufferAttribute(positions,i)
      const u=axis.getW(i)
      if(u>=36)sweep!.transform(p,u,t,p)
      return points[i]=p.multiplyScalar(1000)
    }
    for(const index of groups.slice(5)){
      for(let i=0;i<index.length;i+=3)faces.push(new Triangle(at(index[i]),at(index[i+1]),at(index[i+2])))
      for(const ring of openings(index)){
        const center=ring.reduce((v,i)=>v.add(at(i)),new Vector3()).divideScalar(ring.length)
        for(const [i,a] of ring.entries())faces.push(new Triangle(center,at(ring[(i+1)%ring.length]),at(a)))
      }
    }
    return barrier('gut '+t,faces)
  })
}

const male=await load('anatomy-male',false,true)
const archives=new Map<string,Buffer>()
for(const body of ['female','male'] as const) {
  const female=body==='female'
  const base=female?await load('anatomy-female',false,true):male
  const parts=await load('anatomy-'+body,true)
  const lines=backbone('anatomy-'+body,parts)
  const outlet=lines.find(b=>b.from==='gut')!.stations[0]
  const scaffold=seedTract()
  const tract=fitTract(body,scaffold,outlet)
  const bowel=gut(tract)
  const pack:OrganPack={source:organSource(body),digest,parts:{},meshes:{}}
  function fit(key:string,id:number){
    const source=male.get(key)!,target=base.get(key)!
    const p=positions(source),q=positions(parts.get(key)!),linked=pairs(source,target)
    const mesh=original(id)
    const anchors=new Map<Vector3,Vector3>()
    for(const [k,i]of linked.entries()){
      if(i<0)continue
      const r=p[i]
      let best:Vector3|undefined,d=.055**2
      for(const a of mesh.points) {
        const e=a.distanceToSquared(r)
        if(e<d){best=a;d=e}
      }
      if(best&&!anchors.has(best))anchors.set(best,q[k].clone().sub(best))
    }
    if(anchors.size<23)throw Error('Insufficient landmarks on '+id)
    mesh.points=mesh.points.map(warp(Array.from(anchors,([ref,shift])=>({ref,shift,d:0,w:0}))))
    const list=pack.parts[key]??=[]
    list.push(id)
    return mesh
  }
  function store(key:string,mesh:Patch,...ducts:Patch[]){
    const position:number[]=[],index:number[]=[]
    for(const {points,faces}of [mesh,...ducts]){
      const n=position.length/3
      for(const p of points)for(const x of p.toArray())position.push(Math.round(x*1e4))
      for(const i of faces)index.push(i+n)
    }
    pack.meshes[key]={position,index,...ducts.length?{duct:mesh.points.length}:{}}
    const faces=facets(mesh),b=barrier(key,faces)
    const n=new Vector3()
    const volume=faces.reduce((v,t)=>v+t.a.dot(n.crossVectors(t.b,t.c)),0)/6000
    if(!(volume>0))throw Error('Invalid volume on '+key)
    for(const w of [...bowel,...placed])if(faces.some(t=>w.box.intersectsTriangle(t)&&w.hull.intersects(t)))
      throw Error(body+' '+key+' crosses '+w.key)
    for(const part of [mesh,...ducts]){
      const tri=facets(part)
      if(tri.some(surface(tri).intersects))throw Error('Self-intersection in '+body+' '+key)
    }
    console.log(body,key,index.length/3,'faces',volume.toFixed(1),'mL geometry')
    placed.push(b)
  }
  const placed=['diaphragm','spine_thoracic','iliopsoas_r','iliopsoas_l','liver'].map(key=>{
    const mesh=parts.get(key)!
    registerFrame(body,key,mesh.geometry,mesh.matrixWorld)
    return barrier(key,triangles(mesh))
  })
  const nerve=new Mesh(fascicles(body))
  placed.push(barrier('nerve',triangles(nerve)))
  const biliary=fit('gallbladder',2817)
  const main=fit('gallbladder',3079),cystic=fit('gallbladder',3080)
  gland(biliary,[],[...main.points,...cystic.points],placed)
  store('gallbladder',biliary,main,cystic)
  for(const [key,id]of [['kidney_l',3145],['kidney_r',3147],['spleen',2561]] as const){
    const mesh=fit(key,id)
    if(key.startsWith('kidney')){
      const side=key.endsWith('_l')?1:-1
      for(const p of mesh.points){
        const u=Math.min(1,Math.max(0,((female?1074:1135)-p.y+(side===1?6:-5))/55))
        p.x+=u*side*(female?3.5:6.5)
        p.z+=u*(female?2.1:3.5)
        if(female&&side<0){
          const tip=Math.exp(-.5*(((p.x-u*side*3.5+27)/16)**2+((p.y-1029)/13)**2))
          p.x-=9*tip
          p.z+=1.2*tip
        }
      }
    }
    if(key==='spleen')refine(mesh)
    gland(mesh,[],[],[...bowel,...placed])
    store(key,mesh)
  }
  for(const [key,id]of [['adrenal_l',3129],['adrenal_r',3130]] as const){
    const mesh=fit(key,id)
    if(key==='adrenal_l')for(const p of mesh.points){
      const origin=female?23:33,centre=female?-14:-24
      const x=(p.x-origin)*.94,z=p.z-centre
      p.x=origin+x*Math.cos(.48)-z*Math.sin(.48)
      p.z=centre+x*Math.sin(.48)+z*Math.cos(.48)+(female?2.2:2.97)
      p.y+=(female?3:4.26)+.03*x
    }
    gland(mesh,lines,[],[...bowel,...placed])
    store(key,mesh)
  }
  const tissue=fit('pancreas',1895),duct=fit('pancreas',2630)
  for(const p of [...tissue.points,...duct.points]){
    const scale=female?.82:.385
    const a=Math.exp(-.5*(((p.x-(female?15:0))/(female?9.2:13))**2+((p.y-(female?1081:1118))/(female?12:15))**2))
    const b=Math.exp(-.5*(((p.x-(female?-7:-5))/12)**2+((p.y-(female?1087:1135))/13)**2))
    const c=Math.exp(-.5*(((p.x+19)/9)**2+((p.y-1069)/10)**2))
    p.z+=scale*((female?7.7:4.6)*a+(female?4.3:1.9)*b+(female?3.6:0)*c)
    p.y+=scale*(female?2.9:2.6)*a
  }
  gland(tissue,lines,duct.points,[...bowel,...placed])
  store('pancreas',tissue,duct)
  archives.set(organFile(body),gzipSync(JSON.stringify(pack)))
  nerve.geometry.dispose()
  for(const material of [nerve.material].flat())material.dispose()
  for(const {geometry}of tract.surfaces)geometry.dispose()
}
for(const [file,content]of archives)writeFileSync(file,content)
