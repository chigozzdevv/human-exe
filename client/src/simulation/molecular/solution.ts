import { molarMass } from './composition.ts'
import type { Selection } from './program.ts'
import { bindingSite,type BindingSite } from '../sites.ts'
import { sourceLabel } from './reference.ts'
import { compound,scene,protein,type Protein,type Compound } from './library.ts'
import { interval } from '../measure.ts'
import type { Readings,Run,Signals } from '../types.ts'

export type Solutes=Record<string,string>
type Concentration={unit:string,values:number[]}
export type Regional={series:Record<string,Concentration>,time:number[]}
const regions:Record<string,string>={
  venous:'Venous model',plasma:'Plasma',arterial:'Arterial',brain:'Brain vessels',heart:'Heart vessels',
  liver:'Liver vessels',hepatic:'Hepatic vein',portal:'Portal vein',gut:'Gut vessels',kidney:'Kidney vessels',
  lung:'Lung vessels',spleen:'Splenic vessels',muscle:'Muscle vessels',other:'Other vascular beds',
  lungL:'Left lung vessels',lungR:'Right lung vessels',kidneyL:'Left kidney vessels',kidneyR:'Right kidney vessels',
  interstitialL:'Left kidney extracellular fluid',interstitialR:'Right kidney extracellular fluid',
  'air.mouth':'Mouth aerosol','air.trachea':'Tracheal aerosol','air.airwayL':'Left bronchial aerosol',
  'air.airwayR':'Right bronchial aerosol','air.alveoliL':'Left alveolar aerosol','air.alveoliR':'Right alveolar aerosol',
}
const sites:Record<string,string>={secondary:'Venous model',tubuleL:'Left kidney tubule',tubuleR:'Right kidney tubule'}

export function compartments(mapping?:Solutes,regional?:Regional){
  if(!mapping||!regional)return mapping
  const {vascular,metabolite,...rest}=mapping
  const fields:Solutes={}
  for(const [prefix,name] of [['',vascular],['met.',metabolite]]){
    if(!name)continue
    if(!Object.hasOwn(regional.series,prefix+'venous'))throw Error('Missing venous concentration for '+name)
    for(const key of Object.keys(regions)){
      const k=prefix+key
      if(Object.hasOwn(regional.series,k))fields['region.'+k]=name
    }
  }
  return {...fields,...rest}
}

function region(key:string,regional?:Regional){
  if(!regional||!key.startsWith('region.'))return
  const id=key.slice(7)
  const label=regions[id.replace(/^met\./,'')]??sites[id]
  if(!label||!Object.hasOwn(regional.series,id))throw Error('No regional concentration for '+key)
  return {label,...regional.series[id],time:regional.time}
}

const moles:Record<string,number>={'mol/L':1,'mmol/L':1e-3,'µmol/L':1e-6,'nmol/L':1e-9,'pmol/L':1e-12}
const grams:Record<string,number>={'g/dL':10,'g/L':1,'mg/dL':.01,'mg/L':1e-3,'µg/mL':1e-3,'µg/L':1e-6,'ng/mL':1e-6,'pg/mL':1e-9}
const particlesPerFemtolitre=6.02214076e23*1e-15

export { molarMass }

export function concentrationUnit(unit:string){
  return Object.hasOwn(moles,unit)||Object.hasOwn(grams,unit)
}

export function moleculesPerFl(model:Compound,unit:string){
  if(model.deposit)throw RangeError('A deposited selection cannot stand in for a complete chemical structure')
  const equivalence=model.equivalence
  const factor=Object.hasOwn(moles,unit)?moles[unit]:Object.hasOwn(grams,unit)?grams[unit]/molarMass(model):
    equivalence?.unit===unit?equivalence.pmol*moles['pmol/L']:0
  if(!Number.isFinite(factor)||factor<=0)throw RangeError('A molecular count requires an absolute concentration')
  return factor*particlesPerFemtolitre
}

type Specimen={name:string,model:Compound}

