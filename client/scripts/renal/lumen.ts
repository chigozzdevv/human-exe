import { MeshoptSimplifier as simplify } from 'meshoptimizer'
import { Vector3 } from 'three'
import { cuff,meshData,rings,trim,type Surface } from '../../src/viewer/flow/collar.ts'
import { envelope } from '../../src/viewer/flow/envelope.ts'
import { gates } from '../../src/viewer/renal/links.ts'
import type { glomerulus } from '../../src/viewer/renal/tuft.ts'

type Filter=Awaited<ReturnType<typeof glomerulus>>

function reduce(surface:Surface,target:number){
  const vertices=Float32Array.from(surface.points.flatMap(v=>v.toArray()))
  const [ids]=simplify.simplify(Uint32Array.from(surface.index),vertices,3,target*3,.0023,['LockBorder'])
  const points:Vector3[]=[],map=new Map<number,number>()
  const index=Array.from(ids,i=>{
    if(!map.has(i))map.set(i,points.push(surface.points[i])-1)
    return map.get(i)!
  })
  return {points,index}
}

function orient(loop:Vector3[],p:Vector3,axis:Vector3) {
  const a=new Vector3(),b=new Vector3(),n=new Vector3()
  for(const [i,v]of loop.entries()){
    a.subVectors(v,p)
    b.subVectors(loop[(i+1)%loop.length],p)
    n.add(a.cross(b))
  }
  if(n.dot(axis)<0)loop.reverse()
}

export function lumen(g:Filter){
  const {paths,aff,vein}=g.model
  const sites:{p:Vector3,t:number}[]=[]
  const links:{a:Vector3,b:Vector3,r:number,end:number}[]=[]
  for(const path of paths){
    const {i,j,start,endLoop,endEff,endStem,reunion,length}=path
    function stretch(a:number,b:number,from:number,to:number,r:number,end=r) {
      const count=Math.ceil((b-a)/.57)
      let origin=path.blood(a,new Vector3())
      for(let k=1;k<=count;k++){
        const t=k/count
        const p=path.blood(a+(b-a)*t,new Vector3())
        sites.push({p,t:from+(to-from)*t})
        links.push({a:origin,b:p,r:r+(end-r)*(k-1)/count,end:r+(end-r)*t})
        origin=p
      }
    }
    if(!i&&!j)stretch(0,start,0,.184,3.11,2.56)
    if(!j)stretch(start,endLoop,.184,.446,1.02)
    if(!i&&!j){
      stretch(endLoop,endEff,.446,.651,2.35,2.68)
      stretch(endEff,endStem,.651,.717,2.68,2.27)
      stretch(reunion,length,.92,1,2.35,2.958)
    }
    if(!i)stretch(endStem,reunion,.717,.92,1.39)
  }
  const skin=envelope(links,.52)
  let surface=meshData(skin)
  skin.dispose()
  for(const path of [aff,vein]){
    const p=path.getPointAt(1),axis=path.getTangentAt(1)
    const plane=p.dot(axis)-5.45
    surface=trim(surface,q=>plane-q.dot(axis))
  }
  const edges=rings(surface)
  if(edges.length!==2)throw Error('Expected two renal blood openings')
  for(const kind of ['inlet','outlet'] as const){
    const path=kind==='inlet'?aff:vein
    const p=path.getPointAt(1),axis=path.getTangentAt(1)
    const edge=edges.find(ids=>surface.points[ids[0]].distanceTo(p)<7.5)
    if(!edge)throw Error('Missing renal '+kind)
    const border=gates(g,kind)[1]
    orient(border,p,axis)
    cuff(surface,edge.reverse(),border.map(v=>surface.points.push(v)-1))
  }
  const clean=reduce(surface,10300)
  const ports=rings(clean).sort((a,b)=>b.length-a.length)
  if(ports.length!==2||ports[0].length!==110||ports[1].length!==34)throw Error('Unexpected renal lumen ends')
  const phase=clean.points.map(q=>{
    let d=Infinity,t=0
    for(const v of sites){
      const a=v.p.distanceToSquared(q)
      if(a<d){t=v.t;d=a}
    }
    return Math.round(t*1024)
  })
  return {points:clean.points.flatMap(v=>v.toArray().map(x=>Math.round(x*10000))),index:clean.index,ports,phase}
}
