import { readdirSync,readFileSync,writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { definitions,transports } from './data.ts'
import { library,resolve,type Definition,type Entry,type EventFile } from '#events'
import type { Track } from '#simulation'
import { bindingSite } from '../src/simulation/sites.ts'
import { compound,protein,scene } from '../src/simulation/molecular/library.ts'

const paths=new Map(Object.entries(definitions as Record<string,EventFile>).map(([file,e])=>[e.id,file]))
const categories=new Map<string,Entry[]>()
for(const entry of library.values()){
  const list=categories.get(entry.category)??[]
  list.push(entry)
  categories.set(entry.category,list)
}

function fileFor(entry:Entry) {
  const file=paths.get(entry.id)!
  const {order,playback}=definitions[file] as EventFile
  const group=file.split('/')[0]
  return {file,order:String(order).padStart(3,'0'),playback,group}
}

function mechanism(rule:Definition) {
  if(rule.kind==='directed')return compound(rule.solutes.plasma).name + ' and metabolites'
  if(rule.rhythm)return 'Serum hormones'
  if(rule.transport)return 'Drug delivery and response'
  if(rule.pathway)return 'Exposure and tissue context'
  if(rule.model==='meal')return 'Digestion and nutrient transfer'
  if(rule.scene?.type==='digestion')return 'Fluid and nutrient balance'
  if(rule.scene?.type==='thorax')return 'Cardiorespiratory response'
  throw Error('No registered anatomy')
}

function inputs(e:Entry,rule:Definition) {
  const record=rule.recording
  const sources:string[]=[]
  const link=(path:string)=>sources.push('['+path.slice(5)+']('+path+')')
  if(record)link('data/recordings/'+record)
  if(record&&Object.hasOwn(transports,record))link('data/transport/'+record)
  if(rule.kind==='directed')link('data/parameters/'+rule.solutes.plasma+'.json')
  else if(rule.model==='meal')link('data/parameters/foods.json')
  else if(rule.model==='ibuprofen')link('data/parameters/ibuprofen.json')
  else if(rule.rhythm)link('data/parameters/hormones.json')
  if(!sources.length)throw Error('Missing inputs for '+e.id)
  return sources.join(' · ')
}

function heading(value:string) {
  return value.replaceAll('|','\\|').replace(/\s+/g,' ').trim()
}
function sample(t:Track) {
  const labels=t.groups.map(g=>g.name+(g.unit?' ('+g.unit+')':'')).join(', ')
  return '- **'+heading(t.title)+'** · '+t.kind+' · '+t.time[0]+'–'+t.time.at(-1)+' '+t.clock+' · '+t.time.length+' samples · '+heading(labels)
}

function molecular(e:Entry,playback:Definition,links:Map<string,string>){
  const structures=new Map<string,Set<string>>(),solutes=new Set<string>(),poses=new Set<string>()
  function label(url:string,title:string){
    const names=structures.get(url)??new Set<string>()
    names.add(title)
    structures.set(url,names)
  }
  function site(id?:string){
    if(!id)return
    const data=bindingSite(id)
    if(!data)throw Error('Missing structural reference for '+e.id+' / '+id)
    label(data.url,data.name+' · '+data.target+' ('+id+')')
  }
  for(const selection of e.tracks.keys()){
    const run=resolve(e.id,selection)
    if(!run.specimens?.some(s=>s.model.deposit?.chemical))throw Error('Missing molecular comparison for '+e.id)
    for(const {model}of run.specimens)if(model.deposit)poses.add(model.name)
    for(const key of Object.values(run.solutes??{})){
      const m=compound(key)
      solutes.add(m.name+(m.equivalence?' (activity equivalent)':''))
    }
    if(playback.kind==='directed'){
      for(const id of Object.values(run.journey!.sites))site(id)
    }else if(playback.kind==='recorded'){
      const program=Array.isArray(playback.molecular)?playback.molecular[selection]:playback.molecular
      if(!program)throw Error('Missing molecular sequence for '+e.id)
      for(const anchor of [program,...program.then??[]])for(const step of [anchor,...anchor.next??[]]){
        const s=scene(step.scene),p=protein(s.structure)
        const url=p.link??'https://www.rcsb.org/structure/'+p.id
        label(url,s.title+' ('+(p.link?'prediction':p.id)+')')
      }
      site(playback.binding)
      for(const id of Object.values(playback.poses??{}))site(id)
      const path=Array.isArray(playback.pathway)?playback.pathway[selection]:playback.pathway
      site(path?.binding)
    }
  }
  const names=Array.from(structures,([url,titles])=>{
    links.delete(url)
    return '['+[...titles].join(' · ')+']('+url+')'
  })
  if(names.length<2)throw Error('A molecular journey needs more than one structural context for '+e.id)
  const samples=solutes.size?'**Reference structures for concentration samples** · '+[...solutes.values()].join(', '):
    'Inspect individual structures here. A count per unit volume requires a linked absolute concentration.'
  const isolated='**Deposited components** · '+[...poses].join(' · ')
  return ['**Molecular views** · '+names.join(' · '),isolated,samples].join('\n\n')
}

function reference(e:Entry) {
  const {file,playback,order}=fileFor(e)
  const links=new Map<string,string>()
  for(const [title,href]of Object.entries(e.refs))if(href&&!links.has(href))links.set(href,title)
  if(playback.kind==='directed')links.set('data/parameters/'+playback.solutes.plasma+'.json','Transport assumptions')
  const views=molecular(e,playback,links)
  const summary=[mechanism(playback),e.route, '[Definition](data/events/'+file+')'].filter(Boolean).join(' · ')
  const runs=e.tracks.map((track,i)=>{
    const run=resolve(e.id,i)
    if(!run.depiction&&!run.journey)throw Error('Missing anatomy for '+e.id)
    if(run.journey)return '- **'+run.name+'** · '+Object.keys(run.signals).length+' model outputs · [Reference time course](data/parameters/'+run.journey.substance+'-tour.json)'
    return sample(track)
  })
  const lines=['<a id="event-'+e.id+'"></a>','##### '+order+' · '+e.name,summary,runs.join('\n')]
  const aliases=e.aliases.filter(a=>a.toLowerCase()!==e.name.toLowerCase())
  if(aliases.length)lines.push('**Also accepts** · '+aliases.join(', '))
  if(e.gap)lines.push(e.gap)
  lines.push(views,e.limit,Array.from(links,([href,label])=>'['+label+']('+href+')').join(' · '))
  return lines.join('\n\n')
}

function contents() {
  const index:string[]=[],descriptions:string[]=[]
  const coverage=['| Category | Events | Runs | Measurement choices |','|---|---:|---:|---:|']
  let runCount=0,choices=0
  for(const [category,list] of categories){
    const runs=list.flatMap(e=>e.tracks.map((_,i)=>Object.keys(resolve(e.id,i).signals).length))
    const signals=runs.reduce((a,b)=>a+b,0)
    coverage.push('| '+category+' | '+list.length+' | '+runs.length+' | '+signals+' |')
    runCount+=runs.length
    choices+=signals
    const {group}=fileFor(list[0])
    const node=(prefix:string)=>'<a id="'+prefix+'-'+group+'"></a>'
    descriptions.push(node('events'),'### '+category)
    index.push(node('files'),'### '+category)
    const table=['| Event | Runs | Definition in `data/events/` | Inputs in `data/` |','|---|---:|---|---|']
    let section=''
    for(const e of list) {
      const {file,playback}=fileFor(e)
      if(e.subcategory&&section!==e.subcategory){
        section=e.subcategory
        descriptions.push('#### '+section)
      }
      descriptions.push(reference(e))
      table.push('| ['+heading(e.name)+'](human.md#event-'+e.id+') | '+e.tracks.length+' | ['+file+'](data/events/'+file+') | '+inputs(e,playback)+' |')
    }
    index.push(table.join('\n'))
  }
  coverage.push('| **Total** | **'+library.size+'** | **'+runCount+'** | **'+choices+'** |')
  return {coverage:coverage.join('\n'),index:index.join('\n\n'),descriptions:descriptions.join('\n\n')}
}

function projectTree() {
  const root=new URL('../../',import.meta.url)
  const folders=new Set(['client','data','deploy','engine','server','studio','tools'])
  const skip=new Set(['client/public','client/assets','client/dist'])
  const entries=['```text','Human.exe/']
  function collect(path:string,prefix:string){
    const rows=readdirSync(new URL(path,root),{withFileTypes:true}).filter(file=>{
      const name=file.name
      if(skip.has(path+name)||file.isSymbolicLink())return false
      if(!path&&['.dockerignore','.env.example','.firebaserc','.gitignore'].includes(name))return true
      if(path==='deploy/'&&['Caddyfile','Dockerfile','compose.yaml'].includes(name))return true
      if(name.startsWith('.')||/[\r\n`]/.test(name))return false
      if(file.isDirectory())return path?!['node_modules','coverage','target'].includes(name):folders.has(name)
      return file.isFile()&&/\.(bin|blend|css|csv|glb|glsl|gz|html|json|lock|md|rs|svg|swift|toml|ts|tsx|txt|vol|vtk)$/.test(name)
    })
    rows.sort((a,b)=>Number(b.isDirectory())-Number(a.isDirectory())||(a.name<b.name?-1:1))
    for(const [i,file]of rows.entries()){
      const end=i===rows.length-1
      entries.push(prefix+(end?'└── ':'├── ')+file.name+(file.isDirectory()?'/':''))
      if(file.isDirectory())collect(path+file.name+'/',prefix+(end?'    ':'│   '))
    }
  }
  collect('','')
  return entries.join('\n')+'\n```'
}

function publish(name:string,begin:string,end:string,content:string) {
  const file=fileURLToPath(new URL('../../'+name,import.meta.url))
  const prior=readFileSync(file,'utf8')
  const start=prior.indexOf(begin),stop=prior.indexOf(end,start)
  if(start<0||stop<=start)throw Error('Missing section in '+name)
  const text=prior.slice(0,start)+content+'\n\n'+prior.slice(stop)
  if(text===prior)return
  if(!process.argv.includes('--write'))throw Error('Update '+name+' with npm run catalog -- --write')
  writeFileSync(file,text)
}

const {coverage,index,descriptions}=contents()
publish('human.md','| Category | Events | Runs |','### Depth of the experience',coverage)
publish('human.md','<a id="events-medicines">','<a id="credits">',descriptions)
publish('folder.md','```text\nHuman.exe/','</details>',projectTree())
publish('folder.md','<a id="files-medicines">','## Locating shared files',index)
console.log('Verified',library.size,'event references in',categories.size,'categories')
