import { CatmullRomCurve3, Vector3 } from 'three'
import type { Body } from '#player'
import { ease } from '../../src/viewer/atlas/journey.ts'
import { loft, sleeve } from '../alignment/solid.ts'

const guide={
  female:[
    [1487,-19],[1474,-29],[1462,-38],[1446,-38],[1426,-39],[1405,-42],[1386,-45],
    [1368,-49],[1352,-54],[1328,-57],[1308,-59],[1288,-64],[1262,-73],[1243,-77],[1224,-75],
    [1204,-70],[1188,-64],[1170,-55],[1152,-45],[1131,-34],[1110,-26],[1091,-18],
    [1070,-12],[1050,-10],[1030,-13],[1010,-21],[990,-32],[970,-42],[952,-60],
    [937,-73],[919,-79],[898,-84],[881,-86],
  ],
  male:[
    [1572,-37],[1552,-45],[1532,-47],[1510,-48],[1490,-47],[1467,-51],[1451,-56],[1431,-61],
    [1410,-69],[1390,-76],[1370,-81],[1350,-83],[1330,-86],[1310,-89],[1290,-87],[1270,-84],
    [1250,-77],[1230,-70],[1210,-61],[1190,-54],[1170,-50],[1150,-42],[1130,-34],[1110,-34],
    [1090,-29],[1070,-31],[1050,-35],[1030,-42],[1010,-50],[990,-59],[970,-69],
    [950,-81],[930,-91],[910,-96],[890,-96],[870,-91],
  ],
}
const roots={
  C3:[1439,1528],C4:[1423,1510],C5:[1406,1492],C6:[1390,1473],C7:[1371,1454],C8:[1350,1435],T1:[1326,1411],
  L2:[1045,1081],L3:[1018,1044],L4:[992,1009],L5:[971,989],
  S1:[941,952],S2:[919,926],S3:[903,903],
}
export type Level=keyof typeof roots
export type Canal=ReturnType<typeof canal>

export function canal(body:Body){
  const female=body==='female'
  const path=new CatmullRomCurve3(guide[body].map(([y,z])=>new Vector3(0,y,z)))
  const top=path.points[0].y,base=path.points.at(-1)!.y
  const center=(y:number)=>{
    let lo=0,hi=1
    for(let i=0;i<19;i++){
      const mid=(lo+hi)/2
      if(path.getPoint(mid).y>y)lo=mid
      else hi=mid
    }
    const p=path.getPoint(.5*(lo+hi))
    return p.setY(y)
  }
  const end=female?1084:1113
  const cordLength=top-end
  const foramen=(level:Level,sign:number)=>{
    const exit=roots[level][Number(!female)]
    const sacral=level[0]==='S'
    const cervical=level[0]==='C'||level==='T1'
    const q=center(exit)
    const tooth=level==='L5'
    const fall=tooth?10:cervical?4:8
    const dx=sacral?14:cervical?15:19
    const dz=sacral?18:cervical?4:tooth?31:6
    const a=q.clone().setX(sign*dx*.45)
    a.z+=dz*.14
    const b=q.clone().add(new Vector3(sign*dx,-fall*.45,dz*.57))
    const c=q.clone().add(new Vector3(sign*(sacral?19:cervical?35:dx+11),-fall,sacral?41:dz))
    return [q,a,b,c]
  }
  const aperture=(y:number)=>{
    const neck=ease(y,female?1315:1404,female?1374:1475)
    const lower=1-ease(y,end+27,end+92)
    const width=5.85+neck*2.1+lower*.59
    const depth=5.74+neck*1.28+lower*.21
    const sacrum=1-ease(y,end-126,end+13)
    const closing=ease(y,base,base+59)
    return {rx:width*(1-.22*sacrum)*(.5+.5*closing),rz:depth*(1-.27*sacrum)*(.63+.37*closing)}
  }
  function cutters(segments:number) {
    const rows=Array.from({length:segments+1},(_,i)=>{
      const p=center(top+(base-top)*i/segments)
      const {rx,rz}=aperture(p.y)
      return Array.from({length:24},(_,j)=>{
        const angle=Math.PI*j/12
        return p.clone().add(new Vector3(rx*Math.cos(angle),0,rz*Math.sin(angle)))
      })
    })
    const tools=[loft(rows)]
    for(const root of Object.keys(roots) as Level[])for(const sign of [-1,1]){
      const path=foramen(root,sign)
      tools.push(sleeve(path,root.startsWith('C')?2.33:2.69))
    }
    return tools
  }
  return {body,top,end,base,center,cordLength,aperture,foramen,cutters}
}
