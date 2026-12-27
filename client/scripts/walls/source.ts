import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { Vector3, type Mesh } from 'three'
import { positions, vascular } from '../vascular/source.ts'

export type Hit={id:string,index:number,error:number}
const hash=(i:number,j:number,k:number)=>i*8e8+j*2e4+k

export function sources(path:string,base:Map<string,Mesh>,include=new Set<string>()) {
  const table=new Map<number,{tag:Hit,p:Vector3}[]>()
  const records=new Map<string,Hit[]>()
  for(const [name,m] of base) {
    if(!vascular(name))continue
    const tags:Hit[]=[]
    for(const p of positions(m)) {
      const label=hash(Math.floor(p.x*4),Math.floor(p.y*4),Math.floor(p.z*4))
      const tag={id:'',index:-1,error:.052**2}
      const entries=table.get(label)??[]
      entries.push({p,tag})
      tags.push(tag)
      table.set(label,entries)
    }
    records.set(name,tags)
  }
  const points=new Map<string,Vector3[]>()
  const names=new Map<string,string>(),volumes=new Map<string,number>()
  const input=(id:string)=>readFileSync(join(path,id+'.obj'),'utf8')
  for(const file of readdirSync(path).sort()) {
    if(!/^FJ\d+M?\.obj$/.test(file))continue
    const id=file.slice(0,-4),content=input(id)
    const name=content.match(/^# English name : *(.*)$/m)?.[1].trim()??''
    if(!include.has(id)&&name&&!/arter|vein|portal|aort|trunk|venous|plexus|cava|sinus|palmar arch|plantar arch|branch|tributar|hepatovenous/i.test(name))continue
    const source:Vector3[]=[]
    let matches=0
    for(const row of content.split('\n')){
      if(!row.startsWith('v '))continue
      const [,x,y,z]=row.split(/\s+/).map(Number)
      const q=new Vector3(x+.648,z+78.111,-y-100.768)
      const a=Math.floor(q.x*4),b=Math.floor(q.y*4),c=Math.floor(q.z*4)
      const index=source.push(q)-1
      for(let i=a-1;i<=a+1;i++)for(let j=b-1;j<=b+1;j++)for(let k=c-1;k<=c+1;k++){
        const cell=table.get(hash(i,j,k))
        if(!cell)continue
        for(const {p,tag} of cell) {
          const d=q.distanceToSquared(p)
          if(d>=tag.error)continue
          tag.id=id
          tag.index=index
          tag.error=d
          matches++
        }
      }
    }
    if(matches||include.has(id)){
      points.set(id,source)
      names.set(id,name)
      const volume=Number(content.match(/^# Volume\(cm3\): *([\d.]+)/m)?.[1])
      if(volume>0)volumes.set(id,volume*1000)
    }
  }
  function faces(id:string){
    const index:number[]=[]
    for(const row of input(id).split('\n')) {
      if(!row.startsWith('f '))continue
      const list=row.trim().split(/\s+/).slice(1).map(t=>parseInt(t,10)-1)
      for(let i=2;i<list.length;i++)index.push(list[0],list[i-1],list[i])
    }
    return index
  }
  return {names,points,records,faces,volumes,input}
}

export function identify(indices:number[],hits:Hit[]) {
  const unique=new Set(indices),groups=new Map<string,number>()
  for(const i of unique){
    const id=hits[i]?.id
    if(id)groups.set(id,(groups.get(id)??0)+1)
  }
  const [[id='',count=0]=[],second]=[...groups].sort((a,b)=>b[1]-a[1])
  const total=unique.size
  return {id,count,total,other:second?.[1]??0}
}
