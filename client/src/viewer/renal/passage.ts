import type {WebGLRenderer} from 'three'
import type {Transport} from '../../simulation/transport.ts'
import type {Balance} from '../../simulation/oral.ts'
import {ease} from '../atlas/journey.ts'
import {point,type Slide} from '../micro/slide.ts'
import {fraction,particles,scatter,seed} from '../flow/particles.ts'
import {erythrocyte} from '../flow/erythrocyte.ts'
import {amount,renalTracer} from './drainage.ts'
import {reach,type Site} from './site.ts'
import type {Nephron} from './paths.ts'

export type RenalFlow=Transport|{
  levels:Float32Array
  products?:Float32Array
  strength:Record<string,number>
}

export function returnShare(f?:Pick<Balance,'returned'|'drainage'>) {
  const total=f?f.returned+f.drainage:0
  return total>0?f!.returned/total:0
}

export function productReturnShare(flow:Transport) {
  const amount=flow.field?.renal.reduce((total,r)=>total+r.tubule.product,0)??0
  return amount>0 ? Math.min(1,(flow.balance?.productReturn??0)/(2*amount)):0
}

export function passage(s:Slide,model:Nephron){
  const {paths,openings,exchanges}=model
  const start=paths[0].start
  const cap=start+232
  const outlet=cap+paths[0].endStem-paths[0].endLoop
  const reunion=outlet+133
  const length=reunion+paths[0].length-paths[0].reunion
  const count=Math.floor(length/3.62)
  const margin=Math.floor(reach*count/length)
  const capacity=count+2*margin
  const red=s.group(capacity,s.membrane(0xbd1123,.074,1,.8),erythrocyte(16))
  const markers=particles(capacity+3*openings.length)
  s.scene.add(markers.points)
  const weights:number[]=[]
  let sum=0
  for(const path of paths)weights.push(sum+=path.share)
  function lane(ordinal:number){
    const t=seed(11*ordinal+1)*sum
    return paths[weights.findIndex(w=>w>t)]??paths.at(-1)!
  }
  function place(q:number,index:number,p:ReturnType<typeof point>,site?:Site){
    if(site&&q<0)return site.extend('inlet',-q,p)
    if(site&&q>length)return site.extend('outlet',q-length,p)
    const path=lane(index)
    const distance=q<=start?q:q<=cap?start+(q-start)*(path.endLoop-start)/(cap-start):
      q<=outlet?path.endLoop+q-cap:q<=reunion?
        path.endStem+(q-outlet)*(path.reunion-path.endStem)/(reunion-outlet):path.reunion+q-reunion
    return path.blood(distance,p)
  }
  const p=point()
  function draw(renderer:WebGLRenderer,fluid:RenalFlow,clock:number,site?:Site){
    const section='strength' in fluid?undefined:fluid.field?.renal[1].tubule
    const recovery='strength' in fluid?0:returnShare(fluid.balance)
    const productRecovery='strength' in fluid?0:productReturnShare(fluid)
    const products='strength' in fluid?fluid.products:fluid.field?.products
    const peripheral=site?margin:0
    const floor=site?3*(1-ease(s.range.value,210,690)):3
    markers.begin(renderer.domElement.height,renderer.getPixelRatio(),floor,19)
    red.reset()
    const time=clock*71*count/length
    for(let i=-peripheral;i<count+peripheral;i++){
      const id=Math.floor(time)-i
      const q=(fraction(time)+i)/count*length
      place(q,id,p,site)
      red.add(p.x,p.y,p.z,.232,.205,.226,.61*clock+id,.87*id,id+.49*Math.cos(id+clock))
      const d=q+.45*length/count
      if(!site&&d>length)continue
      place(d,id,p,site)
      const {weight,violet}=renalTracer('l',fluid.levels,products,ease(d,start,cap),id)
      markers.add(p,1.03,weight*.66,violet)
    }
    for(let i=0;i<openings.length*3;i++){
      const {weight,violet}=section?amount(section,i,154):
        {weight:'strength' in fluid?Math.sqrt(fluid.strength.filtration??0):0,violet:1}
      if(!weight)continue
      const limit=site?1.48:1
      const t=fraction((seed(i+89)+clock*(.284+.118*scatter(i*5)))/limit)*limit
      const reabsorb=scatter(i+2001)<(violet===0?recovery:productRecovery)
      const exchange=exchanges[(i*19)%exchanges.length]
      if(site&&t>1)site.extend(reabsorb?'outlet':'tubule',(t-1)*(reabsorb?194:208),p)
      else if(reabsorb)exchange.sample(i,t,p)
      else model.filtration(i,t,p)
      if(t>.481) {
        const tExit=reabsorb?exchange.start:.976
        const r=1.83*Math.sqrt(scatter(i+732))*ease(t,.481,.533)*(1-ease(t,tExit-.056,tExit))
        const phi=i*2.39+.61*clock
        p.y+=r*Math.sin(phi)
        p.z+=r*Math.cos(phi)
      }
      const alpha=weight*ease(t,0,.065)*(1-ease(t,limit-.047,limit))
      const crossing=reabsorb?ease(t,exchange.start,exchange.start+.031)*(1-ease(t,exchange.start+.086,exchange.start+.13)):0
      markers.add(p,1.32-.37*ease(t,.42,.68),alpha*(.57+.31*scatter(i*7)+.31*crossing),violet)
    }
    markers.end()
  }
  return {draw,dispose:markers.dispose,red,markers,count,length,place}
}
