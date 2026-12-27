import { writeFileSync } from 'node:fs'
import { CatmullRomCurve3, Vector3 } from 'three'
import { route } from '../alignment/path.ts'
import { rim } from '../../src/viewer/renal/rim.ts'
import { decodeRenal } from '../../src/viewer/renal/fit.ts'
import { buffer,coordinates,mm,region,space } from './space.ts'

const guide={
  female:{
    r:[[-34,1044.8,-8.4],[-24,1017,-6],[-25,989,-3],[-26,961,-11],[-37,933,-43],[-46,905,-61],[-24,877,-55]],
    l:[[36.6,1062,-10.9],[18,1032,-1],[16,1001,-7],[19,970,-15],[33,940,-39],[45,909,-59],[26,878,-53]],
  },
  male:{
    r:[[-44.1,1079,8.8],[-27,1049,10],[-15,1018,13],[-15,986,10],[-19,955,-8],[-32,924,-34],[-33,894,-40]],
    l:[[52.3,1103.8,-4.5],[37,1069,6],[29,1033,10],[26,997,8],[27,961,-7],[43,925,-37],[32,895,-41]],
  },
}

const output={
  description:'Paired centre lines from the registered renal pelves to the ureteral orifices, fitted to both levels of the composite anatomy.',
  unit:'mm',female:{},male:{},
}
const exclude=['bladder','kidney_r','kidney_l','ureter_l','ureter_r','reproductive']

for(const body of ['female','male'] as const){
  const {high,vessels,geometry,dispose}=await region(body,'ureters')
  const renal=await decodeRenal(buffer('renal-'+body),high.parts,vessels)
  const rest=space([...geometry].filter(([k])=>!exclude.includes(k)).flatMap(([,t])=>t))
  const bladder=space(geometry.get('bladder')!)
  for(const s of renal.sides){
    const {side,opening,code}=s
    const axis=guide[body][side].map(row=>new Vector3(...row))
    const inlet=rim(renal.map.get('renal_pelvis_'+code)!,axis[0])
    const outlet=rim(renal.map.get('ureteral_orifice_'+code)!,mm(opening))
    const first=inlet.center,last=outlet.center
    const a=first.clone().addScaledVector(inlet.normal,-2.55)
    const b=last.clone().addScaledVector(outlet.normal,body==='male'?-6.6:-3.5)
    if(body==='female')b.y+=1.4
    const ref=new CatmullRomCurve3([a,...axis.slice(1),b]).getSpacedPoints(70)
    const room=(p:Vector3,max:number)=>{
      const gap=rest.gap(p,max)
      return p.distanceTo(last)<7?gap:bladder.gap(p,gap)
    }
    const best=route(ref,room,1.66)
    if(!best)throw Error('No ureter clearance')
    const line=[first,...best.sample(Math.ceil(best.length/1.45)),last]
    const closest=new Vector3(),normal=new Vector3()
    for(let pass=0;pass<13;pass++){
      for(let i=1;i<line.length-1;i++) {
        const p=line[i-1].clone().lerp(line[i+1],.5).lerp(line[i],.32)
        for(const obstacle of [rest,bladder]){
          if(obstacle===bladder && p.distanceTo(last)<7)continue
          const gap=obstacle.nearest(p,closest,normal,1.75)
          if(gap<1.75&&gap>.1)p.addScaledVector(normal.subVectors(p,closest).normalize(),1.75-gap)
        }
        if(room(p,1.72)>=1.71)line[i]=p
      }
    }
    const curve=new CatmullRomCurve3(line)
    const min=Math.min(...curve.getSpacedPoints(1700).map(p=>rest.gap(p,2)))
    console.log(body,side,curve.getLength(),min)
    if(min<1.44)throw Error('Insufficient clearance')
    Object.assign(output[body],{[side]:{
      course:line.map(coordinates),inlet:inlet.ring.map(coordinates),outlet:outlet.ring.map(coordinates),
    }})
  }
  renal.dispose()
  dispose()
}
writeFileSync('../data/parameters/urinary.json',JSON.stringify(output)+'\n')
