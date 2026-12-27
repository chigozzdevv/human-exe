import { Vector3, type Mesh } from 'three'
import { catalog } from '../../src/viewer/atlas/catalog.ts'
import { outerShell, surface, triangles, vertices } from './surface.ts'

type Hull=ReturnType<typeof surface>
const corner=[0,1,2,3,4,5,6,7]
type Weight={n:number,d:Vector3}
const key=(x:number,y:number,z:number)=>x+4096*(y+4096*z)

function project(hull:Hull,p:Vector3,width:number,surfacePoint:Vector3,normal:Vector3) {
  const d=hull.nearest(p,surfacePoint,normal)
  const toward=surfacePoint.clone().sub(p)
  if(d>.0001) toward.normalize()
  else toward.copy(normal).negate()
  const q=surfacePoint.clone().addScaledVector(toward,width)
  if(hull.inside(q)) return q
  for(const factor of [1,.47,.18,.06]) {
    q.copy(surfacePoint).addScaledVector(normal,-width*factor)
    if(hull.inside(q)) return q
  }
  for(const axis of ['x','z','y'] as const) for(const sign of [1,-1]) {
    q.copy(surfacePoint)
    q[axis]+=.25*sign
    if(hull.inside(q)) return q
  }
  return surfacePoint.clone().addScaledVector(toward,.16)
}

export function field(scale:number) {
  const cells=new Map<number,Weight>()
  function corners(p:Vector3,callback:(code:number,w:number)=>void) {
    const x=p.x/scale,y=p.y/scale,z=p.z/scale
    const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z)
    for(const n of corner) {
      const a=i+(n&1),b=j+((n>>1)&1),c=k+((n>>2)&1)
      const weight=(1-Math.abs(x-a))*(1-Math.abs(y-b))*(1-Math.abs(z-c))
      if(weight>0) callback(key(a,b,c),weight)
    }
  }
  function move(p:Vector3,delta:Vector3) {
    corners(p,(code,w)=>{
      let cell=cells.get(code)
      if(!cell){cell={n:0,d:new Vector3()};cells.set(code,cell)}
      cell.n+=w
      cell.d.addScaledVector(delta,w)
    })
  }
  function apply(p:Vector3) {
    const amount=new Vector3()
    corners(p,(code,w)=>{
      const c=cells.get(code)
      if(c) amount.addScaledVector(c.d,w/(.18+c.n))
    })
    p.add(amount)
  }
  return {move,apply}
}

