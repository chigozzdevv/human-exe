import { CatmullRomCurve3,Vector3,type Mesh } from 'three'
import type { VascularModel } from '../flow/routes.ts'
import { bed,type Terminal } from './bed.ts'
import { terminals,type AbdominalWall } from './attachment.ts'

const regions=[
  {upper:'FJ1971',lower:'FJ3511',venous:'FJ3512',side:1},
  {upper:'FJ1936',lower:'FJ3604',venous:'FJ3605',side:-1},
]

function plexus(network:VascularModel,layer:AbdominalWall,wall:Mesh,region:typeof regions[number]){
  const {upper,lower,venous,side}=region
  const [outer,inner]=terminals(network,upper,false,2,1.05).sort((a,b)=>side*(b.center.x-a.center.x))
  const [caudal]=terminals(network,lower,false,1,1.05)
  const [vein]=terminals(network,venous,true,1,1.05)
  const graph=bed(outer)
  const x0=side*Math.max(outer.center.x*side+9,caudal.center.x*side)
  const y0=outer.center.y
  const height=caudal.center.y-y0
  function place(u:number,v:number,d=.54){
    const x=x0+u*side,y=y0+v
    const {inner,outer}=layer(x,y)
    if(!(outer>inner))throw Error('Missing rectus wall at '+[x,y])
    return new Vector3(x,y,inner+(outer-inner)*d)
  }
  function node(p:Vector3,r:number){
    return {p,r,index:graph.add(p,r)}
  }
  type Tip=ReturnType<typeof node>
  function join(a:Tip,b:Tip,bends:Vector3[],narrow=0){
    const line=new CatmullRomCurve3([a.p,...bends,b.p])
    const steps=Math.max(4,Math.ceil(line.getLength()/(narrow?.54:1.1)))
    let previous=a.index
    for(let i=1;i<steps;i++){
      const t=i/steps
      const r=a.r+(b.r-a.r)*t
      const radius=narrow?r+(narrow-r)*Math.sin(Math.PI*t)**.74:r
      const next=graph.add(line.getPointAt(t),radius)
      graph.connect(previous,next)
      previous=next
    }
    graph.connect(previous,b.index)
  }
  const track=(tip:Terminal)=>tip.center.clone().addScaledVector(tip.axis,1.45)
  const tip=(t:Terminal)=>node(t.center,t.radius)
  const lateral=tip(outer),medial=tip(inner)
  const inferior=tip(caudal),returning=tip(vein)
  const a=node(place(2.4,1.8),.132)
  const b=node(place(6.9,-3.4),.128)
  const c=node(place(10.1,9.6),.155)
  const v=node(place(3.65,11.85,.31),.159)
  const lateralX=(outer.center.x-x0)*side
  const medialX=(inner.center.x-x0)*side
  const lowerX=(caudal.center.x-x0)*side
  join(lateral,a,[track(outer),place(lateralX+2.8,-2.1,.79),place(lateralX*.48+2,-.48,.85),place(.1,.51,.8)])
  join(medial,b,[track(inner),place(medialX+1.3,-3.3),place(medialX*.45+1,-5.62,.82),place(-.6,-5.45,.83),place(3.6,-4.48)])
  join(inferior,c,[track(caudal),place(lowerX+3.3,height+2.4,.6),place(9.8,height+.63),place(9.45,13.4)])
  join(returning,v,[track(vein),place(lowerX-.42,height+5.8,.33),place(4.45,height+4.1,.28),place(4.1,height-.54,.36)])
  join(a,b,[place(3.4,-1.82,.55),place(5.42,-2.82,.42)],.062)
  join(b,c,[place(10.8,-1.3),place(11.5,2.6),place(10.6,6.2,.68)],.064)
  const collecting=node(place(5.2,6.4,.4),.114)
  const sidearm=node(place(8.48,3.3,.44),.104)
  join(a,v,[place(.2,4.39),place(.9,7.57,.47),place(.64,9.45,.62)],.048)
  join(a,collecting,[place(3.55,3.96,.41),place(3.28,5.83,.62)],.047)
  join(b,sidearm,[place(8.4,-1.17),place(7.52,1.49,.42)],.041)
  join(b,collecting,[place(6.39,-1.15,.36),place(5.1,2.5,.58),place(5.66,4.07)],.046)
  join(c,sidearm,[place(8.92,7.88),place(9.13,5.38,.31)],.044)
  join(c,v,[place(8.1,11.61,.59),place(6.72,11.16,.49)],.052)
  join(sidearm,collecting,[place(7.14,4.4,.57),place(6.66,5.98)])
  join(collecting,v,[place(5.31,8.25,.49),place(4.1,9.94,.42)])
  return graph.build(lateral.index,[{node:returning.index,site:vein}],wall.material,[
    {node:medial.index,site:inner},{node:inferior.index,site:caudal},
  ])
}

export function epigastricBeds(network:VascularModel,layer:AbdominalWall,wall:Mesh){
  return regions.map(region=>plexus(network,layer,wall,region))
}
