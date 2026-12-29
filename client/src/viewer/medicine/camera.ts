import { Vector3 } from 'three'
import { focusFold,registerVillus,swallowSpan } from '../gut/site.ts'
import { plasmaPort,cerebralBed } from './circuit.ts'
import { plasmaInlet } from '../../player/transit.ts'
import { circulationView } from '../flow/course.ts'
import { foldWindow,sinusoidWindow } from '../flow/windows.ts'
import { releasePath } from '../gut/granules.ts'
import { stomachPool } from '../gut/pour.ts'
import { locate } from '../gut/tablet.ts'
import { lumen } from '../gut/trace.ts'
import { expansion } from '../gut/storage.ts'
import { frameAxis } from '../pelvis/axis.ts'
import { leadingSip } from '../../simulation/oral.ts'
import type { Node } from '../lymph/fit.ts'
import type { Anatomy } from '../atlas/assets.ts'
import { approach,ease,type Framing } from '../atlas/journey.ts'
import { landmark } from '../liver/lobule.ts'
import { chestPose } from '../chest/index.ts'
import type { Chest } from '../chest/fit.ts'
import type { Observation } from '../../simulation/activity.ts'
import { cardiacOrigin,chestPoint } from '../heart/motion.ts'
import type { Renal } from '../renal/fit.ts'
import type { BindingSite } from '../../simulation/sites.ts'
import type { Site,Visit } from '../../simulation/itinerary.ts'

type Shot=Visit & {effect:string}

const visceral:Site[]=['swallow','gut','absorption','stomach','gland','lacteal']
const urinary:Site[]=['kidney','glomerulus','bladder','ureter','tubule','carrier']
const thoracic:Site[]=['infusion','mouth','trachea','airway','alveolus','heart','lungs','vein','artery','pressure']
const approachingThroat=(m:Shot)=>!m.locked&&m.site==='body'&&m.next==='swallow'

export function weights(m:Shot,binding?:BindingSite) {
  const weight=(keys:Site[])=>{
    const a=Number(keys.includes(m.from)),b=Number(keys.includes(m.site))
    if(keys===visceral&&approachingThroat(m))return ease(m.phase,.38,.97)
    return m.locked||m.approached?b:a+(b-a)*ease(m.phase,0,.28)
  }
  const cardiac=m.effect==='pulse'
  return {gut:weight(visceral),lymph:weight(['lacteal','lymph','duct']),urinary:weight(binding?.membrane?.source==='P31639'?[...urinary,'binding']:urinary),thorax:weight(m.effect==='aerosol'||cardiac?[...thoracic,'binding']:thoracic),
    heart:weight(cardiac?['heart','vein','binding']:['heart','vein']),liver:weight(['portal','liver','sinusoid']),hepatic:weight(['liver','sinusoid']),hormone:weight(['adrenal','medulla','islet','pancreas']),muscle:weight(['muscle','junction','channel','joint','adipose'])}
}

const magnified:Site[]=['steroid','lipoprotein','adipose','infusion','plasma','barrier','leukocyte','lacteal','medulla','islet','binding','channel','absorption','glomerulus','tubule','gland','pressure','junction','sinusoid']
const related=(before:Site,after?:Site)=>
  before==='plasma'&&after==='lipoprotein'||before==='glomerulus'&&after==='tubule'||after==='binding'&&['gland','plasma','barrier','absorption','islet'].includes(before)
export function detail(m?:Shot) {
  if(!m||!magnified.includes(m.site))return
  const hold=related(m.site,m.next)
  if(!m.locked&&m.site==='sinusoid')
    return {site:m.site,weight:sinusoidWindow(m.phase),phase:m.phase}
  if(!m.locked&&(m.site==='absorption'||m.site==='lacteal')){
    const phase=.139+.654*ease(m.phase,.046,.935)
    const weight=hold?ease(phase,.234,.304):foldWindow(phase)
    return {site:m.site,phase,weight}
  }
  const under=!m.locked&&related(m.from,m.site)?m.from:undefined
  const sample=plasmaInlet(m)
  const inlet=sample??(m.site==='steroid'?.235:under?.039:m.from==='body'?.435:['infusion','plasma','leukocyte','adipose','barrier','lipoprotein','binding'].includes(m.site)?.279:.12)
  const stop=m.site==='glomerulus'?.904:hold?.65:1
  const end=sample&&!hold?.781:.927
  const phase=m.locked&&m.site==='glomerulus'?.294:Math.min(stop,Math.max(0,(m.phase-inlet-.041)/(end-inlet)))
  const inside=m.site==='junction'&&m.effect==='block'
  const enter=m.site==='channel'?1:ease(m.phase,sample?inlet+.026:inlet,inlet+(under?.185:.14))
  const exit=inside||hold?0:sample?ease(m.phase,.797,.89):ease(m.phase,.83,.973)
  const weight=m.locked?1:enter*(1-exit)
  const lens=m.site==='lacteal'||m.site==='absorption'?.16+.64*phase:phase
  return {site:m.site,weight,phase:lens,under:weight===1||m.phase>=.34?undefined:under}
}