export function fit(parts:Map<string,Mesh>,reference:Mesh,female:boolean) {
  const skin=surface(outerShell(triangles(reference)))
  const selected=[...parts].filter(([name])=>{
    const {system}=catalog.get(name)!
    return (system==='muscles'||system==='skeleton'||name.startsWith('breast_')) &&
      !['skull','mandible','teeth','spine_cervical'].includes(name)
  })
  const groups=selected.map(([name,mesh])=>{
    const points=vertices(mesh)
    return {name,points,base:points.map(v=>v.clone()),faces:triangles(mesh,points)}
  })
  const points=groups.flatMap(g=>g.points)
  const atRisk=new Set(groups.filter(({points})=>points.some(p=>!skin.inside(p))).map(({name})=>name))
  const point=new Vector3(),normal=new Vector3()
  const correct=(p:Vector3,r:number)=>project(skin,p,r,point,normal)
  const outliers=new Set(points.filter(p=>!skin.inside(p)))
  const activeGroups=groups.filter(g=>atRisk.has(g.name)||g.faces.some(skin.intersects))
  const active=activeGroups.flatMap(g=>g.points)
  const nearby=active.filter(p=>outliers.has(p)||skin.nearest(p,point,normal,12)<12)
  if(female) for(const {name,points} of activeGroups) for(const p of points) {
    if(p.y<55 && p.z>60 && !name.startsWith('lower_leg')) {
      const t=Math.max(0,Math.min(1,(p.z-66)/31))
      const x=Math.abs(p.x),axis=x<123?110:x<140?128:x<152?143:x<163?156:166
      p.x+=Math.sign(p.x)*t*((axis-x)*.38-2.28)
      p.z-=t*5
      p.y+=(13-p.y)*t*.17
    }
    if(/^(gluteal|quadriceps|hamstrings|adductors)/.test(name) && Math.abs(p.x)>134) {
      p.x=Math.sign(p.x)*(134+32*Math.tanh((Math.abs(p.x)-134)/39))
    }
    if(p.y<1040 || p.y>1350)continue
    if(!/^(scapula|trapezius|rotator_cuff|shoulder_muscles|deltoid|chest_muscles)/.test(name))continue
    const edge=Math.abs(p.x),height=p.y,arm=name.startsWith('deltoid')
    const sx=Math.sign(p.x)
    const gate=Math.max(0,Math.min(1,(1255-height)/47))
    if(arm) {
      if(edge<151)p.x+=sx*gate*(151-edge)*.96
      if(height>1150 && height<1255)p.y+=gate*9
    } else {
      const fit=edge>96?96+27*Math.tanh((edge-96)/29):edge
      const leave=gate*Math.min(1,Math.max(0,(edge-98)/45))
      p.y+=leave*17
      p.x+=sx*gate*(fit-edge)
      p.z-=Math.max(0,p.z)*leave*.12
    }
  }
  for(const size of [13,9,6,3.6,2.3,1.6,1.2]) {
    const samples=field(size)
    let moved=0
    for(const p of nearby) {
      if(skin.inside(p)) continue
      samples.move(p,correct(p,Math.max(.55,size*.14)).sub(p))
      moved++
    }
    if(!moved) break
    for(const p of active)samples.apply(p)
  }
  const result:Record<string,number[]>={}
  let affected=0,penetrations=0,largest=0
  for(const {name,base,points,faces} of groups) {
    for(const p of points) if(!skin.inside(p)) p.copy(correct(p,.42))
    const edge=new Vector3(),sample=new Vector3()
    for(let pass=0;pass<21;pass++) {
      const moves=new Map<Vector3,Vector3>()
      let count=0
      for(const f of faces) {
        if(!skin.intersects(f))continue
        count++
        const vs=[f.a,f.b,f.c]
        const push=new Vector3()
        let focus=f.getMidpoint(new Vector3())
        for(let i=0;i<3;i++) {
          const start=vs[i],end=vs[(i+1)%3]
          for(let j=1;j<12;j++) {
            edge.lerpVectors(start,end,j/12)
            if(skin.inside(edge))continue
            const d=correct(edge,1.06).sub(edge)
            if(d.lengthSq()>push.lengthSq()){push.copy(d);focus.copy(edge)}
          }
        }
        if(female && focus.y>1100 && focus.y<1280 && Math.abs(focus.x)>97) {
          if(name.startsWith('deltoid'))push.set(1.1*Math.sign(focus.x),1.3,-.015*focus.z)
          else push.set(-.85*Math.sign(focus.x),1.65,-.018*focus.z)
        } else if(female && focus.y<50 && focus.z>84) {
          push.set(0,.07*(13-focus.y),-1.25)
        } else if(!push.lengthSq()) {
          skin.nearest(focus,sample,normal)
          push.copy(normal).multiplyScalar(-.67)
        }
        for(const p of vs) {
          const delta=push.clone()
          if(pass<8)delta.multiplyScalar(.8)
          if((moves.get(p)?.lengthSq()??0)<delta.lengthSq())moves.set(p,delta)
        }
      }
      if(!count)break
      for(const [p,d] of moves) {
        if(d.length()>2.1)d.setLength(2.1)
        sample.copy(p).add(d)
        if(skin.inside(sample))p.copy(sample)
        else {
          const next=correct(sample,.65)
          if(next.distanceTo(p)<4.5)p.copy(next)
          else if(female && p.y>1090 && p.y<1245 && Math.abs(p.x)>95) {
            next.copy(p).setY(p.y+1.6)
            if(skin.inside(next)) p.copy(next)
          }
        }
      }
    }
    const changes:number[]=[]
    for(const [i,p] of points.entries()){
      const original=base[i]
      const d=p.clone().sub(original).multiplyScalar(1000).round()
      if(!d.lengthSq()) continue
      changes.push(i,d.x,d.y,d.z)
      p.copy(original).addScaledVector(d,.001)
      largest=Math.max(largest,d.length()/1000)
      affected++
    }
    if(changes.length) result[name]=changes
    const outside=points.filter(p=>!skin.inside(p))
    const crossings=faces.filter(f=>skin.intersects(f))
    if(outside.length||crossings.length) console.log(name,outside.length,crossings.length)
    penetrations+=outside.length+crossings.length
  }
  console.log({original:outliers.size,affected,largest,penetrations})
  if(penetrations)throw Error('Unresolved atlas intersections')
  return result
}
