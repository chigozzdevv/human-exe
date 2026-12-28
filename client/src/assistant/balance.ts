import { sumAmounts,type Amounts } from '../simulation/exposure/amounts.ts'

const labels:Record<string,string>={
  fat:'Adipose tissue',blood:'Blood',gut:'Small intestine',bowel:'Large intestine',brain:'Brain',heart:'Heart',
  liver:'Liver',kidney:'Kidneys',stomach:'Stomach',lungs:'Lungs',muscle:'Muscle',skin:'Skin',pancreas:'Pancreas',
  spleen:'Spleen',other:'Other tissue',
}
const amount=(x:number,unit:string)=>Number(x.toPrecision(4))+' '+unit
const fraction=(x:number)=>Number((x*100).toFixed(3))+'%'

export function tissueAmounts(data:Amounts,site:string,subject?:string){
  const {species,contents,unit}=data
  const values=species.flatMap(s=>{
    if(subject&&s.name.toLowerCase()!==subject)return []
    const region=s.tissues.find(b=>b.site===site)
    if(!region)return []
    return [s.name+' '+amount(region.amount,unit)]
  })
  if(!values.length)return
  const lumen=contents.find(v=>v.site===site)
  const tube=lumen&&(!subject||subject===species[0].name.toLowerCase())?
    ' Separate contents hold '+amount(lumen.amount,unit)+' of '+species[0].name.toLowerCase()+'.':''
  const scope=lumen?' wall':''
  return labels[site]+scope+' · '+values.join(' · ')+'.'+tube
}

export function amountsAnswer(data:Amounts,text:string){
  const {total,species,contents,losses,unit}=data
  const share=(x:number)=>fraction(x/total)
  const parent=species[0].name
  const prefix='Of the '+amount(total,unit)+' modeled '+parent.toLowerCase()+' input, '
  if(/^(?:mass balance|how much (?:is left|remains)|where did it go|what is left|how much (?:has been|is|was) (?:cleared|removed|eliminated))$/.test(text)){
    const parts=species.map(s=>share(s.amount)+' as '+s.name.toLowerCase()).join(' and ')
    return prefix+share(sumAmounts(contents))+' remains in digestive contents. Blood and tissues hold '+parts+
      '. '+share(sumAmounts(losses))+' has left those pools. All shares use parent equivalents.'
  }
  if(/^(?:(?:show|explain) (?:me )?(?:the )?)?(?:clearance pathways|metabolism breakdown|products|metabolites|where did the rest go|product breakdown|what did it turn into)$/.test(text)){
    const list=losses.map(s=>s.site+' '+share(s.amount)).join(' · ')
    const product=species.slice(1).map(s=>' The model still tracks '+amount(s.amount,unit)+' of '+s.name.toLowerCase()+' in blood and tissues.').join('')
    return list+'. These are cumulative shares of the available input.'+product+' The model cannot give amounts for further products.'
  }
  const where=text.replace(/ (?:right )?now$/,'')
  const rank=where.match(/^(?:which (?:tissue|organ) (?:holds|has|contains) the most|where is (?:most of|the most))(?: (?:the )?(.+?))?$/)
  const target=rank?rank[1]?.replace(/^it$/,''):where.match(/^where(?: is|'s) (?:the )?(.+)$/)?.[1]
  const focus=target?species.find(s=>s.name.toLowerCase()===target):species[0]
  if(!focus||!rank&&focus===species[0])return
  const tissue=focus.tissues.filter(c=>c.amount>0&&c.site!=='blood'&&c.site!=='other')
    .sort((a,b)=>b.amount-a.amount).slice(0,3)
  if(!tissue.length)return 'There is no '+focus.name.toLowerCase()+' in the modeled tissues at this time.'
  return 'Largest named tissue amounts of '+focus.name.toLowerCase()+' · '+
    tissue.map(c=>labels[c.site]+' '+amount(c.amount,unit)).join(' · ')+'. This ranks modeled amounts. Blood and digestive contents are separate.'
}
