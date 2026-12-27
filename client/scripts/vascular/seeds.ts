import { CatmullRomCurve3, Vector3 } from 'three'
import pulmonary from '../../../data/parameters/lung.json' with {type:'json'}
import { edges } from './source.ts'
import type { Body } from '#player'

type Point = [number, number, number]
export type Registration = 'explore' | 'playback'

// Coordinates are in atlas millimetres.
const trunk: Record<string, Point> = {
  ra: [-17,1208,15], rv: [14,1188,39], trunk: [26,1243,-5], la: [14,1221,-15], lv: [48,1189,13],
  root: [8,1228,14], arch: [-7,1273,3], archL: [7,1276,-9], distal: [19,1270,-21],
  brachio: [-14,1304,6], basilar: [0,1528,-2], svc: [-16,1280,11], ivc: [-14,1152,6],
  abdomen: [9,1126,-24], renal: [7,1078,-13], renalReturn: [-16,1070,3],
  liver: [-21,1106,26], hepatic: [-54,1142,16], spleen: [71,1114,-13], splenic: [63,1100,-17],
  bowel: [28,976,31], gut: [-31,995,37], portal: [-2,1089,14],
  iliac: [5,1007,-1], iliacReturn: [-12,1015,3], coronary: [62,1195,25], sinus: [34,1202,-18],
}

const landmarks:Record<Body,Record<string,Point>>={
  female:{
    rHand:[-221,744,-10],
    rPalm:[-220,748,-7],
    lHand:[221,744,-11],
    lPalm:[219,748,-7],
    lConfluence:[33,1292,17],
    rDrain:[-21,1580,-22],
    archL:[12,1276,-2],
    renal:[6,1078,5],
    rHilum:[-42.3,1056,-10.6],
    ivc:[-27.4,1152,8.7],
    abdomen:[6,1126,0],
    iliac:[3,1007,1],
  },
  male:{
    rHand:[-269,799,33],
    rPalm:[-260,803,43],
    lHand:[269,798,32],
    lPalm:[260,802,42],
    rFoot:[-106,37,67],
    lFoot:[105,36,66],
    ivc:[-22.9,1229,17],
    abdomen:[10,1194,-3],
    renal:[9,1128,15],
    iliac:[6,1032,22],
    lSub:[45,1411,2],
    rSub:[-45,1411,2],
    rHilum:[-49.8,1095.6,-12],
    lKidney:[55,1129,-29],
    lHilum:[54,1095,-10],
    liver:[-24,1168,31],
  },
}

const heights = [
  [0,0,-750,-903],[810,812,53,-29],[1007,1025,205,185],[1100,1159,318,339],
  [1205,1300,484,488],[1280,1388,582,564],[1383,1477,648,641],
  [1514,1592,750,757],[1611,1709,895,902],
]

function register([x,y,z]: Point, body: Body, view: Registration) {
  const male = body === 'male', film = view === 'playback'
  const column = film ? male ? 3 : 2 : male ? 1 : 0
  let i = 1
  while (y > heights[i][0] && i < heights.length - 1) i++
  const a = heights[i - 1], b = heights[i]
  const h = a[column] + (b[column] - a[column]) * (y-a[0]) / (b[0]-a[0])
  const lateral = y >= 1383 ? 1 : film ? 1.17 : male ? 1.13 : 1
  const depth = y >= 1383 ? film ? 19 : male ? -13 : 0 : film ? 7 : male ? 6 : 0
  return new Vector3(x * lateral, h, z + depth).multiplyScalar(.001)
}