function coordinateSet(name:string,model:Protein|BindingSite):Specimen{
  const {id,sha256,count,reference}=model
  if(!count||count>model.atoms.length)throw Error('Missing deposited atoms for '+id)
  const atoms=model.atoms.slice(0,count)
  const bonds=model.bonds.filter(([a,b])=>a<count&&b<count)
  const coordination=('target'in model?model.metal:model.coordination)?.filter(([a,b])=>a<count&&b<count)
  const group='target'in model?model:model.group
  if(!group)throw Error('Unnamed deposit '+id)
  const target='target'in model?model.target:model.name
  const chemical='target'in model?model.compound:model.group?.chemical
  const deposit={source:id,reference,target,chemical,coordination}
  return {name,model:{name:group.name,pdb:id,sha256,atoms,bonds,deposit}}
}

export function structures(solutes?:Solutes,program?:Selection,binding:(string|undefined)[]=[]):Specimen[]{
  const names=new Set(Object.values(solutes??{}))
  const coordinates=new Map<string,Specimen>()
  const comparisons=new Set<string>()
  for(const id of binding){
    const site=bindingSite(id)
    if(!site)continue
    if(site.compound)comparisons.add(site.compound)
    const name='bound-'+site.id
    coordinates.set(name,coordinateSet(name,site))
  }
  if(program)for(const anchor of [program,...program.then??[]]){
    for(const step of [anchor,...anchor.next??[]]){
      const {compounds=[],isolates=[],structure,omitLigand}=scene(step.scene)
      for(const key of [...isolates,...compounds])names.add(key)
      const model=protein(structure)
      if(!model.count||omitLigand)continue
      if(model.group?.chemical)comparisons.add(model.group.chemical)
      for(const other of model.group?.others??[])comparisons.add(other)
      const name='component-'+structure
      coordinates.set(name,coordinateSet(name,model))
    }
  }
  for(const key of comparisons)names.add(key)
  return [...[...names].map(name=>({name,model:compound(name)})),...coordinates.values()]
}

export function isolated(chapter?:string,list?:Specimen[]){
  if(chapter?.startsWith('solute-'))return list?.find(x=>x.name===chapter.slice(7))
}

export function comparison(chapter:string,deposit:string,list?:Specimen[]){
  const model=isolated(chapter,list)
  const source=list?.find(item=>item.name===deposit)
  return !!model&&!!source&&source.model.deposit?.chemical===model.name
}

export function matchesField(chapter:string,field:unknown,solutes?:Solutes){
  return !!solutes&&typeof field==='string'&&Object.hasOwn(solutes,field)&&chapter==='solute-'+solutes[field]
}

export function sampleKey(chapter:string|undefined,solutes?:Solutes){
  if(!solutes||!chapter?.startsWith('sample-'))return
  const key=chapter.slice(7)
  if(Object.hasOwn(solutes,key))return key
}

function circulating({time,values}:Concentration&{time:number[]},source:number){
  const i=interval(time,source)
  if(i>=time.length-1)return values[i]
  return values[i]+(values[i+1]-values[i])*(source-time[i])/(time[i+1]-time[i])
}

function scale(peak:number) {
  if(!peak)return 1
  const limit=77/peak
  const power=10**Math.floor(Math.log10(limit))
  return power*(limit>=5*power?5:limit>=2*power?2:1)
}

export function volumeSampler(mapping:Solutes,signals:Signals,run:Run,regional?:Regional){
  const fields=Object.entries(mapping).map(([key,name])=>{
    const model=compound(name)
    const blood=region(key,regional)
    if(!blood&&!Object.hasOwn(signals,key))throw Error('Unknown concentration '+key)
    const [label,unit]=blood?[blood.label,blood.unit]:signals[key]
    const factor=moleculesPerFl(model,unit)
    const peak=()=>{
      const values=blood?.values??run.channels?.[key]?.values??Array.from({length:65},(_,i)=>
        (run.at(run.horizon*i/64) as Readings)[key])
      return values.reduce<number>((p,v)=>{
        if(v==null)return p
        if(!Number.isFinite(v)||v<0)throw RangeError('Invalid concentration '+key)
        return Math.max(p,v)
      },0)*factor
    }
    return {name,model,key,label,unit,blood,factor,peak}
  })
  const volumes=new Map<string,number>()
  function read(key:string,values:Readings,source:number){
    const field=fields.find(f=>f.key===key)
    if(!field)throw RangeError('No concentration for '+key)
    const {name,model,blood,factor,label,unit}=field
    if(!volumes.has(key)){
      const related=fields.filter(f=>f.name===name).map(f=>[f.key,f.peak()] as const)
      const common=scale(Math.max(...related.map(([,peak])=>peak)))
      for(const [id,peak]of related)volumes.set(id,peak>0&&peak*common<8?scale(peak):common)
    }
    const fl=volumes.get(key)!
    const value=blood?circulating(blood,source):values[key]
    const density=value==null?null:value*factor
    const count=density==null?null:Math.round(fl*density)
    return {name,model,key,label,unit,value,fl,density,count,aqueous:!key.startsWith('region.air.')}
  }
  return {fields,read}
}

