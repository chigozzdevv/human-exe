import { CatmullRomCurve3, Vector3 } from 'three'
import { bend } from '../../src/viewer/flow/lumen.ts'
import type { branches } from './branches.ts'

export type Knot={v:Vector3,r:number,id?:number}
type Guide=[number,number,number,number]
const knot=(x:number,y:number,z:number,r:number):Knot=>({v:new Vector3(x,y,z),r})
const reverse=<T>(a:T[])=>[...a].reverse()

function corridor(points:Knot[]) {
  const curve=new CatmullRomCurve3(points.map(p=>p.v))
  const out:Knot[]=[]
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i]
    const steps=Math.max(1,Math.round(a.v.distanceTo(b.v)/Math.max(6,.57*(a.r+b.r))))
    for(let j=1;j<steps;j++){
      const t=j/steps,v=curve.getPoint((i-1+t)/(points.length-1))
      out.push({v,r:a.r+(b.r-a.r)*t})
    }
    out.push(b)
  }
  return out
}

export function supply(paths:ReturnType<typeof branches>,cap:Knot[]){
  const branches:Knot[][]=[]
  const nodes=new Map<number,Knot>()
  const arm=paths.map(path=>path.map(input=>{
    const node=nodes.get(input.id)??input
    nodes.set(input.id,node)
    return node
  }))
  // The specimen bounds cut across vessels, so each open branch needs a fitted supply or return.
  const first=knot(-550,bend(-550),0,49)
  const shaft=Array.from({length:37},(_,i)=>{
    const x=(i-18)*25
    return knot(x,bend(x),0,49)
  })
  const feed=knot(545,3,1,46)
  const lateral=knot(654,36,-59,24)
  const deep=knot(762,72,-83,12)
  const high=knot(825,101,-99,6.8)
  const inflow=corridor([feed,knot(597,10,-33,31),lateral,deep,high,knot(859,102,-98,3),arm[0][0]])
  const vein=knot(1289,-100,-57,6.6)
  const turn=knot(1384,-148,-67,14)
  const trunk=knot(1502,-142,-38,24)
  const bifurcation=knot(1614,-92,-16,31)
  const returnSite=knot(1775,0,0,38)
  const outflow=corridor([arm[1][0],knot(1240,-68,-44,2.3),vein,turn,trunk,bifurcation,knot(1695,-24,-13,35),returnSite])
  branches.push([first,...shaft,feed,...inflow,...arm[0].slice(1,-1),...cap,...reverse(arm[1]).slice(1),...outflow])
  const link=(i:number,port:Knot,controls:Guide[],inlet=true)=>{
    const guide=controls.map(row=>knot(...row))
    const limb=[port,...corridor([port,...guide,arm[i][0]]),...arm[i].slice(1)]
    branches.push(inlet?limb:reverse(limb))
    return guide
  }
  link(2,high,[[846,74,-115,4.3],[884,56,-129,2.7],[913,51,-133,1.75]])
  const upper=link(3,deep,[[763,126,-103,8.7],[841,166,-103,5],[887,158,-92,3],[915,152,-88,1.7]])
  const arch=link(4,feed,[[597,26,48,30],[682,23,75,23],[749,-11,57,17],[828,-6,33,13],
    [917,-6,79,9],[1030,5,83,6],[1087,29,47,4],[1076,67,27,2.5]])
  link(5,upper[1],[[875,209,-117,4.3],[965,204,-162,3.8],[1010,167,-145,3.3],[1093,164,-122,2.2]])
  const collector=link(6,vein,[[1245,-117,-98,5.2],[1203,-69,-144,4],[1198,-9,-148,3],[1181,57,-129,2.3],[1163,49,-126,1.7]],false)
  link(7,collector[1],[[1159,-37,-167,3.2],[1099,-2,-170,2.7],[1103,25,-153,1.9]],false)
  const basal=link(8,turn,[[1350,-171,-140,11],[1280,-142,-202,8],[1192,-135,-243,5],[1199,-99,-271,3]],false)
  link(9,basal[0],[[1410,-171,-201,7],[1435,-134,-241,5],[1401,-89,-264,2.7]],false)
  const posterior=link(10,trunk,[[1565,-132,-90,16],[1583,-76,-97,9],[1542,-47,-68,5],[1524,-49,-76,2.5]],false)
  const drainage=link(11,bifurcation,[[1648,-34,49,24],[1589,11,107,18],[1526,22,145,10],
    [1451,21,142,7],[1400,40,132,4],[1424,54,119,2.5]],false)
  link(12,arch[2],[[793,67,85,10],[842,87,79,6.8],[895,85,48,4.3],[926,88,48,2.8]])
  const dorsal=link(13,lateral,[[697,100,-34,17],[739,188,-8,13],[838,239,-52,10],[892,242,-18,6],[963,203,-31,3]])
  const crown=link(14,dorsal[1],[[740,226,73,10],[835,217,131,7],[884,252,174,4],[947,240,163,2.3]])
  link(15,crown[1],[[822,316,203,6.5],[904,375,258,5],[954,426,256,3.8],[995,402,265,2.5]])
  const dorsalReturn=link(16,drainage[1],[[1593,105,195,14],[1509,238,274,10],[1439,255,247,5.9],[1370,277,229,3.2]],false)
  const superior=link(17,dorsalReturn[1],[[1441,351,284,8],[1360,381,282,6],[1288,370,225,4],[1248,363,225,2.4]],false)
  link(18,superior[1],[[1308,414,359,4.4],[1218,446,339,3.5],[1179,428,366,2.1]],false)
  link(19,drainage[3],[[1421,-20,116,5],[1344,13,87,3.7],[1292,27,91,2.4]],false)
  link(20,dorsalReturn[0],[[1541,143,199,8],[1486,130,194,4.8],[1449,126,184,3.1]],false)
  link(21,posterior[0],[[1584,-91,-144,9],[1551,-43,-148,5],[1516,-28,-153,3],[1496,1,-136,2.3]],false)
  link(22,basal[1],[[1285,-74,-273,6],[1192,-27,-316,3.7],[1171,12,-281,2.2]],false)
  return branches
}
