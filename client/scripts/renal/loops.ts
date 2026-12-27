import {CatmullRomCurve3,Vector3,type BufferGeometry} from 'three'
import {queue} from '../../src/viewer/queue.ts'
import {at,field,point,steps} from './field.ts'
import {filtrationSites} from '../../src/viewer/renal/sites.ts'
import {extendVessel} from '../../src/viewer/renal/outlet.ts'

function tracer(d:Float32Array){
  const score=new Float64Array(d.length),prior=new Int32Array(d.length)
  const penalty=new Float32Array(d.length)
  function join(start:Vector3,end:Vector3) {
    const from=at(start),to=at(end)
    const open=queue<{id:number,g:number,total:number}>()
    score.fill(Infinity)
    score[from]=0
    open.push({id:from,g:0,total:0})
    while(open.heap.length){
      const {id,g}=open.pop()
      if(id===to)break
      if(score[id]<g)continue
      for(const {shift,length} of steps){
        const j=id+shift
        if(d[j]<1.51)continue
        const next=g+length*(1+8/(d[j]**3)+penalty[j])
        if(next>=score[j])continue
        score[j]=next
        prior[j]=id
        open.push({id:j,g:next,total:next+1.09*point(j).distanceTo(end)})
      }
    }
    if(!Number.isFinite(score[to]))throw Error('Unreachable capillary loop')
    const chain=[end]
    for(let i=prior[to];i!==from;i=prior[i])chain.push(point(i))
    chain.push(start)
    return chain.reverse()
  }
  const offsets:{shift:number,weight:number}[]=[]
  for(let z=-8;z<=8;z++)for(let y=-8;y<=8;y++)for(let x=-8;x<=8;x++) {
    const k=x*x+y*y+z*z
    if(k<=64)offsets.push({shift:at(new Vector3(.4*x,.4*y,.4*z))-at(new Vector3()),weight:260*Math.exp(-k*.092)})
  }
  function loop(from:Vector3,via:Vector3,to:Vector3){
    penalty.fill(0)
    const first=join(from,via)
    for(const p of first){
      if(p.distanceTo(via)<3.2)continue
      const center=at(p)
      for(const {shift,weight} of offsets)penalty[center+shift]=Math.max(weight,penalty[center+shift])
    }
    const path=first.concat(join(via,to).slice(1))
    for(let j=0;j<8;j++) {
      for(let k=1;k<path.length-1;k++){
        const p=path[k-1].clone().lerp(path[k+1],.5).lerp(path[k],.34)
        if(d[at(p)]>=1.51)path[k]=p
      }
    }
    const curve=new CatmullRomCurve3(path)
    const points=curve.getSpacedPoints(Math.ceil(curve.getLength()/.936))
    const fitted=new CatmullRomCurve3(points)
    const check=fitted.getSpacedPoints(points.length*10)
    if(check.some(p=>d[at(p)]<1.12))throw Error('Route left the lumen')
    return points.map(p=>p.toArray().map(v=>Math.round(v*1000)/1000))
  }
  return loop
}

export function glomerularPaths(capillaries:BufferGeometry,afferent:BufferGeometry,efferent:BufferGeometry){
  const d=field(capillaries)
  const loop=tracer(d)
  const inlet=.019,outlet=.068
  const start=extendVessel(afferent,true).lumen.getPointAt(inlet)
  const end=extendVessel(efferent,false).lumen.getPointAt(outlet)
  if(d[at(start)]<1.51||d[at(end)]<1.51)throw Error('Invalid arteriole entry point')
  const candidates:Vector3[]=[]
  for(let j=0;j<d.length;j++)if(d[j]>2.1){
    const p=point(j)
    if(p.length()>17&&p.y<11)candidates.push(p)
  }
  const routes=Array.from({length:14},(_,i)=>{
    const axis=new Vector3().setFromSphericalCoords(20,Math.acos(.59-1.56*(i+.5)/14),2.3999632*i)
    const cost=(p:Vector3)=>p.distanceToSquared(axis)-6*d[at(p)]
    const target=candidates.reduce((best,p)=>cost(p)<cost(best)?p:best)
    return loop(start,target,end)
  })
  const samples=routes.flatMap((route,path)=>{
    const curve=new CatmullRomCurve3(route.map(p=>new Vector3(...p)))
    return curve.getSpacedPoints(120).map((p,i)=>({p,path,fraction:i/120})).slice(9,112)
  })
  const t=new Vector3()
  const contacts=filtrationSites(capillaries).flatMap(site=>{
    const ray=site.clone().normalize()
    for(let r=site.length()+.44;r<24.7;r+=.22)if(d[at(t.copy(ray).multiplyScalar(r))])return []
    const candidates=samples.filter(({p})=>p.distanceToSquared(site)<8**2)
    candidates.sort((a,b)=>a.p.distanceToSquared(site)-b.p.distanceToSquared(site))
    const match=candidates.find(({p})=>{
      for(let j=1;j<=45;j++)if(!d[at(t.lerpVectors(p,site,j/50))])return false
      return true
    })
    if(!match)return []
    return [{site:site.toArray(),path:match.path,fraction:match.fraction}]
  })
  if(contacts.length<150)throw Error('Insufficient accessible filtration area')
  console.log(contacts.length,'filtration contacts')
  return {inlet,outlet,routes,contacts}
}
