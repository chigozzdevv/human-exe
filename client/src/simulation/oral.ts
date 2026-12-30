import { edgeIndex } from './transport.ts'
import { checkpoints, summary,tissues, type SolverInput } from './kinetics.ts'
import profile from '../../../data/parameters/intake.json' with {type:'json'}

const bed=Object.fromEntries(tissues.map((t,i)=>[t.id,58+3*i]))
const arm=summary+edgeIndex('lPalm','lConfluence')

type Serving = typeof profile.serving
type Solute = (typeof profile.solutes)[keyof typeof profile.solutes]
export type OralInput = { version:string, dose:number, litres:number, halfLife:number, serving:Serving, solute:Solute }

export function settings({version,halfLife,litres,serving:s,solute:m}:OralInput): SolverInput {
  const revision=version===profile.version?4:version===profile.previousVersion?3:version===profile.archive.version?2:0
  if(!revision)throw RangeError('Unknown transport version')
  return [halfLife,litres,s.emptyingMinutes,m.uptakePerHour,m.wallMinutes,m.barrierMlMin,m.filtrationMlMin,
    m.renalShare,s.sips,s.intervalSeconds,s.transitSeconds,s.mixingSeconds,s.liquidMinutes,s.mucosalSeconds,
    s.pelvisSeconds,s.ureterSeconds,revision,revision===2?0:m.primaryShare,m.product.halfLife,m.product.renalShare,m.exchangeRatio]
}

const clamp=(x:number)=>Math.max(0,Math.min(x,1))

export function swallow(s:Pick<Serving,'drinkMl'|'intervalSeconds'|'sips'|'transitSeconds'>,seconds:number) {
  let cup=0, throat=0
  const boluses=[]
  for(let i=0;i<s.sips;i++){
    const t=seconds-i*s.intervalSeconds
    const remaining=1-clamp(t)
    const delivered=clamp(t-s.transitSeconds)
    const moving=1-remaining-delivered
    cup+=remaining
    throat+=moving
    const front=clamp(t/s.transitSeconds),back=clamp((t-1)/s.transitSeconds)
    const stretch=.175
    if(moving>0) boluses.push({sip:i,volume:moving*s.drinkMl/s.sips,
      head:front+stretch*Math.sin(Math.PI*front),tail:back-stretch*Math.sin(Math.PI*back)})
  }
  return {cup:cup/s.sips,throat:throat/s.sips,boluses}
}

export function leadingSip({boluses,seconds}:Pick<Field,'boluses'|'seconds'>){
  const first=boluses.find(b=>b.sip===0)
  return first?first.head*.812+first.tail*.188:Number(seconds>0)
}

function instant(minutes:number) {
  if(!(minutes>=0 && minutes<=1440)) throw RangeError('Outside intake interval')
  return Math.round(minutes*60e9)/1e9
}

