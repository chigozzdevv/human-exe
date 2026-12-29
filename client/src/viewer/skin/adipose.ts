import { SphereGeometry,Vector3 } from 'three'
import { concentrationUnit } from '../../simulation/molecular/solution.ts'
import type { Observation } from '../../simulation/activity.ts'
import type { Surface } from '../../simulation/surface.ts'
import { ease,approach,type Framing } from '../atlas/journey.ts'
import { attenuation,density,scatter,seed,suspension } from '../flow/particles.ts'
import { point,type Slide } from '../micro/slide.ts'
import { depotCenter,depotRadii,depotRipple } from './depot.ts'
import { vesselClearance,type Seam } from './clearance.ts'
import type { Skin } from './fit.ts'
import type { circulation } from './plexus.ts'

type Bed=Pick<ReturnType<typeof circulation>,'network'|'transport'>
type Cell={center:Vector3,radius:number}
type Field=ReturnType<typeof adiposeSite>

export function adiposeView(data?:Observation,focus?:number):Surface|undefined{
  const visit=data?.visit
  if(focus==null&&visit?.site!=='adipose')return data?.surface
  const reading=data?.exposure
  const intensity=(role:'plasma'|'fat')=>reading&&concentrationUnit(reading.labels[role]?.unit??'')?
    reading.strength[role]??undefined:undefined
  return {kind:'adipose',phase:focus==null?visit!.phase:.5*focus,inspect:focus==null&&visit?.locked,
    concentration:intensity('plasma'),interstitial:intensity('fat')}
}

export function adiposeSite({network,transport}:Bed,seams:Seam[]){
  const paths=transport.paths.filter(s=>network.branches.includes(s.path))
  const branch=paths.reduce((a,b)=>a.path.getPointAt(.5).z>b.path.getPointAt(.5).z?a:b)
  const center=branch.path.getPointAt(.5)
  const tangent=branch.path.getTangentAt(.5)
  const axis=new Vector3(0,0,1).cross(tangent).normalize()
  const radius=branch.width(.5)
  const pocket=center.clone().addScaledVector(axis,radius+2.31)
  const clearance=vesselClearance(transport.paths,seams,75)
  const channels=new Set(paths.map(path=>transport.paths.indexOf(path)+2))
  return {branch,center,tangent,axis,radius,pocket,paths,clearance,channels}
}

export function adiposePose(base:Framing,aspect:number,region:Skin,field:Field,phase:number,immersion=0){
  const cover=1/Math.min(1,aspect**.73)
  const facing=Math.atan2(region.x.x,region.x.z)-Math.PI/2
  const enter=ease(phase,.012,.361)*(1-ease(phase,.63,.989))
  const detail=ease(phase,.259,.492)*(1-ease(phase,.516,.747))
  const wall=approach(base,region.local(-1820,0),.0041*cover,enter,facing+.226,.061)
  const branch=approach(wall,field.center.clone().applyMatrix4(region.frame),.000242*cover,detail,facing+.048,-.042)
  return approach(branch,field.pocket.clone().applyMatrix4(region.frame),.0000062*cover,immersion,facing,.021)
}

export function adipocytes(field:Field){
  const cells:Cell[]=[]
  const bins=new Map<number,Cell[]>()
  const envelope=depotRadii.clone().multiplyScalar(1+depotRipple)
  const shortest=Math.min(...envelope.toArray())
  const {center,branch,pocket,clearance}=field
  const p=point()
  function place(c:Vector3,limit:number){
    const gap=p.copy(c).sub(depotCenter).divide(envelope).length()-1
    let radius=Math.min(limit,c.distanceTo(pocket)-2.1,shortest*gap)
    if(radius<18)return
    const index=Math.floor(c.x/164)+Math.floor(c.y/164)*64
    for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++){
      const near=bins.get(index+x+y*64)
      if(!near)continue
      for(const other of near){
        radius=Math.min(radius,c.distanceTo(other.center)-other.radius-1.8)
        if(radius<18)return
      }
    }
    radius=Math.min(radius,clearance(c)-1.73)
    if(radius<18)return
    const cell={center:c,radius}
    if(!bins.has(index))bins.set(index,[])
    bins.get(index)!.push(cell)
    cells.push(cell)
  }
  for(const sign of [-1,1])for(const i of [0,-1,1,-2,2,-3,3]){
    const t=.5+i*.055
    const point=branch.path.getPointAt(t)
    const axis=new Vector3(0,0,sign).cross(branch.path.getTangentAt(t)).normalize()
    const r=29+8*scatter(i+8*sign+30)
    point.addScaledVector(axis,branch.width(t)+r+4.1)
    point.z+=24+6*scatter(i+11)
    place(point,r)
  }
  for(let layer=0;layer<2;layer++)for(let j=-35;j<=35;j++)for(let i=0;i<25;i++){
    const k=25*(j+35)+i+1775*layer
    const x=-2300-104*i+47*(j%2)+37*(scatter(k+101)-.5)
    const y=92*j+54*(layer-.5)+49*(scatter(k+91)-.5)
    const distance=Math.hypot(x-center.x,y-center.y)
    const z=218-224*layer+112*(scatter(k+82)-.5)-132*(1-ease(distance,65,640))
    place(point(x,y,z),44+23*scatter(k+102))
  }
  for(let i=0;i<4800;i++){
    const theta=i*2.399963
    const r=555*Math.sqrt(scatter(i+49))
    const c=point(center.x+r*Math.cos(theta),center.y+r*Math.sin(theta),center.z-555*scatter(i+87)-r*.22)
    place(c,24+21*scatter(i+11))
  }
  return cells
}