export function guides(body: Body, view: Registration) {
  const nodes = new Map<string, Vector3>()
  const bends = new Map<string, Vector3[]>()
  const place = (name: string, p: Point) => nodes.set(name, register(p, body, view))
  const via = (a: string, b: string, ...p: Point[]) => bends.set(a + '-' + b, p.map(v => register(v,body,view)))
  for (const [name, p] of Object.entries(trunk)) place(name,p)
  via('ra','rv',[-8,1191,23])
  via('rv','trunk',[21,1221,36],[30,1242,21])
  via('la','lv',[35,1217,-9])
  via('lv','root',[27,1207,18])
  via('root','arch',[-6,1252,19])
  via('root','coronary',[22,1234,30],[48,1226,33])
  via('coronary','sinus',[55,1176,12],[46,1185,-10])
  via('sinus','ra',[12,1210,-17],[-10,1202,-5])
  via('distal','abdomen',[24,1254,-34],[15,1217,-40],[10,1178,-37])
  via('abdomen','liver',[6,1122,2],[-18,1113,6])
  via('abdomen','spleen',[27,1137,-7],[49,1129,6])
  via('spleen','splenic',[80,1104,-22])
  via('splenic','portal',[50,1100,-4],[25,1095,4])
  if(body==='male'&&view==='explore')
    via('abdomen','bowel',[11,1084,21],[12,1048,43],[16,1025,46])
  else via('abdomen','bowel',[15,1084,6],[15,1029,30])
  via('bowel','gut',[12,962,47],[-12,965,24],[-38,979,30])
  if(body==='male'&&view==='explore')
    via('gut','portal',[-20,1018,37],[-13,1034,43],[-7,1054,25])
  else via('gut','portal',[-18,1014,24],[-9,1035,29],[-5,1061,17])
  via('liver','hepatic',[-58,1114,42],[-75,1132,25])
  via('hepatic','ivc',[-34,1142,6])
  via('ivc','ra',[-14,1176,11])
  via('svc','ra',[-18,1245,8])
  for (const side of ['r','l']) {
    const sign = side === 'l' ? 1 : -1
    const m = (x: number,y: number,z: number): Point => [sign*x,y,z]
    const sideNode = (name: string, p: Point) => place(side + name,p)
    const lung = side+'Lung', air = side+'Alveoli', brain = side+'Brain'
    const sub = side+'Sub', neck = side+'Carotid', drain = side+'Drain', join = side+'Confluence'
    const artery = side+'Kidney', hilum = side+'Hilum'
    sideNode('Lung',m(68,1253,-12))
    sideNode('Alveoli',m(75,1195,-5))
    via('trunk',lung,m(42,1247,-19))
    via(lung,air,m(86,1270,-21),m(99,1232,-12),m(88,1205,10))
    via(air,'la',m(57,1217,-9))
    sideNode('Sub',m(42,1307,-4))
    sideNode('Carotid',m(14,1530,20))
    sideNode('Brain',m(47,1554,6))
    sideNode('Drain',m(29,1580,-22))
    sideNode('Confluence',m(31,1290,15))
    const femaleAtlas = body === 'female' && view === 'explore'
    const origin = side === 'r' ? 'brachio' : 'archL'
    if (femaleAtlas) via(origin,neck,m(17,1343,-7),m(24,1400,-14),m(24,1468,-22),m(21,1493,-8),m(16,1505,11))
    else via(origin,neck,m(17,1343,7),m(27,1400,11),m(24,1470,10),m(16,1505,14))
    via(neck,brain,m(16,1534,28),m(26,1538,22),m(40,1543,12))
    via(sub,'basilar',m(27,1320,-27),m(22,1435,-32),m(16,1490,-33),m(6,1514,-24))
    via('basilar',brain,m(14,1535,-28),m(32,1545,-26))
    via(brain,drain,m(51,1577,12),m(43,1597,10))
    if (femaleAtlas) via(drain,join,m(6,1593,-52),m(23,1546,-64),m(42,1521,-25),m(34,1471,-26),m(33,1403,-17),m(30,1340,-11))
    else via(drain,join,m(6,1593,-52),m(23,1546,-64),m(42,1521,-25),m(34,1471,2),m(34,1403,5))
    via(join,'svc',m(10,1288,17))
    sideNode('Kidney',m(44,1079,-17))
    sideNode('Hilum',m(40,1056,-8))
    via('renal',artery,m(27,1082,-15))
    via(artery,hilum,m(54,1071,-20),m(53,1057,-16))
    via(hilum,'renalReturn',m(26,1065,1))

    const film = view === 'playback', male = body === 'male'
    const arm: Point[] = film ? male ?
      [[95,600,8],[176,574,-16],[216,482,-22],[295,322,-16],[365,155,-7],[440,44,1]] :
      [[90,597,18],[163,568,-14],[204,480,-16],[274,300,9],[340,163,29],[414,48,50]] :
      male ? [[94,1392,-6],[157,1355,-13],[178,1250,-33],[221,1083,-22],[259,898,12],[268,798,39]] :
        [[91,1299,-17],[149,1271,-26],[165,1176,-30],[192,1010,-19],[222,842,-18],[226,745,-10]]
    const leg: Point[] = film ? male ?
      [[38,108,-16],[78,-19,49],[88,-211,12],[124,-437,-27],[155,-614,-67],[185,-794,-95],[194,-856,-44],[199,-880,10]] :
      [[39,131,2],[78,9,46],[91,-174,18],[112,-371,-9],[121,-534,-18],[135,-666,-16],[147,-718,57]] :
      male ? [[41,936,-29],[67,837,34],[81,674,15],[63,474,-21],[92,305,-36],[74,95,-17],[106,36,66]] :
        [[43,935,-32],[71,825,22],[88,659,18],[114,466,-10],[139,323,-28],[138,86,-11],[142,40,34],[143,26,69]]
    function limb(points: Point[], start: string, end: string, distal: string, back: string, hand = false) {
      const path = points.map(([x,y,z]) => new Vector3(sign*x,y,z).multiplyScalar(.001))
      const returnPath = path.map((v,i) => {
        const wrist = hand && i >= path.length - 2
        const offset = wrist ? new Vector3(-.006 * sign, .003, .003) : new Vector3(-.008 * sign, .001, .009)
        return v.clone().add(offset)
      })
      nodes.set(distal,path.pop()!)
      nodes.set(back,returnPath.pop()!)
      bends.set(start+'-'+distal,path)
      bends.set(back+'-'+end,returnPath.reverse())
    }
    limb(arm,sub,join,side+'Hand',side+'Palm',true)
    limb(leg,'iliac','iliacReturn',side+'Foot',side+'Ankle')
  }
  if(view==='explore') {
    for(const [name,p] of Object.entries(landmarks[body])) nodes.set(name,new Vector3(...p).multiplyScalar(.001))
    const viaPoints=(from:string,to:string,...points:Point[])=>bends.set(from+'-'+to,points.map(p=>new Vector3(...p).multiplyScalar(.001)))
    for(const side of ['r','l'] as const){
      const path=pulmonary[body][side==='r'?'right':'left'].supply
      const start=side+'Lung',exit=side+'Alveoli'
      nodes.set(start,new Vector3().fromArray(path[0]).multiplyScalar(.001))
      nodes.set(exit,new Vector3().fromArray(path.at(-1)!).multiplyScalar(.001))
      viaPoints(start,exit,...path.slice(1,-1) as Point[])
    }
    if(body==='female') {
      viaPoints('trunk','rLung',[-27,1243,-17],[-44,1232,-36])
      viaPoints('rAlveoli','la',[-46,1201,-16])
      viaPoints('ivc','ra',[-26.7,1172,13.1],[-22,1192,16])
      viaPoints('distal','abdomen',[22,1253,-32],[15,1215,-25],[19,1175,-11],[14,1146,-4])
      viaPoints('abdomen','liver',[2,1122,4],[-14,1113,6])
    } else {
      viaPoints('ivc','ra',[-18.9,1250,15.5],[-16,1279,17])
      viaPoints('distal','abdomen',[23,1365,-34],[16,1314,-37],[18.7,1250,-24],[16.8,1218,-11])
      viaPoints('abdomen','renal',[9,1161,7])
      viaPoints('renal','iliac',[9,1080,25])
      viaPoints('renal','lKidney',[27,1130,-6],[43,1131,-22])
      viaPoints('lKidney','lHilum',[65,1122,-31.5],[76,1111,-27],[73,1099,-17],[63,1095,-9])
      viaPoints('rKidney','rHilum',[-58,1122,-13],[-63,1109,-14],[-58,1099,-14])
    }
  }
  return edges.map(edge => {
    const start = nodes.get(edge.from)!, end = nodes.get(edge.to)!
    const points = [start,...(bends.get(edge.from+'-'+edge.to) ?? []),end]
    return { ...edge, curve: new CatmullRomCurve3(points.map(p => p.clone().multiplyScalar(1000))) }
  })
}
