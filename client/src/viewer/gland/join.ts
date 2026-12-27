import { CatmullRomCurve3,Matrix4,Triangle,Vector3,type BufferGeometry } from 'three'
import config from '../../../../data/parameters/gland.json' with {type:'json'}
import type { VascularModel } from '../flow/routes.ts'
import { cuff,geometry,meshData,rings,trim,type Surface } from '../flow/collar.ts'
import { envelope } from '../flow/envelope.ts'
import { joinWalls } from '../flow/seam.ts'
import { ease } from '../atlas/journey.ts'
import type { Corpus } from './site.ts'
import type { Bed } from './vessels.ts'

function contact(g:BufferGeometry,reference:number[]){
  const origin=new Vector3().fromArray(reference)
  const face=new Triangle(),end=new Vector3(),normal=new Vector3(),q=new Vector3()
  const {points,index}=meshData(g)
  let nearest=Infinity
  for(let i=0;i<index.length;i+=3){
    face.set(points[index[i]],points[index[i+1]],points[index[i+2]])
    const r=face.closestPointToPoint(origin,q).distanceToSquared(origin)
    if(r>=nearest)continue
    nearest=r
    end.copy(q)
    face.getNormal(normal)
  }
  if(normal.dot(q.subVectors(origin,end))<=0)throw Error('Gastric landmark inside a vessel')
  return {end,normal}
}

function feeder(start:Vector3,role:number,wall:BufferGeometry,reference:number[]){
  const {end,normal}=contact(wall,reference)
  const side=role?1:-1
  const path=new CatmullRomCurve3([
    start,start.clone().add(new Vector3(0,-85,0)),new Vector3(side*178,-1120,side*55),
    new Vector3(side*370,-1560,side*140),new Vector3(side*555,-2380,side*387),
    end.clone().multiplyScalar(.52).add(new Vector3(side*682,0,side*369)),
    end.clone().addScaledVector(normal,Math.min(2200,-end.y*.14)),end,
  ])
  path.arcLengthDivisions=660
  const length=path.getLength(),base=role?14.15:12.1,outer=role?128:104
  const at=(d:number,p:Vector3)=>d>length?p.copy(end).addScaledVector(normal,length-d):path.getPointAt(d/length,p)
  const radius=(d:number)=>base+(outer-base)*Math.min(1,d/length)**1.23
  const p=new Vector3(),t=new Vector3(),a=new Vector3(1,0,0),b=new Vector3()
  const skin:Surface={points:[],index:[]}
  const sides=21
  for(let i=0;i<=148;i++){
    const d=i===148?length+215:8+(.994*length-8)*(i/147)**1.43
    at(d,p)
    t.subVectors(at(d+1,b),at(d-1,t)).normalize()
    a.addScaledVector(t,-a.dot(t)).normalize()
    b.crossVectors(t,a)
    const first=skin.points.length
    for(let j=0;j<sides;j++){
      const angle=j*2*Math.PI/sides,r=radius(d)
      skin.points.push(p.clone().addScaledVector(a,Math.cos(angle)*r).addScaledVector(b,Math.sin(angle)*r))
      if(i){
        const h=first+j,l=first+(j+1)%sides
        skin.index.push(h-sides,l-sides,h,h,l-sides,l)
      }
    }
  }
  const feeder=geometry(skin)
  const result=joinWalls(wall,feeder,false)
  feeder.dispose()
  return {...result,length,end,start,path,radius}
}

function mouth(data:Surface,loops:number[][],start:Vector3) {
  const base=loops.find(r=>data.points[r[0]].distanceTo(start)<28)
  if(loops.length!==2||!base)throw Error('Missing gastric capillary opening')
  return base
}

export function supply(unit:Corpus,bed:Bed,net:VascularModel){
  if(!net.arbor)throw Error('Missing gastric circulation')
  const tree=net.arbor
  const rest=unit.world.clone()
  const fixed=new Matrix4()
  const body=envelope(bed.links,2.16)
  const joined=trim(meshData(body),p=>p.y-bed.entry.y-.031)
  body.dispose()
  const ports=rings(joined)
  const first=joined.points.length
  const branches=[config.artery,config.vein].map((id,i)=>{
    const found=tree.byId.find(p=>p.record.id===id)
    if(!found||found.record.vein!==!!i)throw Error('Missing gastric vessel '+id)
    const link=found.link
    const patch=tree.patch(id,link.route,unit.local)
    const {tube,...stem}=feeder(i?bed.exit:bed.entry,i,patch.mesh,config.targetsUm[net.body][i])
    patch.mesh.dispose()
    const data=meshData(tube)
    const seams=rings(data)
    const hole=mouth(data,seams,stem.start)
    const rim=seams.find(v=>v!==hole)!.map(k=>data.points[k])
    const offset=joined.points.length
    joined.points.push(...data.points)
    for(const idx of data.index)joined.index.push(idx+offset)
    cuff(joined,mouth(joined,ports,stem.start).reverse(),hole.map(i=>i+offset))
    tube.dispose()
    return {...stem,rim,link,record:patch.record}
  })
  const vessel=geometry(joined)
  const q=new Vector3()
  function flex(p:Vector3,amount=ease(-p.y,1100,6350)){
    if(amount>0)p.lerp(q.copy(p).applyMatrix4(fixed),amount)
    return p
  }
  function update(){
    fixed.multiplyMatrices(unit.local,rest)
  }
  return {vessel,first,branches,fixed,update,flex}
}
export type Supply=ReturnType<typeof supply>