export function oral(input:OralInput) {
  const {dose,serving,solute}=input
  if(!(dose>0 && Number.isFinite(dose)) || !(serving.drinkMl>0 && serving.initialMl>=0) ||
    !Number.isFinite(serving.drinkMl+serving.initialMl) || !(serving.pourSeconds>0 && serving.pourSeconds<=1) ||
    ![serving.sips,serving.intervalSeconds,serving.transitSeconds].every(Number.isSafeInteger) ||
    !serving.voidMinutes.every((m,i,list)=>m>0 && m<=1440 && (i===0||m>list[i-1])))
    throw RangeError('Invalid drink input')
  if(![solute.molarMass,solute.product.molarMass].every(x=>x>0&&Number.isFinite(x)))throw RangeError('Invalid molecular mass')
  const toMicromoles=1000/solute.molarMass
  const ratio=solute.product.molarMass/solute.molarMass
  const table=checkpoints(settings(input))
  const voids=serving.voidMinutes.map(minutes=>{
    const {read}=table.at(instant(minutes))
    return {minutes,parent:dose*read(30),product:dose*read(31),primary:dose*read(46)}
  })
  function at(minutes:number) {
    const seconds=instant(minutes)
    const {read}=table.at(seconds)
    const empty=voids.findLast(v=>seconds>=instant(v.minutes))
    const mass=(i:number)=>dose*read(i)
    const intake=swallow(serving,seconds)
    const pending=dose*intake.cup, esophagus=dose*intake.throat
    const stomach=mass(2),lumen=mass(3),wall=mass(4)
    const gut=pending+esophagus+stomach+lumen+wall
    const systemic=mass(5),converted=mass(10),urinary=mass(11),byproducts=mass(12)
    const excretedParent=empty?.parent??0, excretedProduct=empty?.product??0
    const bladderParent=Math.max(0,mass(30)-excretedParent), bladderProduct=Math.max(0,mass(31)-excretedProduct)
    const pelvisParent=mass(32)+mass(33), pelvisProduct=mass(34)+mass(35)
    const ureterParent=mass(36)+mass(37), ureterProduct=mass(38)+mass(39)
    const outside=excretedParent+excretedProduct
    const formed=converted*solute.primaryShare,primaryVoided=empty?.primary??0
    const primaryCleaved=input.version!==profile.archive.version?Math.max(0,formed-mass(44)-mass(45)):0
    const volume=(i:number)=>serving.drinkMl*read(i)
    const freshMl=volume(24),mixedMl=volume(25),lumenMl=volume(26),wallMl=volume(27),absorbedMl=volume(28)
    const liquid=freshMl+mixedMl
    return {
      pending,esophagus,stomach,lumen,wall,gut,systemic,blood:mass(6),brain:mass(7),liver:mass(8),kidneys:mass(9),
      myocardium:mass(bed.myocardium),lungTissue:mass(bed.lungLeft)+mass(bed.lungRight),
      renalTissue:mass(bed.renalLeft)+mass(bed.renalRight),spleenTissue:mass(bed.spleenTissue),
      bowelTissue:mass(bed.bowelTissue),venous:mass(arm)/5,
      pelvic:mass(bed.pelvicLeft)+mass(bed.pelvicRight),
      gonadal:mass(bed.gonadLeft)+mass(bed.gonadRight),
      bladderWall:mass(bed.bladderLeft)+mass(bed.bladderRight),
      peripheral:mass(bed.upperLeft)+mass(bed.upperRight)+mass(bed.lowerLeft)+mass(bed.lowerRight),
      converted,urinary,byproducts,products:mass(13),removed:converted+urinary,rate:mass(14),plasma:mass(15),
      uptake:mass(16),exchange:mass(17),tubules:mass(18),filtered:mass(19),returned:mass(20),drainage:mass(21),
      formation:mass(22),portalFlux:mass(23),primary:formed,
      primaryMass:mass(44)*ratio,primaryPlasma:mass(53)*ratio,primaryTissue:mass(56)*ratio,
      primaryFormed:formed*toMicromoles,primaryCleaved:primaryCleaved*toMicromoles,
      primaryUrine:mass(45)*ratio,primaryBladder:Math.max(0,mass(46)-primaryVoided)*ratio,
      primaryVoided:primaryVoided*ratio,primaryReturned:mass(57)*ratio,productReturn:mass(57),secondaryRate:mass(54)*ratio,
      other:mass(55),
      pelvisParent,pelvisProduct,ureterParent,ureterProduct,
      bladderParent,bladderProduct,excretedParent,excretedProduct,outside,
      bladder:bladderParent+bladderProduct,retained:dose-pending-outside,
      liquid,gastricMl:serving.initialMl+liquid,emptiedMl:lumenMl+wallMl+absorbedMl,
      freshMl,mixedMl,lumenMl,wallMl,absorbedMl,outflow:volume(29),
    }
  }
  function field(minutes:number) {
    const seconds=instant(minutes)
    const {levels,read}=table.at(seconds)
    const pair=(i:number,primary:number)=>({parent:dose*read(i),product:dose*read(i+2),primary:dose*read(primary)})
    const renal=([0,1] as const).map(k=>({pelvis:pair(32+k,47+k),ureter:pair(36+k,49+k),tubule:pair(40+k,51+k)}))
    const tissue=Object.fromEntries(tissues.map(t=>[t.from,{amount:dose*read(bed[t.id]),
      exchange:dose*read(bed[t.id]+1),primary:dose*read(bed[t.id]+2)*ratio}]))
    return {seconds,renal,tissue,boluses:swallow(serving,seconds).boluses,levels:levels(),products:levels(1),primary:levels(2),serving,split:input.version!==profile.archive.version}
  }
  return {at,field,peak:table.peak,brainPeak:table.brainPeak,input}
}

export type Balance=ReturnType<ReturnType<typeof oral>['at']>
export type Field=ReturnType<ReturnType<typeof oral>['field']>
export { profile }
