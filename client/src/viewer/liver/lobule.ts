
import { CatmullRomCurve3,Matrix4,Vector3 } from 'three'
import site from '../../../../data/parameters/lobule.json' with {type:'json'}
import { edgeIndex,type Transport } from '../../simulation/transport.ts'
import { local,type Concentrations } from '../../simulation/regional.ts'
import type { Medicine } from '../../simulation/medicine/index.ts'
import { column,type VascularModel } from '../flow/routes.ts'
import { scatter } from '../flow/particles.ts'

const portal=edgeIndex('portal','liver')
const artery=edgeIndex('abdomen','liver')
const bed=edgeIndex('liver','hepatic')
const vein=edgeIndex('hepatic','ivc')
export const micron=1e-6
const point=(x=0,y=0,z=0)=>new Vector3(x,y,z)

export function landmark(model:VascularModel) {
  return point().fromArray(site[model.body].centreMm).multiplyScalar(.001)
}

export function liverUnit(model:VascularModel) {
  const branch=model.branches[bed]
  const {flow:through}=branch
  const inputs=[portal,artery].map(i=>model.branches[i])
  if(inputs[0].flow+inputs[1].flow!==through||through!==model.branches[vein].flow)
    throw RangeError('Liver perfusion mismatch')
  const origin=landmark(model)
  const {yaw}=site[model.body]
  const world=new Matrix4().makeRotationY(yaw).scale(point(-micron,-micron,micron)).setPosition(origin)
  const local=world.clone().invert()
  const entry=point(-101,-1,0),exit=point(101,1,-1)
  const links:{a:Vector3,b:Vector3,r:number,end:number}[]=[]
  function channel(coords:Vector3[],r:number,flow:number,code:number) {
    const curve=new CatmullRomCurve3(coords)
    const points=curve.getSpacedPoints(coords.length*3)
    points[0]=coords[0]
    points[points.length-1]=coords[coords.length-1]
    const stations=points.map((p,i)=>({p,radius:r*(.94+.12*scatter(i+code*86))}))
    const line=column(stations)
    for(let i=1;i<stations.length;i++){
      const {p,radius}=stations[i],prev=stations[i-1]
      links.push({a:prev.p,b:p,r:prev.radius,end:radius})
    }
    return {flow,...line,transit:line.volumeMl/flow}
  }
  const supply=[
    channel([point(-176,-26,5),point(-151,-19,-5),point(-126,-16,-4),entry],10.3,inputs[0].flow,0),
    channel([point(-172,26,-5),point(-144,23,0),point(-121,10,3),entry],6,inputs[1].flow,1),
  ]
  const returnVein=channel([exit,point(129,5,-3),point(156,-6,-1),point(184,-8,7)],12,through,2)
  const weights=[.178,.206,.23,.19,.196]
  const rows=weights.map((share,i)=>{
    const y=i-2
    const stations=Array.from({length:11},(_,j)=>{
      const x=(j-5)*15
      const depth=6.7*Math.sin(x/31+i*.91)+2.85*Math.sin(x/17+1.36*i)
      const arch=10.7*Math.sin(.039*x-.64)+.118*x
      const wave=3.42*Math.sin(.083*x+i*1.63)+2.1*scatter(i*12+j)
      return point(x,30.6*y*(1-.16*(x/75)**2)+wave+arch,depth)
    })
    return channel([entry,point(-87.8,y*16-6,-y*3),...stations,point(87.8,y*13.5+4,y*4),exit],
      Math.sqrt(share)*12.7,share*through,i+3)
  })
  // The visual cycle preserves volume-to-flow transit ratios across branches.
  const scale=4.1/(supply[0].transit+rows[2].transit+returnVein.transit)
  for(const route of [...supply,...rows,returnVein])route.transit*=scale
  return {origin,yaw,world,local,through,links,supply,rows,returnVein}
}

export type Lobule=ReturnType<typeof liverUnit>
export type LiverField=Concentrations&{formation:number,microscope?:boolean}
export function liverSample(source:Transport|Medicine|LiverField) {
  const blood='field'in source&&source.field?source.field:source
  const pair=(i:number,t:number)=>{
    const {parent,product}=local(blood,i,t)
    return [parent,product]
  }
  const formation='at' in source?source.strength.conversion:'formation' in source?source.formation:source.balance?.formation??source.rate/60
  return {incoming:[pair(portal,1),pair(artery,1)],mixed:pair(bed,.5),outgoing:pair(vein,0),formation:formation??0}
}

export function route(model:Lobule,inlet:number,lane:number) {
  const supply=model.supply[inlet],row=model.rows[lane],outlet=model.returnVein
  const entry=supply.transit,exit=entry+row.transit,duration=exit+outlet.transit
  function travel(seconds:number,v:Vector3) {
    const t=seconds%duration
    if(t<entry)return supply.sample(t/entry,v)
    if(t<exit)return row.sample((t-entry)/row.transit,v)
    return outlet.sample((t-exit)/outlet.transit,v)
  }
  return {entry,exit,duration,travel,share:supply.flow*row.flow/model.through**2}
}
