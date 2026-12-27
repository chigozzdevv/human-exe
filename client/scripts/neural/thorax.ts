import { gastricTerminals } from '../../src/viewer/neural/attachment.ts'
import { Vector3 } from 'three'
import type { Anatomy } from '../../src/viewer/atlas/assets.ts'
import type { Chest } from '../../src/viewer/chest/fit.ts'
import type { fitTract } from '../../src/viewer/gut/fit.ts'
import { surface, triangles } from '../alignment/surface.ts'
import type { Network } from './network.ts'

export function thorax(net:Network,a:Anatomy,airways:Chest['airways'],tract:ReturnType<typeof fitTract>,airwayWall:ReturnType<typeof surface>){
  const {anchor,root,canal,cable}=net
  const f=canal.body==='female'
  const diaphragm=surface(triangles(a.parts.get('diaphragm')!))
  const brainstem=surface(triangles(a.parts.get('brainstem')!))
  const heart=surface(triangles(a.parts.get('heart')!))
  const seat=(key:number,wall:typeof heart,v:Vector3,r:number,source?:Vector3)=>{
    const p=new Vector3(),q=new Vector3(),n=new Vector3(),direction=new Vector3()
    for(let i=0;i<180;i++){
      const d=.13*i
      q.copy(v).addScaledVector(n.set(Math.sin(i*2.4),Math.cos(i*2.4),Math.cos(i*.91)),d)
      wall.nearest(q,p,n)
      if(!source){
        if(net.room.gap(p,r)>=r&&!net.room.blocked(p))return anchor(key,p,r)
        continue
      }
      direction.subVectors(source,p).normalize()
      if(n.dot(direction)<0)n.negate()
      q.copy(p).addScaledVector(n,r+.57)
      if(net.room.gap(q,r)>=r&&!net.room.blocked(q)){
        net.dock(key,q,p,r)
        return p
      }
    }
    throw Error('No free attachment '+key)
  }
  const origin=f?1267:1368
  const gullet=(t:number)=>tract.swallow.getPointAt(t).multiplyScalar(1000)
  const junction=gullet(.743)
  anchor(486,junction.clone().add(new Vector3(15,0,-2)),1.47)
  for(const sign of [1,-1]) {
    const left=sign===1
    const side=left?'left':'right'
    const p=(x:number,y:number,z:number)=>new Vector3(sign*x,origin+y,z)
    const join=left?648:643
    root('C3',sign,left?[1,10,11,9,8,12]:[1,3,4,2,6,5],'phrenic')
    root('C4',sign,left?[14,16,17,18]:[14,19,20,21],'phrenic')
    root('C5',sign,left?[23,29,30,28]:[23,27,25,24],'phrenic')
    anchor(join,p(37,99,-18))
    for(const [i,key] of (left?[12,18,28]:[5,21,24]).entries())
      cable('phrenic',sign,[key,join],.77,[p(37+i*2,122-8*i,-27+2*i)])
    const target=left?644:638
    const landing=p(left?60:62,-42,left?27:f?29:21)
    const drop=diaphragm.distance(landing,new Vector3(0,-1,0))
    if(!Number.isFinite(drop))throw Error('Missing phrenic target')
    landing.y-=drop
    net.dock(target,landing.clone().add(new Vector3(0,1.82,0)),landing,1.14)
    const bend=f?0:11
    cable('phrenic',sign,left?[join,647,646,645,target]:[join,642,640,641,target],1.02,[
      p(38,52,6+bend),p(32,4,21+bend),p(left?56:39,-37,53+bend),
      p(left?64:46,-66,39+bend),landing.clone().add(new Vector3(0,20,7)),
    ],.06)
    const medulla=left?534:485
    seat(medulla,brainstem,canal.center(canal.top-6).add(new Vector3(sign*7,0,1)),1.16)
    const cardiac=left?523:478,posterior=left?524:479
    anchor(cardiac,p(21,38,-4),1.51)
    anchor(posterior,p(18,26,-8),1.51)
    cable('vagus',sign,left?[534,516,517,518,519,521,529,520,528,526,525,523]:
      [485,466,467,468,469,470,471,477,473,472,474,475,478],1.14,[
      p(12,195,f?-32:-43),p(21,172,-23),p(21,142,-9),p(23,98,0),p(20,70,-3),
    ])
    cable('vagus',sign,[cardiac,posterior],1.1,[])
    const branches=left?[530,531,532,533]:[480,481,482,483,484]
    const supply=left?[604,609,610,611]:[603,605,606,607,608]
    const tree=airways.filter(path=>path.side===side)
    let previous=posterior
    for(const [i,key]of branches.entries()){
      const y=i*9.6
      anchor(key,p(22-i*1.65,7-y,-31-4*Math.sin(i)),1.37)
      cable('vagus',sign,i===0?[previous,left?522:476,key]:[previous,key],1.04,[])
      const airway=tree[(left?[2,1,4,3]:[0,2,6,5,1])[i]]
      const terminal=airway.path.getPointAt(1-.006/airway.path.getLength()).multiplyScalar(1000)
      const hit=seat(supply[i],airwayWall,terminal,.88,p(34,5-y,-33))
      cable('pulmonary',sign,[key,supply[i]],.65,[p(34,5-y,-33),p(39,8-y,-24).lerp(hit,.42)])
      previous=key
    }
    cable('vagus',sign,left?[previous,527,486]:[previous,486],.96,[p(16,-40,-40),p(9,-49,-42)])
    for(const [i,end]of (left?[547,549]:[501,548]).entries()){
      const start=i?posterior:cardiac
      const proximal=net.nodes.get(start)!
      const towards=p(i?33:27,i?-43:-30,i?-8:35)
      const attach=seat(end,heart,towards.lerp(proximal,.36),.91,proximal)
      cable('cardiac',sign,[start,end],.61,[proximal.clone().lerp(attach,.42)])
    }
    const gastric=left?580:581
    const id=left?gastricTerminals.anterior:gastricTerminals.posterior
    const site=new Vector3().fromBufferAttribute(tract.positions,id).multiplyScalar(1000)
    const normal=new Vector3().fromBufferAttribute(tract.surfaces[1].geometry.attributes.normal,id)
    net.dock(gastric,site.clone().addScaledVector(normal,1.51),site,.79)
    cable('gastric',sign,left?[486,571,572,574,573,579,580]:[486,575,576,578,577,582,581],.69,[
      gullet(.794).add(new Vector3(5,0,sign*12)),gullet(.851).add(new Vector3(3,0,sign*10)),
      gullet(.902).add(new Vector3(2,0,sign*10)),gullet(.945).add(new Vector3(2,0,sign*10)),
      site.clone().addScaledVector(normal,6),
    ],.045)
  }
}
