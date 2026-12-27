import { Vector3 } from 'three'
import type { Tissue } from '../../src/viewer/muscle/connection.ts'
import type { Network, Nerve } from './network.ts'

export function arms(net:Network,unit:Tissue){
  const {anchor,root,canal}=net
  const f=canal.body==='female',left=unit.side==='l',sign=left?1:-1
  const p=(x:number,y:number,z:number)=>new Vector3(sign*x,y,z)
  const select=(a:number,b:number)=>left?a:b
  const wire=(kind:Nerve,ids:number[],r:number,...via:Vector3[])=>net.cable(kind,sign,ids,r,via)
  const y=f?1268:1370
  const [upper,middle,lower,lateral,posterior,medial]=left?[971,988,1002,1023,1030,1040]:[979,993,996,1019,1026,1036]
  const shoulder=(id:number,x:number,dy:number,z:number)=>anchor(id,p(x,y+dy,z),1.95)
  root('C6',sign,left?[49,53,54,55]:[49,50,51,52],'brachial')
  root('C7',sign,left?[56,57,58]:[56,60,59],'brachial')
  root('C8',sign,left?[211,212,213]:[211,214,215],'brachial')
  root('T1',sign,left?[61,357,359,358,356]:[61,62,64,63,65],'brachial')
  shoulder(select(972,980),51,90,-25)
  shoulder(select(1004,998),54,57,-34)
  shoulder(upper,75,54,-21)
  shoulder(middle,72,44,-23)
  shoulder(lower,70,39,-28)
  shoulder(select(1031,1027),101,21,-23)
  shoulder(lateral,104,13,-12)
  shoulder(posterior,133,-3,-31)
  shoulder(medial,125,-11,-19)
  shoulder(select(1022,1018),127,-3,-8)
  shoulder(select(1076,1064),143,-24,-11)
  const traces=left?[
    [28,31,975,968,972],[55,984,969,972],[58,989,986,988],[213,1000,1004],[356,1001,1004],
    [972,973,974,971],[1004,1005,1002],[971,1011,1031],[988,1013,1031],[1002,1016,1031],
    [1031,1032,1030],[1007,1008,1023],[988,987,1010,1023],[1002,1003,1033,1042,1041,1040],
    [1023,1024,1022],[1022,1021,1067,1076],[1040,1039,1066,1076],
  ]:[
    [24,26,983,976,980],[52,985,977,980],[59,991,990,993],[215,994,998],[65,995,998],
    [980,981,982,979],[998,999,996],[979,1012,1027],[993,1014,1027],[996,1015,1027],
    [1027,1028,1026],[979,978,1006,1019],[993,992,1009,1019],[996,997,1034,1038,1037,1036],
    [1019,1020,1018],[1018,1017,1054,1064],[1036,1035,1055,1064],
  ]
  if(left) {
    shoulder(970,79,49,-17)
    shoulder(1007,81,47,-15)
    shoulder(1078,139,-27,-17)
    wire('brachial',[971,970],.95)
    net.cable('brachial',sign,[970,1007],.94,[],null)
    net.cable('ulnar',sign,[1040,1078],1.02,[],null)
  }
  for(const ids of traces)wire('brachial',ids,1.05)
  const elbow=f?1077:1117
  const x=f?183:219
  const wrist=f?212:258
  const h=f?838:887
  const arm=f?166:182
  anchor(select(1147,1143),p(f?174:185,y+7,-52))
  wire('axillary',left?[1030,1145,1146,1147]:[1026,1142,1144,1143],1.11,
    p(145,y-23,-40),p(158,y-19,-52))
  anchor(select(1114,1111),p(x,elbow+19,3))
  wire('musculocutaneous',left?[1022,1115,1116,1114]:[1018,1113,1112,1111],1.04,
    p(145,y-38,-5),p(arm,elbow+93,1))
  anchor(select(1074,1061),p(f?206:263,h-53,f?13:67),1.53)
  wire('median',left?[1076,1077,1068,1069,1070,1075,1071,1072,1073,1074]:
    [1064,1065,1056,1057,1058,1063,1059,1060,1062,1061],1.41,
    p(arm-15,y-99,-12),p(x-16,elbow+43,-15),p(x-2,elbow,-6),p(x+8,elbow-64,-5),
    p(wrist-14,h+54,f?-5:14),p(wrist-9,h,f?7:27))
  anchor(select(1080,1086),p(f?212:289,h-55,f?-29:28),1.48)
  wire('ulnar',left?[1078,1083,1084,1079,1082,455,1081,1080]:[1036,1088,1089,1085,1090,457,1087,1086],1.27,
    p(arm-21,y-95,-29),p(x-27,elbow+25,-34),p(x-21,elbow-12,-36),p(x+4,elbow-82,-32),
    p(wrist-19,h+35,-23),p(wrist-7,h,f?-24:19))
  anchor(select(1103,1096),p(x+22,elbow-52,-5),1.46)
  wire('radial',left?[1030,1029,1098,1099,1102,1101,1100,1104,1103]:
    [1026,1025,1093,1091,1095,1094,1092,1097,1096],1.39,
    p(143,y-65,-43),p(arm,y-99,-51),p(x+13,elbow+58,-38),p(x+22,elbow+13,-19))
}
