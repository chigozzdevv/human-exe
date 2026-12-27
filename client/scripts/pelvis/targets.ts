import { Vector3 } from 'three'
import type { Body } from '#player'
import type { Change,Link } from '../../src/simulation/branches.ts'
import { network } from './config.ts'

export const updates:Change[]=[]
export const channels=network.slice()
const supplies:{input:number,output:number,side:string,bladder:boolean}[]=[]

function set(index:number,row:Link){
  channels[index]=row
  updates.push({index,...row})
}
const add=(index:number,delta:number)=>set(index,{...channels[index],flow:channels[index].flow+delta})
const index=(from:string,to?:string)=>channels.findIndex(e=>e.from===from&&(!to||e.to===to))

function branch(input:number,output:number,side:string,bladder:boolean,rate:number) {
  const name=bladder?'vesical':'gonadal'
  const label=(side==='r'?'Right ':'Left ')+name
  const key=bladder?'Vesical':'Gonad'
  const parent=channels[input],returning=channels[output]
  const node=side+key
  const supply=node+'Supply',merge=node+'Return',drain=node+'Vein'
  const feed={...parent,to:supply,flow:parent.flow+(bladder?rate:0)}
  const trunk={...returning,from:merge,flow:returning.flow+rate}
  set(input,{...parent,from:supply,flow:feed.flow-rate})
  set(output,{...returning,to:merge})
  set(channels.length,feed)
  set(channels.length,{name:label+' artery',from:supply,to:node,pool:'artery',flow:rate})
  set(channels.length,{name:label+' bed',from:node,to:drain,pool:'bed',flow:rate})
  set(channels.length,{name:label+' vein',from:drain,to:merge,pool:'vein',flow:rate})
  set(channels.length,trunk)
  supplies.push({input,output,side,bladder})
}

const gonadal=1,vesical=2
for(const side of ['r','l']){
  const first=index(side+'Iliac',side+'Foot')
  for(let j=first;j<=first+2;j++)add(j,-gonadal-vesical)
  add(index('iliac',side+'Iliac'),-gonadal)
  add(index(side+'Cava','iliacReturn'),-gonadal)
}
add(index('iliacReturn','renalReturn'),-2*gonadal)
const trunk=index('renal','iliac')
branch(trunk,index('iliacReturn'),'r',false,gonadal)
branch(trunk,index('lHilum'),'l',false,gonadal)
for(const side of ['r','l'])branch(index(side+'Iliac',side+'Pelvic'),index(side+'Plexus'),side,true,vesical)

const origins={
  'anatomy-female':[[8,16],[12,7],[12,25],[10,34]],
  'anatomy-male':[[9,20],[14,8],[24,49],[20,51]],
  female:[[7,16],[11,8],[11,31],[9,30]],
  male:[[10,22],[15,7],[20,59],[22,56]],
}
const termini={
  female:[[-31.72,892.45,-26.24],[30.95,891.2,-24.94],],
  male:[[-17,783.52,49.97],[17.18,784.83,49.51],],
}
const dome=[
  [[-9.854,883.352,-30.049],[-8.610,884.076,-30],[-7.780,884.903,-29.22],[-8.012,885.41,-28.158],[-9.183,884.917,-27.926],[-9.939,884.413,-27.939]],
  [[7.854,880.717,-34.049],[6.610,881.245,-34],[5.780,881.985,-33.22],[6.012,882.57,-32.158],[7.183,882.235,-31.926],[7.939,881.835,-31.939]],
]
const wall=[
  [[-28.34,885,-29.62],[-28.17,885,-28.63],[-28,885,-28],[-27.64,885,-27.34],[-27.22,885,-26.68]],
  [[12.92,881,-22.66],[12.43,881,-22.31],[11.98,881,-22],[11.46,881,-21.67],[10.92,881,-21.34]],
]
export function targets(body:Body,film:boolean) {
  const female=body==='female'
  const entry=film?body:`anatomy-${body}` as const
  function place(x:number,y:number,z:number) {
    if(!film)return new Vector3(x,y,z)
    return new Vector3(x*1.19,female?53+(y-810)*.772:-29+(y-812)*1.005,z+(female?32:20))
  }
  return supplies.map((link,i)=>{
    const {side,bladder}=link
    const [a,v]=origins[entry][i]
    const artery=i===1?a-origins[entry][0][0]:a
    const sign=side==='r'?-1:1
    const size=female?.85:2.9
    function point(x:number,y:number,z:number) {
      const [cx,cy,cz]=termini[body][i]
      return place(cx+sign*x,cy+y,cz+z)
    }
    const bed=bladder?(female?dome:wall)[i-2].map(([x,y,z])=>place(x,y,z)):
      [[.7,.3,-.86],[-.32,.01,-.82],[-1,-.44,-.18],[-.81,-.59,.69],[.15,-.3,.88],[.77,.18,.87]].map(([x,y,z])=>point(size*x,size*y,size*z))
    const name=bladder?'bladder':(female?'ovary_':'testis_')+side
    const guide=(vein:boolean)=>{
      const s=vein?1:0
      const path=bladder?[[24,female?905:918,-29-s*6],[20,female?894:893,-27-s*3]]:
        female?[[28,1025,9-s*6],[39,956,-11-s*5],[35,916,-24+s*6]]:
          [[33,1062,26-s*6],[47,987,13-s*6],[63,923,36+s*4],[45,867,50-s*4],[27,822,47-s*4]]
      return path.map(([x,y,z])=>place(x*sign,y,z))
    }
    return {...link,artery,vein:v,bed,guide,name,thin:bladder&&!female}
  })
}
