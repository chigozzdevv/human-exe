import { CatmullRomCurve3,Vector3 } from 'three'
import type { Body } from '#player'
import type { VascularModel } from '../../src/viewer/flow/routes.ts'
import { scatter } from '../../src/viewer/flow/particles.ts'
import { coordinates,mm,space } from './space.ts'
import { triangles } from '../alignment/surface.ts'
import type { Anatomy } from '../../src/viewer/atlas/assets.ts'

type Bed=VascularModel['branches'][number]
type Knot={a:Vector3,v:Vector3,i:number,j:number}
const xyz=(x=0,y=0,z=0)=>new Vector3(x,y,z)
const mean=(a:Vector3,b:Vector3)=>a.clone().lerp(b,.5)
const random=(n:number)=>xyz().setFromSphericalCoords(1,Math.acos(2*scatter(n)-1),n*2.39996323)
type Tree={nodes:number[][],edges:number[][],organ:string}

export function grow(body:Body,bed:Bed,high:Anatomy,low:Anatomy):Tree {
  const ovarian=body==='female',circuit=bed.from
  const paired=circuit.endsWith('Gonad')
  const bladder=circuit.endsWith('Vesical')
  const target=bladder?'bladder':paired?(ovarian?'ovary_':'testis_')+circuit[0]:ovarian?'uterus':'prostate'
  const limits=[high,low].map(a=>space(triangles(a.parts.get(target)!)))
  const distant=bladder?ovarian?7.2:2.4:paired?ovarian?4.45:13:13.6
  const base=bladder?ovarian?.081:.041:paired?ovarian?.104:.182:.218
  const ward=circuit.startsWith('r')?-1:1
  function gap(p:Vector3,limit:number) {
    let n=paired?limit:Math.min(limit,p.x*ward-.085)
    for(const view of limits)n=view.gap(p,n)
    return n
  }
  const tree:Tree={organ:target,nodes:[],edges:[]}
  function knot(a:Vector3,v:Vector3):Knot {
    const i=tree.nodes.push(coordinates(a),coordinates(v))-2
    return {a,v,i,j:i+1}
  }
  const root=knot(mm(bed.stations[0].p),mm(bed.stations.at(-1)!.p))
  function add(i:number,j:number,r:number,points:Vector3[]) {
    tree.edges.push([i,j,+r.toFixed(4),...points.flatMap(coordinates)])
  }
  const whole=(p:Vector3,t:number)=>gap(p,t)>=t&&limits.every(g=>g.inside(p))
  const held:Vector3[]=[]
  let roll=73*bed.index
  const valid=(from:Vector3,to:Vector3,path:Vector3[],r:number)=>{
    if(from.distanceToSquared(to)<(r*2)**2)return false
    const arc=new CatmullRomCurve3([from,...path,to])
    const count=Math.max(10,Math.ceil(arc.getLength()/(r*1.48)))
    let prev=from
    for(let j=1;j<=count;j++){
      const point=arc.getPoint(j/count)
      const limit=r+.004+.55*point.distanceTo(prev)
      if(gap(point,limit)<limit)return false
      prev=point
    }
    return true
  }
  function split(from:Knot,heading:Vector3,depth:number,range:number,r:number) {
    const mid=mean(from.a,from.v)
    const axis=from.v.clone().sub(from.a).normalize()
    const points:{a:Vector3,v:Vector3,w:Vector3,score:number,axis:Vector3}[]=[]
    const start=roll
    roll+=127
    for(let j=0;j<(depth===0?126:22);j++){
      const raw=random(start+j)
      if(depth&&raw.dot(heading)<-.35)continue
      const dir=depth?raw.addScaledVector(heading,.89).normalize():raw
      if(Math.abs(dir.dot(axis))>.91)continue
      const offset=axis.clone().addScaledVector(dir,-.65*axis.dot(dir)).normalize()
      const span=(1.95+.54*scatter(start+j*2))*r
      const distance=range*(1.03+.49*scatter(start+j*5))
      const center=mid.clone().addScaledVector(dir,distance)
      if(!whole(center,r*2.2)||held.some(q=>q.distanceToSquared(center)<distance*distance*.37))continue
      const away=(center.lengthSq()-mid.lengthSq())/(2*mid.length()*distance)
      const score=gap(center,1.4*r)/r+scatter(start+j*11)+.15*away+(depth?.63*dir.dot(heading):0)
      points.push({a:center.clone().addScaledVector(offset,-span),v:center.clone().addScaledVector(offset,span),w:dir,axis:offset,score})
    }
    points.sort((a,b)=>b.score-a.score)
    let count=0
    for(const {a,v,w,axis:up} of points){
      const center=mean(a,v)
      const distance=mid.distanceTo(center)
      if(held.some(q=>q.distanceToSquared(center)<distance*distance*.42))continue
      const normal=xyz().crossVectors(w,up).normalize()
      const q=Math.cos(start+count)
      const aa=from.a.clone().lerp(a,.42).addScaledVector(normal,q*.128*distance)
      const vv=from.v.clone().lerp(v,.64).addScaledVector(normal,q*.14*distance)
      if(!valid(from.a,a,[aa],r)||!valid(from.v,v,[vv],r))continue
      const bend=[a.clone().addScaledVector(w,r*1.9),center.clone().addScaledVector(w,r*2.9),v.clone().addScaledVector(w,r*1.9)]
      if(!valid(a,v,bend,r*.53))continue
      const leaf=knot(a,v)
      held.push(center)
      add(from.i,leaf.i,r,[aa])
      add(leaf.j,from.j,r,[vv])
      const branches=depth<3?split(leaf,w,depth+1,range*.71,r*.744):0
      if(!branches)add(leaf.i,leaf.j,r*.53,bend)
      if(++count>=(depth?2:5))break
    }
    return count
  }
  split(root,xyz(),0,distant*.258,base)
  if(tree.nodes.length<12)throw Error('Insufficient regional branches at '+circuit)
  return tree
}
