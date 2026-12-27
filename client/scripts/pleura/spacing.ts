import { Vector3 } from 'three'
import type { surface } from '../alignment/surface.ts'

type Shell=ReturnType<typeof surface>
type Airspace={air:Shell,blood:Shell,lung:Shell}
type Barrier={stem:Stem,t:number,limit:number,wall:Shell,sign:number,source:Vector3,slack:number}

// Redirect a daughter before relaxation when its original chord crossed the main airway.
function redirect(stems:Stem[],wall:Shell){
  const p=new Vector3(),q=new Vector3(),normal=new Vector3()
  for(const {a,b,base,tip} of stems){
    if(!a.mass)continue
    const length=a.p.distanceTo(b.p)
    const count=Math.ceil(length/.21)
    for(let i=1;i<=count;i++){
      const t=i/count
      p.lerpVectors(a.p,b.p,t)
      const r=base+(tip-base)*t+.07
      if(wall.nearest(p,q,normal,r)<r){
        b.p.lerp(a.p,1-Math.max(.06,(i-1)/count))
        break
      }
    }
  }
}

function clearance(stems:Stem[],space:Airspace){
  const p=new Vector3(),hit=new Vector3(),normal=new Vector3(),delta=new Vector3()
  const rules:Barrier[]=[]
  for(const stem of stems){
    const {a,b,base,tip}=stem
    const length=a.p.distanceTo(b.p)
    const count=Math.ceil(length/Math.max(.32,base*.86))
    function add(wall:Shell,t:number,margin:number,sign=1){
      const radius=base+(tip-base)*t
      const source=a.p.clone().lerp(b.p,t)
      const limit=radius*1.21+margin
      const d=wall.nearest(source,hit,normal,limit+4)
      if(d>=limit+4)return
      const slack=d===0?0:Math.max(0,d-limit-.025)
      rules.push({stem,wall,t,limit,sign,source,slack})
    }
    for(let j=1;j<=count;j++){
      const t=j/count
      if(a.mass||t>=.555)add(space.air,t,.146)
      add(space.blood,t,.166)
      add(space.lung,t,.22,-1)
    }
    if(!a.mass)add(space.air,.551,.184)
  }
  return function constrain(reset:boolean){
    for(const rule of rules){
      const {stem:{a,b},wall,t,limit,sign,source}=rule
      p.lerpVectors(a.p,b.p,t)
      if(!reset&&source.distanceToSquared(p)<rule.slack**2)continue
      source.copy(p)
      const d=wall.nearest(p,hit,normal,limit+1.55)
      const outside=d>=limit+1.55||delta.subVectors(p,hit).dot(normal)*sign>=0
      rule.slack=outside?Math.max(0,d-limit-.01):0
      if(outside&&d>=limit)continue
      if(d<.000001)delta.copy(normal).multiplyScalar(sign)
      else delta.multiplyScalar((outside?1:-1)/d)
      const gap=outside?limit-d:limit+d
      const force=Math.min(.29,.53*gap/(a.mass*(1-t)**2+t*t+.001))
      a.p.addScaledVector(delta,(1-t)*a.mass*force)
      b.p.addScaledVector(delta,t*force)
    }
  }
}

type Node={p:Vector3,rest:Vector3,mass:number}
type Stem={a:Node,b:Node,base:number,tip:number,lo:Vector3,hi:Vector3,d:Vector3,id:number}

function vertex(p:Vector3,mass=0):Node{
  return {p,rest:p.clone(),mass}
}

const unit=(v:number)=>Math.min(1,Math.max(0,v))