export type Volume=ReturnType<ReturnType<typeof volumeSampler>['read']>

function amount(x:number){
  if(x!==0&&Math.abs(x)<.0001)return x.toExponential(2)
  return x.toLocaleString('en-US',{maximumSignificantDigits:3})
}

export function chemicalSource(molecule:Compound) {
  if('cid'in molecule)return 'PubChem CID '+molecule.cid+
    (molecule.ester?' with a modeled conformation assembled from glycerol and fatty acid coordinates':molecule.trans?' with the trans cyclohexane geometry modeled':
      molecule.protonate?' with modeled proton positions on the amines':molecule.template?' with a modeled hydroxyl group':'')
  if('pdb'in molecule&&molecule.modeled){
    const {template,cid}=molecule.modeled
    return 'PDB '+molecule.pdb+' with a modeled lipid extension and a modeled terminus based on '+template+' · PubChem CID '+cid
  }
  if('pdb'in molecule)return 'PDB '+molecule.pdb+(molecule.range?' residues '+molecule.range.join('–')+' with a modeled terminal oxygen':
    molecule.termini?' with '+molecule.termini.length+' modeled terminal oxygens':'')
  return 'PDB chemical component '+molecule.ccd
}

export function singleText({model}:Specimen){
  if(model.deposit){
    const {source,reference,target,chemical,coordination}=model.deposit
    const n=model.atoms.length
    return model.name+' · '+target+' · PDB '+source+'. '+
      (n===1?'One deposited atom is shown. ':n+' deposited atoms retain their relative positions. ')+
      (coordination?.length?'Cyan dots show metal coordination. ':'')+
      'Unresolved atoms are omitted. '+sourceLabel(reference)+
      (chemical?' Ask for the free molecule to compare with '+compound(chemical).name+'.':'')
  }
  return model.name+' · '+chemicalSource(model)+'. One representative structure is magnified here. '+
    (model.hydration?'The surrounding water molecules illustrate hydration. ':'')+
    (model.coordination?.length?'Cyan dots show metal coordination. ':'')+
    (model.unspecifiedCharge?'The reference leaves the net charge unspecified. ':'')+'This view is independent of concentration.'
}

export function sampleText(v:Volume){
  const {model,label,value,density,unit,count,fl}=v
  const noun=model.atoms.length===1?'ion':'molecule'
  if(value==null||density==null)return label+' has no reading at this time. A missing value cannot establish a count.'
  const measure=label+' · '+amount(value)+' '+unit+'. '
  const average=amount(density)+' '+noun+(density===1?'':'s')+' per cubic micrometre on average. '
  const size=fl<.001?amount(fl*1e6)+' zL':fl<1?amount(fl*1e3)+' aL':amount(fl)+' fL'
  const number=count+' '+noun+(count===1?'':'s')
  const caption='The '+size+' sample rounds to '+number+'.'
  const note=model.equivalence?.unit===unit?' The model uses '+model.equivalence.pmol+' pmol/L per '+unit+'.':''
  const reference=' Representative shape · '+model.name+'.'+note+
    ('pdb'in model&&model.modeled?' The terminal residues and lipid extension are modeled.':'')
  const water=v.aqueous?' The count excludes the faint water molecules.':''
  if(!count)return measure+average+caption+water+' Ask “Show a single '+noun+'” to inspect '+model.name+' separately.'
  return measure+average+caption+reference+water+' Size and motion are illustrative.'
}
