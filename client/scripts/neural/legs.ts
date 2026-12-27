import { Vector3 } from 'three'
import type { Tissue } from '../../src/viewer/muscle/connection.ts'
import type { Network, Nerve } from './network.ts'

export function legs(net:Network,unit:Tissue){
  const {anchor,root,canal}=net
  const f=canal.body==='female',left=unit.side==='l',sign=left?1:-1
  const p=(x:number,y:number,z:number)=>new Vector3(sign*x,y,z)
  const select=(a:number,b:number)=>left?a:b
  const wire=(kind:Nerve,ids:number[],r:number,...via:Vector3[])=>net.cable(kind,sign,ids,r,via)
  const femoral=select(936,752),division=select(933,749),posterior=select(1173,1172)
  const tibial=select(967,783),fibular=select(925,788),sciatic=select(932,772)
  const enter=select(743,711),ankle=select(741,715),neck=select(736,722)
  const knee=unit.knee.clone().multiplyScalar(1000)
  const y=knee.y,x=Math.abs(knee.x),z=knee.z
  const hip=f?836:880
  root('L2',sign,left?[170,218,220,219,216,222,217,221,937]:[170,174,176,175,172,173,177,171,748],'femoral')
  root('L3',sign,left?[178,188,184,185,186]:[178,180,181,183,182],'femoral')
  root('L4',sign,left?[189,192,191,193,190]:[189,197,196,199,198],'femoral')
  root('L5',sign,left?[202,208,207,210]:[202,204,203,206],'sciatic')
  root('S1',sign,left?[241,243,242,245]:[246,247,248,250],'sciatic')
  root('S2',sign,left?[251,253,252,257]:[224,227,226,229],'sciatic')
  root('S3',sign,left?[258,260,259,262,263]:[231,232,234,233,235],'sciatic')
  anchor(femoral,p(45,hip+104,f?-7:0),2.27)
  anchor(division,p(62,hip-15,f?28:43),2.19)
  anchor(posterior,p(f?65:62,hip-49,f?29:42))
  wire('femoral',[select(937,748),femoral],.89,p(41,hip+151,f?-11:-17))
  wire('femoral',[select(186,182),femoral],1.01,p(40,hip+139,f?-16:-18))
  wire('femoral',[select(190,198),femoral],1.03)
  wire('femoral',[femoral,select(935,751),division],1.89,p(54,hip+88,4),p(60,hip+42,f?19:31))
  wire('femoral',[division,posterior],1.46)
  const motor=left?-1:-2
  const site=anchor(motor,unit.site.clone().multiplyScalar(1000),1.32)
  const deep=site.clone().add(p(-6,44,-18))
  wire('motor',[posterior,motor],1.04,p(f?88:82,hip-76,f?29:35),deep)
  for(let i=0;i<5;i++){
    const branch=motor*10-i
    const delta=p((i-2)*2.67,-8.7-i*2.19,-2.1)
    anchor(branch,site.clone().add(delta),.53)
    wire('motor',[motor,branch],.31,site.clone().addScaledVector(delta,.46).add(p(.64,1,-.85)))
  }
  const foot=f?135:74
  const medial=select(1182,1177)
  anchor(medial,p(foot-24,32,50),1.22)
  wire('saphenous',left?[posterior,1179,1181,1180,461,1183,medial]:[posterior,1174,1176,1175,459,1178,medial],.92,
    p(x-44,y+150,z+1),p(x-43,y+47,z-32),p(x-42,y-4,z-41),p(foot-39,y-130,z-41),
    p(foot-24,143,-23),p(foot-19,72,-13))
  anchor(fibular,p(41,hip+31,f?-60:-56),2.09)
  anchor(tibial,p(35,hip+30,f?-61:-59),2.09)
  anchor(sciatic,p(48,hip+1,f?-81:-72),3.52)
  const l4=select(195,201)
  anchor(l4,p(36,hip+115,-24))
  wire('sciatic',[select(190,198),l4],1.16)
  const r2=select(257,229)
  const s2=select(256,228)
  anchor(s2,p(24,hip+63,-36))
  wire('sciatic',left?[r2,255,s2]:[r2,225,s2],.88)
  for(const ids of left?[[195,921,925],[210,922,925],[245,923,925],[257,924,925],
    [195,194,966,967],[210,209,965,967],[245,244,964,967],[256,963,967],[263,962,967]]:
    [[201,784,788],[206,785,788],[250,786,788],[229,787,788],
    [201,200,782,783],[206,205,781,783],[250,249,780,783],[228,779,783],[235,778,783]]){
    const start=net.nodes.get(ids[0])!,target=net.nodes.get(ids.at(-1)!)!
    const mid=start.clone().lerp(target,.55)
    mid.z+=4.3
    wire('sciatic',ids,.87,mid)
  }
  wire('sciatic',[fibular,select(920,767),sciatic],1.87)
  wire('sciatic',[tibial,select(931,766),sciatic],2.02)
  anchor(enter,p(x-2,y+35,z-69),3.11)
  wire('sciatic',left?[sciatic,928,927,929,926,930,enter]:[sciatic,765,769,768,770,771,enter],2.82,
    p(62,hip-14,-83),p(85,hip-65,-82),p(x-10,y+188,z-89),p(x-5,y+100,z-73))
  anchor(neck,p(x+39,y-106,z-42))
  anchor(ankle,p(foot-14,72,f?-28:-47))
  wire('tibial',left?[enter,732,746,745,747,ankle]:[enter,709,712,717,713,ankle],1.49,
    p(x,y-9,z-71),p(x+5,y-53,z-72),p(foot-4,y-141,f?-55:-71),
    p(foot-5,219,f?-45:-50),p(foot-9,125,f?-33:-46))
  wire('fibular',left?[enter,737,734,739,740,neck]:[enter,720,718,724,721,neck],1.47,
    p(x+15,y-9,z-74),p(x+39,y-57,z-68),p(x+43,y-88,z-54))
  const dorsum=select(959,796),outer=select(948,800)
  anchor(dorsum,p(foot+(f?-4:18),31,73),.94)
  anchor(outer,p(foot+(f?16:44),23,61),.94)
  wire('fibular',left?[neck,960,961,dorsum]:[neck,797,798,dorsum],.8,
    p(x+32,y-143,z-25),p(foot+12,190,-9),p(foot+4,83,5),p(foot+9,42,41))
  wire('fibular',left?[neck,738,945,outer]:[neck,723,799,outer],.71,
    p(foot+26,266,-28),p(foot+21,155,-24),p(foot+19,79,-11),p(foot+23,36,35))
  const plantar=select(949,789),lateral=select(942,795)
  anchor(plantar,p(foot+(f?-18:16),12,74),.94)
  anchor(lateral,p(foot+(f?10:52),13,67),.94)
  wire('tibial',left?[ankle,744,742,950,951,952,953,plantar]:[ankle,716,714,790,791,792,793,plantar],.85,
    p(foot-18,47,-21),p(foot-11,21,3),p(foot+(f?-5:18),15,39))
  wire('tibial',left?[ankle,941,lateral]:[ankle,794,lateral],.74,
    p(foot-16,45,-17),p(foot+1,17,5),p(foot+(f?8:34),16,36))
}
