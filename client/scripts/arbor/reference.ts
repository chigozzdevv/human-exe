import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

export const hash='98083124c28c093bfc345d4b9726461dbe13721913d8e713b26cab12cfe48931'

function fields(line:string):string[]{
  const row:string[]=[]
  let text='',quoted=false
  for(let i=0;i<line.length;i++){
    if(line[i]==='"'){
      if(quoted&&line[i+1]==='"'){text+='"';i++}
      else quoted=!quoted
    }else if(!quoted&&line[i]===','){
      row.push(text)
      text=''
    }else text+=line[i]
  }
  if(quoted)throw Error('Unclosed field in the vascular table')
  row.push(text)
  return row
}

export function vesselTable(path:string){
  const bytes=readFileSync(path)
  if(createHash('sha256').update(bytes).digest('hex')!==hash)throw Error('Unexpected HRA vascular reference')
  const [header,...lines]=bytes.toString('utf8').trim().split(/\r?\n/)
  const keys=fields(header)
  return lines.map(line=>{
    const row=fields(line)
    if(row.length!==keys.length)throw Error('Invalid HRA vessel '+row[1])
    return Object.fromEntries(keys.map((k,i)=>[k,row[i]]))
  })
}

function stem(s:string) {
  return s.toLowerCase().replace(/\b(the |set of |right |left |trunk of )/g,'')
    .replace(/arteries\b/g,'artery').replace(/veins\b/g,'vein')
    .replace(/\b(arch of aorta)\b/g,'aortic arch').replace('oesophageal','esophageal').trim()
}

export type Lineage={name:string,ancestors:string[],source:string}

export function registry(file:string) {
  const names=new Map<string,Map<string,Lineage>>()
  const rows=vesselTable(file)
  for(const r of rows) {
    const vein=['vein','venule','sinus'].includes(r.VesselType)
    if(!vein&&r.VesselType!=='artery')continue
    const tree=r.PathFromHeart.split(';').map(stem)
    const name=stem(r.Vessel)
    const source=r.Vessel
    const ancestors=tree.slice(0,-1).reverse().filter(n=>n&&n!==name)
    for(const labels of [r.Vessel,r.VesselBaseName,r.FullVesselNameList,r.TerminologiaAnatomica,r.ForBranchesSee]){
      for(const label of labels.split(';')){
        const term=stem(label)
        if(!term)continue
        const key=(vein?'v':'a')+term
        const matches=names.get(key)??new Map()
        matches.set(r.Vessel,{name,ancestors,source})
        names.set(key,matches)
      }
    }
  }
  return (label:string,vein:boolean):Lineage[]=>{
    const prefix=vein?'v':'a'
    const parts=label.split(' / ')
    return parts.map(part=>{
      const clean=stem(part)
      const matches=names.get(prefix+clean)
      const direct=matches?.get(part.toLowerCase())
      if(direct)return direct
      const side=part.toLowerCase().match(/\b(left|right)\b/)?.[0]
      const compare=[...matches?.values()??[]].filter(row=>{
        const candidate=row.source.match(/\b(left|right)\b/)?.[0]
        return !side||!candidate||candidate===side
      })
      const best=compare.find(v=>v.source===clean)??compare[0]
      if(best&&compare.every(v=>v.ancestors.join()===best.ancestors.join()))return best
      const suffix=clean.split(/\b(?:tributary|branch(?:es)?|part|division|segment) of /).at(-1)!
      return {name:clean,ancestors:suffix===clean?[]:[suffix],source:''}
    })
  }
}
