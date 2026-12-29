import { CatmullRomCurve3,Vector3 } from 'three'
import type { Body } from '#player'
import { allocation } from '../../simulation/perfusion.ts'
import { models } from '../../simulation/circulation.ts'
import { perfusion } from '../flow/pressure.ts'
import { archive } from '#data'

type Bed = keyof typeof archive.anatomy[string]['plexus']

const point=(row:number[])=>new Vector3(...row).multiplyScalar(.001)
export function resolveBed(body:Body,from:Bed) {
  const {nodes,edges,organ}=archive.anatomy[body].plexus[from]
  const branch=models[body].find(e=>e.from===from)!
  const ml=allocation[body][branch.index].ml
  const positions=nodes.map(point)
  const links=edges.map(([a,b,mm,...control])=>{
    const via=[]
    for(let i=0;i<control.length;i+=3)via.push(point(control.slice(i,i+3)))
    const path=new CatmullRomCurve3([positions[a],...via,positions[b]])
    path.arcLengthDivisions=32
    const radius=.001*mm,length=path.getLength()
    return {a,b,radius,length,path,volume:Math.PI*radius*radius*length*1e6,
      share:0,flow:0,arrival:0,duration:0}
  })
  const total=links.reduce((s,l)=>s+l.volume,0)
  const p=new Float64Array(nodes.length)
  perfusion(links,p,0,1)
  const order=links.slice().sort((u,v)=>p[v.a]-p[u.a])
  const arrival=new Float64Array(p.length),input=new Float64Array(p.length)
  input[0]=1
  for(const link of order){
    const {a,b,flow}=link
    if(!(flow>0&&input[a]>0&&link.path.points[0]===positions[a]))throw Error('Invalid tissue perfusion at '+from)
    link.share=link.volume/total
    link.arrival=arrival[a]/input[a]
    link.duration=link.share/flow
    input[b]+=flow
    arrival[b]+=flow*(link.arrival+link.duration)
  }
  return {links,from,branch,organ,ml,positions,p,meanTransit:arrival[1]/input[1]}
}

export const bedNames = (body: Body) => Object.keys(archive.anatomy[body].plexus) as Bed[]
export type Site=ReturnType<typeof resolveBed>