export function separate(rows:number[],starts:Vector3[],space:Airspace){
  const roots=starts.map(p=>vertex(p.clone())),stems:Stem[]=[],forks:Stem[][]=[]
  for(let i=0;i<rows.length;i+=7){
    const p=new Vector3(.01*rows[i+2],1200+.01*rows[i+3],.01*rows[i+4])
    const k=rows[i+1],a=k<0?roots[rows[i]]:stems[k].b
    const base=rows[i+5]*.001,tip=.001*Math.abs(rows[i+6])
    const stem={id:stems.length,a,b:vertex(p,1),base,tip,d:new Vector3(),lo:new Vector3(),hi:new Vector3()}
    if(k>=0)forks[k].push(stem)
    stems.push(stem)
    forks.push([])
  }
  const u=new Vector3(),v=new Vector3(),w=new Vector3(),dir=new Vector3()
  function angle(o:Node,a:Node,b:Node,limit:number){
    const x=u.subVectors(a.p,o.p).length(),y=v.subVectors(b.p,o.p).length()
    u.divideScalar(x)
    v.divideScalar(y)
    const cosine=u.dot(v)
    if(cosine<=limit)return
    dir.copy(u)
    u.multiplyScalar(-cosine).add(v).divideScalar(x)
    v.multiplyScalar(-cosine).add(dir).divideScalar(y)
    w.addVectors(u,v).negate()
    const step=-Math.min(.28*Math.min(x,y)/Math.max(u.length(),v.length(),w.length()),
      .86*(cosine-limit)/(a.mass*u.lengthSq()+b.mass*v.lengthSq()+w.lengthSq()+1e-13))
    o.p.addScaledVector(w,step)
    a.p.addScaledVector(u,step*a.mass)
    b.p.addScaledVector(v,step*b.mass)
  }
  function spacing(f:Stem,g:Stem){
    if(f.b===g.a||g.b===f.a||f.a===g.a)return
    const p=f.d,q=g.d
    const delta=u.subVectors(f.a.p,g.a.p)
    const a=p.lengthSq(),c=q.lengthSq(),b=p.dot(q)
    const d=p.dot(delta),e=q.dot(delta)
    const det=a*c-b*b
    let s=det<1e-10?0:unit((b*e-c*d)/det)
    const t=unit((e+b*s)/c)
    s=unit((b*t-d)/a)
    const gap=delta.addScaledVector(p,s).addScaledVector(q,-t).length()
    const required=.078+1.277*(f.base+(f.tip-f.base)*s+g.base+(g.tip-g.base)*t)
    if(gap>=required)return
    if(gap<.000001)u.crossVectors(p,q).normalize()
    else u.divideScalar(gap)
    const weight=f.a.mass*(1-s)**2+s*s+g.a.mass*(1-t)**2+t*t
    const force=Math.min(.26,.51*(required-gap)/(weight+.001))
    f.a.p.addScaledVector(u,(1-s)*f.a.mass*force)
    f.b.p.addScaledVector(u,s*force)
    g.a.p.addScaledVector(u,-(1-t)*g.a.mass*force)
    g.b.p.addScaledVector(u,-t*force)
  }
  const scan=stems.slice()
  let shift:ReturnType<typeof clearance>|undefined
  // Separate siblings first, then refit against nearby walls and recheck any redirected daughters.
  const relax=96,refit=202
  for(let step=0;step<268;step++){
    if(step===relax||step===refit){
      if(step===refit)redirect(stems,space.air)
      for(const {b} of stems)b.rest.copy(b.p)
      shift=clearance(stems,space)
    }
    for(const [k,list] of forks.entries()){
      const {a,b,base,d}=stems[k]
      const length=d.subVectors(b.p,a.p).length()
      const minimum=shift&&!a.mass?5.46:Math.max(.56,base*3.95)
      if(length<minimum){
        const push=(minimum-length)/((a.mass+1)*length)
        a.p.addScaledVector(d,-push*a.mass)
        b.p.addScaledVector(d,push)
      }
      if(list.length===2)angle(b,list[0].b,list[1].b,.477)
      for(const child of list)angle(b,a,child.b,.053)
    }
    for(const {a,b,base,d,lo,hi}of stems){
      d.subVectors(b.p,a.p)
      const radius=base*1.31+.061
      lo.copy(a.p).min(b.p).addScalar(-radius)
      hi.copy(a.p).max(b.p).addScalar(radius)
    }
    scan.sort((a,b)=>a.lo.x-b.lo.x)
    for(let i=0;i<scan.length;i++){
      const f=scan[i]
      for(let k=i+1;k<scan.length;k++){
        const g=scan[k]
        if(g.lo.x>f.hi.x)break
        if(f.hi.y<g.lo.y||f.lo.y>g.hi.y||f.hi.z<g.lo.z||f.lo.z>g.hi.z)continue
        spacing(f,g)
      }
    }
    if(shift&&step%2===1)shift(step===relax+1||step===refit+1)
    for(const {b}of stems){
      b.p.lerp(b.rest,step<67?.013:shift&&step<153?.008:0)
      const d=u.subVectors(b.p,b.rest).length()
      const limit=shift?4:2.24
      if(d>limit)b.p.copy(b.rest).addScaledVector(u,limit/d)
    }
  }
  for(const {b:{p},id}of stems){
    rows[7*id+2]=Math.round(p.x*100)
    rows[7*id+3]=Math.round(p.y*100)-120000
    rows[7*id+4]=Math.round(p.z*100)
  }
}