export function interstitialSites(field:Field,cells:Cell[]){
  const points:Vector3[]=[]
  const near=cells.filter(c=>c.center.distanceTo(field.center)<380)
  const {branch}=field
  const axis=point(),tangent=point()
  for(let i=0;i<160;i++){
    const t=.5+.28*(scatter(13+i)-.5)
    const c=branch.path.getPointAt(t)
    branch.path.getTangentAt(t,tangent)
    axis.set(0,0,1).cross(tangent).normalize().applyAxisAngle(tangent,i*2.399963)
    c.addScaledVector(axis,branch.width(t)+2.7+9*scatter(191+i))
    if(field.clearance(c)<1.6||near.some(b=>c.distanceTo(b.center)<b.radius+1.6))continue
    points.push(c)
  }
  return points
}

export function adiposeLayer(s:Slide,field:Field){
  const sites=adipocytes(field)
  const envelope=s.membrane(0xf4b576,.23,.58,.16,{
    color:`
      float coat=fleck(P*.46+.36*b);
      color*=.74+.26*coat+.28*rim;
      color+=vec3(.41,.21,.076)*gleam;
    `,
    opacity:'opacity*(.22+.63*rim+.18*b)',
  })
  const lipid=s.membrane(0xe8a249,.12,1,.046,{
    color:`
      float glint=pow(.45+.55*gleam,3.);
      color*=.82+.32*light+.28*rim;
      color+=vec3(.38,.173,.031)*glint;
    `,
  })
  const close=sites.filter(({center})=>center.distanceTo(field.center)<290)
  const layer=s.group(sites.length-close.length,s.membrane(0xc9894c,.162,1,.074),new SphereGeometry(1,11,8))
  const rims=s.group(sites.length-close.length,s.membrane(0x905371,.196,1,.14),new SphereGeometry(1,7,5))
  const shells=s.group(close.length,envelope,new SphereGeometry(1,34,24))
  const oil=s.group(close.length,lipid,new SphereGeometry(1,32,22))
  const nuclei=s.group(close.length,s.membrane(0x905371,.37,1,.71))
  shells.mesh.renderOrder=2
  const direction=point(),p=point()
  for(const [i,{center,radius:r}] of sites.entries()){
    direction.setFromSphericalCoords(1,Math.acos(1.68*(seed(i+21)-.5)),Math.PI*(scatter(i+71)-.5))
    p.copy(center)
    if(center.distanceTo(field.center)>=290){
      layer.add(p.x,p.y,p.z,r)
      p.addScaledVector(direction,.951*r)
      rims.add(p.x,p.y,p.z,.186*r,.076*r,.135*r,Math.asin(direction.z),0,Math.atan2(-direction.x,direction.y))
      continue
    }
    shells.add(p.x,p.y,p.z,r)
    p.addScaledVector(direction,-.058*r)
    oil.add(p.x,p.y,p.z,.897*r)
    p.copy(center).addScaledVector(direction,.91*r)
    nuclei.add(p.x,p.y,p.z,.22*r,.061*r,.14*r,Math.asin(direction.z),0,Math.atan2(-direction.x,direction.y))
  }
  const fluid=interstitialSites(field,sites)
  const dye=suspension(fluid.length)
  s.scene.add(dye.points)
  function draw(v:Surface,time:number,height:number,ratio:number){
    const level=v.kind==='adipose'?attenuation(v.interstitial??0):0
    dye.begin(height,ratio,0,5)
    if(level>0)for(let i=0;i<fluid.length;i++){
      const a=time*(.61+scatter(i))+2.399963*i
      p.copy(fluid[i])
      p.x+=.42*Math.cos(2*a)
      p.y+=.51*Math.sin(a)
      p.z+=.37*Math.sin(1.24*a)
      dye.add(p,1.3,density(level,i)*.85)
    }
    dye.end()
  }
  return {sites,draw,dispose:dye.dispose}
}
