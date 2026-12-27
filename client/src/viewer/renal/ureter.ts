import { BufferGeometry, CatmullRomCurve3, CurvePath, Float32BufferAttribute, LineCurve3, Vector3 } from 'three'
import type { Body } from '#player'
import paths from '../../../../data/parameters/urinary.json' with {type:'json'}

const point=(p:number[])=>new Vector3(...p).multiplyScalar(.001)

export function ureter(body:Body,side:'l'|'r',overview=false){
  const data=paths[body][side]
  const course=data.course.map(point)
  const line=new CatmullRomCurve3(course)
  const length=line.getLength()
  const start=.0036/length,end=1-(body==='male'?.0078:.0047)/length
  const steps=overview?67:192,radial=overview?9:16
  const pts:Vector3[]=[],uv:number[]=[],shift:number[]=[],index:number[]=[]
  let last:number[]=[]
  function ring(loop:Vector3[],u:number){
    const origin=line.getPointAt(u)
    const next=loop.map((p,i)=>{
      uv.push(u,i/loop.length)
      shift.push(...p.clone().sub(origin).toArray())
      return pts.push(p)-1
    })
    const a=last.length,b=next.length
    if(a){
      const d=(offset:number)=>last.reduce((score,k,i)=>score+pts[k].distanceToSquared(pts[next[(Math.round(i*b/a)+offset)%b]]),0)
      let off=0
      for(let k=1;k<b;k++)if(d(k)<d(off))off=k
      next.push(...next.splice(0,off))
      let i=0,j=0
      while(i<a||j<b){
        const left=last[i%a],right=next[j%b]
        const advance=j===b||i<a&&(i+.5)*b<=(j+.5)*a
        if(advance)index.push(left,last[++i%a],right)
        else index.push(left,next[++j%b],right)
      }
    }
    last=next
  }
  ring(data.inlet.map(point).reverse(),0)
  const x=new Vector3(1,0,0),y=new Vector3()
  for(let i=0;i<=steps;i++){
    const u=start+(end-start)*i/steps
    const axis=line.getTangentAt(u),center=line.getPointAt(u)
    if(i===0)axis.subVectors(center,course[0]).normalize()
    if(i===steps)axis.subVectors(course.at(-1)!,center).normalize()
    x.addScaledVector(axis,-x.dot(axis)).normalize()
    y.crossVectors(axis,x)
    const taper=Math.exp(-u*26)+Math.exp(-(1-u)*28)
    const radius=.00131-.00027*taper-.00014*Math.exp(-900*(u-.61)**2)
    ring(Array.from({length:radial},(_,i)=>{
      const a=i*2*Math.PI/radial
      return center.clone().addScaledVector(x,Math.cos(a)*radius).addScaledVector(y,Math.sin(a)*radius)
    }),u)
  }
  ring(data.outlet.map(point),1)
  const wall=new BufferGeometry()
  wall.setAttribute('position',new Float32BufferAttribute(pts.flatMap(p=>p.toArray()),3))
  wall.setAttribute('uv',new Float32BufferAttribute(uv,2))
  wall.setAttribute('radial',new Float32BufferAttribute(shift,3))
  wall.setIndex(index)
  wall.computeVertexNormals()
  function drain(reservoir:Vector3){
    const canal=new CurvePath<Vector3>()
    const last=course.at(-1)!
    canal.add(line)
    canal.add(new LineCurve3(last,last.clone().lerp(reservoir,.56)))
    return canal
  }
  return {course,line,wall,drain}
}