export function medicinePose(a:Anatomy,base:Framing,aspect:number,m:Shot,renal?:Renal,muscle?:Vector3,
  chest?:Chest,reading?:Observation,focal?:Vector3,gland?:Vector3,lymph?:Node,skin?:Vector3) {
  if(reading?.axis)return frameAxis(a,base,m,reading.axis,aspect)
  const net=a.vessels!
  const pick=(from:string,to:string,t=.5)=>{
    const p=new Vector3()
    const edge=net.branches.find(b=>b.from===from&&b.to===to)
    if(!edge)throw RangeError('Unknown camera landmark '+from+' / '+to)
    edge.sample(t,p)
    return p
  }
  const organ=(key:string)=>a.bounds.get(key)?.getCenter(new Vector3())
  const {digestive:g}=a
  const k=renal?.sides[1]
  const mx=1/Math.min(1,aspect**.84)
  function stop(id:Site,end=1):Framing {
    const heart=cardiacOrigin(net)
    const attached=(p:Vector3)=>reading?chestPoint(p,heart,reading.vital.lung.breath,new Vector3()):p
    const at=(point:Vector3|undefined,span:number,yaw=.17,pitch=.05)=>point?approach(base,attached(point),span*mx,1,yaw,pitch):base
    const side=chest?.sides[1]
    const path=side?.airway
    const fork=path?(chest!.common-1)/(path.markers.length-1):.42
    const point=(t:number)=>path?.path.getPoint(t)
    switch(id){
      case 'swallow':{
        const food=reading?.gut?.serving??reading?.gut?.oral
        const u=food&&!m.locked?
          reading?.gut?.oral&&!reading.gut.oral.liquid?reading.gut.oral.position:leadingSip(food):end
        return at(g?.swallow.getPointAt(u)??organ('pharynx'),m.locked?.19:swallowSpan(u),-.57+.65*u,.026)
      }
      case 'lymph':{
        if(!lymph)return at(g?.villus.outer,.114,-.18)
        const enter=at(lymph.feeder.getPointAt(.48),.084,.2)
        const u=ease(end,.12,.57)*(1-ease(end,.84,1))
        return approach(enter,attached(lymph.site),.024*mx,u,.35-end*.76,.27)
      }
      case 'duct':{
        const u=ease(end,.16,.92)
        if(!lymph)return at(pick('lConfluence','svc',0),.54,-.18)
        return at(lymph.duct.getPointAt(u),.193+.14*Math.sin(Math.PI*u),.14-.61*u,.03)
      }
      case 'adrenal':return at(gland??organ('adrenal_r'),.134,-2.21,.22)
      case 'medulla':return at(gland??organ('adrenal_r'),.023,-2.64)
      case 'pancreas':return at(gland??organ('pancreas'),.178,-.22,.16)
      case 'islet':return at(gland??organ('pancreas'),.013,.26,.18)
      case 'joint':return at(pick('lIliac','lFoot',.554),.224,-.38)
      case 'adipose':return at(muscle??pick('lIliac','lFoot',.27),.123,-.14)
      case 'skin':return at(skin??pick('lPalm','lConfluence',.218),.394,.39)
      case 'infusion':return at(plasmaPort(id).location(net),.109,.57)
      case 'lipoprotein':
      case 'plasma':
      case 'leukocyte':return at(plasmaPort(id).location(net),.124,.27)
      case 'barrier':return at(cerebralBed.location(net),.119,-.36)
      case 'csf':return at(organ('brain'),.163,-.75,.17)
      case 'mouth':return at(chest?.oral?.getPointAt(.26+.55*end)??point(0)??organ('tongue'),.131,1.19-.31*end,.065)
      case 'trachea':return at(point(fork*(.09+.86*end))??organ('trachea'),.136,.59-.48*end)
      case 'airway':return at(point(fork+(1-fork)*(.09+.81*end))??organ('bronchi'),.15-.08*end,-.18)
      case 'alveolus':{
        const close=at(point(.91)??organ('lung_l'),.061,-.29)
        if(!reading||!side||m.site!=='alveolus')return close
        return chestPose(a,close,aspect,reading,chest,focal,close)
      }
      case 'stomach':{
        if(!g||!reading?.gut)return at(g?.reservoir.getPoint(.6)??organ('stomach'),.157,.19,.07)
        const pool=stomachPool(g,reading.gut)
        const fill=at(pool.center,.188+.068*pool.distention,.19,.07)
        const d=reading.gut.oral
        if(m.locked||m.site!=='stomach')return fill
        const look=1-ease(end,.67,1)
        if(d&&!d.liquid&&d.solidity>.011){
          const pill=new Vector3()
          locate(g,d,pool,pill,new Vector3(),new Vector3())
          return approach(fill,attached(pill),.087*mx,look*ease(d.solidity,.011,.12),.14,.064)
        }
        const surface=pool.center.clone()
        surface.y=pool.level
        return approach(fill,attached(surface),.142*mx,look*ease(reading.gut.water??0,2,35),.23,.034)
      }
      case 'binding':{
        const areas=reading?.exposure?.spec.areas
        if(areas){
          const previous=areas[areas.indexOf('binding')-1]??'gut'
          if(previous!=='binding')return stop(previous,1)
        }
        if(m.effect==='aerosol')return at(point(fork+(1-fork)*.62)??organ('bronchi'),.035,-.16)
        if(m.effect==='glucose')return at(k?.tubule.getPointAt(.14)??organ('kidney_l'),.05,3.08)
        if(m.effect==='pulse')return at(heart,.096,-.27)
        if(m.effect==='pressure')return at(pick('archL','distal'),.057,.08)
        return at(organ('brain'),.08,-.36)
      }
      case 'gland':return at(g?.reservoir.getPoint(.64)??organ('stomach'),.061,.24,-.17)
      case 'gut':{
        const food=reading?.gut,d=food?.oral
        if(g&&food&&d?.coating&&!m.locked){
          const pool=stomachPool(g,food)
          const u=ease(end,.12,1)
          const k=ease(u,.19,.69)
          const target=releasePath(g,d,pool)(.118+.88*u,new Vector3())
          return at(target,.052+.059*k-.027*ease(u,.859,1),.19-.35*k,.074)
        }
        return at(g?lumen(g,expansion(reading?.gut?.water??0),.096,0,0,new Vector3()):organ('small_intestine'),.165,-.16,.09)
      }
      case 'lacteal':return at(g?registerVillus(g,net).collector.getPoint(0):organ('small_intestine'),.03,-.18,-.13)
      case 'absorption':{
        const leaving=!m.locked&&(m.next==='portal'&&m.site==='absorption'||m.site==='portal')
        if(!leaving||!g)return at(g?.villus.returnSite.p,.019,.52,-.64)
        const u=ease(end,.776,1)
        const target=circulationView(net).portal(.79+.21*.21*u)
        return at(target,.014+.019*u,.52-.602*u,-.64+.73*u)
      }
      case 'portal':{
        if(m.locked||!g)return at(pick('portal','liver',.12+.79*end),.186,.34,-.04)
        const start=m.from==='absorption'?.21:0
        const u=start+(1-start)*ease(end,0,.824)
        const cursor=circulationView(net).portal(.79+.21*u)
        const join=ease(end,.711,.98)
        const target=cursor.lerp(pick('portal','liver',.66),join)
        return at(target,.044+.041*u+.067*join,-.18+.56*u,.09)
      }
      case 'liver':return at(organ('liver'),.223,.49)
      case 'sinusoid':return m.locked?at(landmark(net),.027,.71):at(organ('liver'),.223,.49)
      case 'artery':return at(pick('root','arch',.6),.19,.15,.09)
      case 'pressure':return at(pick('archL','distal'),.071,.05,.19)
      case 'vein':return at(pick('ivc','ra',.61+.33*end),.197,-.29)
      case 'heart':return at(heart,.187,-.39,.09)
      case 'lungs':return at(heart.clone().setX(0),.394,-.06,.07)
      case 'brain':return at(organ('brain'),.234,-.46,.17)
      case 'muscle':return at(muscle??pick('lIliac','lFoot',.21),.417,-.25)
      case 'channel':
      case 'junction':return at(muscle??pick('lIliac','lFoot',.21),.045,-.13)
      case 'kidney':return at(k?.organ??organ('kidney_l'),.144,2.73,.08)
      case 'glomerulus':return at(k?.tuft??organ('kidney_l'),.043,2.91,.06)
      case 'carrier':
      case 'tubule':return at(k?.tubule.getPointAt(.54)??organ('kidney_l'),.055,3.08,.04)
      case 'ureter':return at(k?.canal.getPointAt(ease(end,0,1))??organ('kidney_l'),.169,3.06,.1)
      case 'bladder':return at(renal?.reservoir??organ('bladder'),.158,2.96,.08)
      case 'body':return base
      default:throw RangeError('Missing camera for '+id)
    }
  }
  const b=stop(m.site,m.phase)
  if(m.locked||m.approached&&g)return b
  if(approachingThroat(m)&&g){
    const throat=stop('swallow',0)
    return approach(base,throat.center,throat.span,ease(m.phase),throat.yaw,throat.pitch)
  }
  const close=['plasma','leukocyte','infusion','adipose','barrier','lipoprotein'].includes(m.site)
  const u=ease(m.phase,0,m.site==='swallow'?.227:m.site==='body'?.78:m.from==='body'?(close?.416:.78):close?.273:.35)
  const pose=approach(stop(m.from),b.center,b.span,u,b.yaw,b.pitch)
  if((m.site==='absorption'||m.site==='lacteal')&&g){
    const lens=detail(m)!
    const hold=related(m.site,m.next)
    const weight=ease(lens.phase,.15,.26)*(hold?1:1-ease(lens.phase,.728,.793))
    return focusFold(pose,registerVillus(g,net),lens.phase,aspect,weight,m.site==='lacteal'?'lacteal':'venule',
      reading?p=>chestPoint(p,cardiacOrigin(net),reading.vital.lung.breath,new Vector3()):undefined)
  }
  if(!close)return pose
  const enter=m.from==='body'?.356:.201
  const scale=ease(m.phase,enter,enter+.205)*(1-ease(m.phase,.811,.99))
  return approach(pose,b.center,(m.site==='adipose'?.039:.026)*mx,scale)
}

