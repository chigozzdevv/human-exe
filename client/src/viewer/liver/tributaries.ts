import {CatmullRomCurve3,Triangle,Vector3,type BufferGeometry} from 'three'
import {edgeIndex} from '../../simulation/transport.ts'
import reference from '../../../../data/parameters/lobule.json' with {type:'json'}
import {cuff,geometry,meshData,rings,trim,type Surface} from '../flow/collar.ts'
import {envelope} from '../flow/envelope.ts'
import {joinWalls} from '../flow/seam.ts'
import type {VascularModel} from '../flow/routes.ts'
import type {Lobule} from './lobule.ts'

const channels=[
  {name:reference.portal,edge:edgeIndex('portal','liver'),radius:58},
  {name:reference.artery,edge:edgeIndex('abdomen','liver'),radius:34},
  {name:reference.vein,edge:edgeIndex('hepatic','ivc'),radius:72},
]

function attachment(g:BufferGeometry){
  const {points,index}=meshData(g)
  const triangle=new Triangle(),zero=new Vector3(),test=new Vector3(),wall=new Vector3()
  let depth=Infinity
  for(let k=0;k<index.length;k+=3){
    triangle.set(points[index[k]],points[index[k+1]],points[index[k+2]])
    triangle.closestPointToPoint(zero,test)
    const r=test.length()
    if(r<depth){wall.copy(test);depth=r}
  }
  if(!(depth>770&&depth<4300))throw RangeError('Hepatic registration outside tissue')
  return wall
}

function feeder(lobule:Lobule,i:number,end:Vector3){
  const entering=i<2
  const path=entering?lobule.supply[i]:lobule.returnVein
  const start=path.stations.at(entering?0:-1)!
  const dir=entering?-1:1
  const turn=i===0?-1:1
  const middle=start.p.clone().add(new Vector3(116*dir,turn*49,i===0?-54:53))
  const corner=middle.clone().lerp(end,.38).add(new Vector3(54*dir,turn*37,42*turn))
  const route=new CatmullRomCurve3([start.p,start.p.clone().add(new Vector3(48*dir,0,0)),
    middle,corner,end.clone().multiplyScalar(.79),end])
  route.arcLengthDivisions=620
  const length=route.getLength()
  const outward=end.clone().normalize()
  const point=(d:number,p:Vector3)=>d>length?p.copy(end).addScaledVector(outward,d-length):route.getPointAt(d/length,p)
  const radius=(d:number)=>start.radius+(channels[i].radius-start.radius)*Math.min(1,d/length)**1.48
  const tangent=new Vector3(),a=new Vector3(0,1,0),b=new Vector3(),p=new Vector3()
  const output:Surface={points:[],index:[]}
  let last:number[]=[]
  for(let j=0;j<=109;j++){
    const d=j===109?length+120:9+(length-9)*(j/108)**1.48
    point(d,p)
    tangent.subVectors(point(d+1,b),point(d-1,tangent)).normalize()
    a.addScaledVector(tangent,-a.dot(tangent)).normalize()
    b.crossVectors(tangent,a)
    const row=Array.from({length:21},(_,k)=>{
      const angle=k*Math.PI*2/21,r=radius(d)
      return output.points.push(p.clone().addScaledVector(a,r*Math.cos(angle)).addScaledVector(b,r*Math.sin(angle)))-1
    })
    if(j)for(let k=0;k<row.length;k++){
      const l=(k+1)%row.length
      output.index.push(last[k],last[l],row[k],row[k],last[l],row[l])
    }
    last=row
  }
  const segment=geometry(output)
  function sample(t:number,p:Vector3) {
    const d=(entering?1-t:t)*length
    point(d,p)
    return radius(d)
  }
  return {start:start.p,sample,length,entering,segment}
}

function closest(data:Surface,at:Vector3,loops:number[][]){
  let gap=Infinity,match:number[]|undefined
  for(const hole of loops){
    const distance=data.points[hole[0]].distanceToSquared(at)
    if(distance<gap){gap=distance;match=hole}
  }
  if(!match||gap>400)throw Error('Unmatched hepatic opening')
  return match
}

export function conduit(lobule:Lobule,vessels:VascularModel){
  if(!vessels.arbor)throw Error('Missing intrahepatic branches')
  const tree=vessels.arbor
  const core=envelope(lobule.links,1.47)
  const [portal,artery]=lobule.supply.map(line=>line.stations[0].p)
  const outlet=lobule.returnVein.stations.at(-1)!.p
  const body=trim(meshData(core),p=>Math.min(outlet.x-.02-p.x,p.x-(p.y>0?artery:portal).x-.02))
  core.dispose()
  const gates=rings(body)
  if(gates.length!==3)throw Error('Incomplete sinusoidal return')
  const passages=channels.map(({name,edge},i)=>{
    const {mesh,record,link}=tree.patch(name,edge,lobule.local)
    const end=attachment(mesh)
    const {segment,...route}=feeder(lobule,i,end)
    const {tube,wall}=joinWalls(mesh,segment,false)
    mesh.dispose()
    segment.dispose()
    const part=meshData(tube)
    const seams=rings(part)
    if(seams.length!==2)throw Error('Unexpected number of hepatic junctions')
    const stem=closest(part,route.start,seams)
    const rim=seams.find(s=>s!==stem)!.map(k=>part.points[k])
    const offset=body.points.length
    body.points.push(...part.points)
    for(const index of part.index)body.index.push(index+offset)
    cuff(body,closest(body,route.start,gates).reverse(),stem.map(k=>k+offset))
    tube.dispose()
    return {record,link,wall,end,rim,...route}
  })
  const surface=geometry(body)
  return {passages,surface}
}