export function cranial(reading?:Observation) {
  const medicine=reading?.medicine?.targets?.includes('barrier')?reading.medicine:undefined
  const v=reading?.visit??medicine
  const areas=reading?.exposure?.spec.areas??[]
  if(!v||!medicine&&!areas.includes('brain'))return 0
  const near=(site:Site)=>site==='brain'||site==='csf'||site==='barrier'||
    site==='binding'&&(!!medicine?.binding?.cortical||['brain','barrier'].includes(areas[areas.indexOf(site)-1]))
  if(v.locked)return Number(near(v.site))
  if(v.site==='brain'&&['plasma','artery','heart'].includes(v.from))return ease(v.phase,.716,.998)
  if(near(v.site))return near(v.from)?1:ease(v.phase,.166,.724)
  return near(v.from)?1-ease(v.phase,0,v.site==='body'?.29:.166):0
}

export function neuralPose(a:Anatomy,base:Framing,aspect:number,reading?:Observation,tissue?:Vector3){
  const m=reading?.visit??reading?.medicine
  if(!m)return base
  const mx=1/Math.min(1,aspect**.87)
  if(m.site==='csf'){
    const at=a.bounds.get('ventricles')!.getCenter(new Vector3())
    return approach(base,at,.134*mx,m.locked?1:ease(m.phase,0,.36)*(1-ease(m.phase,.77,1)),1.062,-.252)
  }
  if(m.site==='barrier'&&tissue){
    const scale=m.locked?1:ease(m.phase,0,.412)*(1-ease(m.phase,.813,1))
    return approach(base,tissue,.0067*mx,scale,1.517,.137)
  }
  return base
}
