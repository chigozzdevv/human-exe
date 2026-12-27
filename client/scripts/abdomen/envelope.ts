import { MathUtils,Vector3,type Mesh } from 'three'
import { outerShell,surface,triangles } from '../alignment/surface.ts'
import type { Body } from '#player'

type Layer={angle:number,height:number,depth:number,width:number,radius:number,max:number,min:number}
export type MeshData={position:number[],index:number[]}
const step=2.35,arc=step/105
const cols=231,rows=190
const centre=-14
const nearby=[1,-1,cols,-cols]

export function envelope(body:Body,high:Map<string,Mesh>,low:Map<string,Mesh>):MeshData{
  const source=surface(triangles(high.get('abdominal_muscles')!))
  const skin=[high,low].map(a=>surface(outerShell(triangles(a.get('skin')!))))
  const female=body==='female'
  const flank=surface([high,low].flatMap(parts=>['liver','ribs_l','ribs_r','pelvis','sternum','diaphragm'].flatMap(key=>triangles(parts.get(key)!))))
  const breast=female?surface([high,low].flatMap(parts=>['breast_l','breast_r'].flatMap(key=>triangles(parts.get(key)!)))):null
  const edge=female?1118:1137
  const origin=new Vector3(),dir=new Vector3(),back=new Vector3()
  const point=(a:number,h:number,r:number)=>new Vector3(r*Math.sin(a),h,centre+r*Math.cos(a))
  const layers=new Map<number,Layer>()
  // Pair the two wall surfaces on the same rays to keep the lining inside its muscle.
  for(let i=0;i<cols*rows;i++){
    const angle=(i%cols-(cols-1)/2)*arc
    const height=Math.floor(i/cols)*step+856
    origin.set(0,height,centre)
    dir.set(Math.sin(angle),0,Math.cos(angle))
    const inside=source.distance(origin,dir)
    if(!Number.isFinite(inside))continue
    const radius=Math.min(skin[0].distance(origin,dir),skin[1].distance(origin,dir))
    if(!Number.isFinite(radius))throw Error('Open abdominal contour')
    const outside=220-source.distance(back.copy(origin).addScaledVector(dir,220),dir.negate())
    const d=radius-inside
    const u=MathUtils.smoothstep(height,879,921)*(1-MathUtils.smoothstep(height,edge,edge+42))
    const shift=u*MathUtils.smoothstep(Math.cos(angle),-.54,.19)
    const depth=Math.max(1.84,MathUtils.lerp(d,1.14+Math.max(0,d)*(female?.102:.18),shift))
    const width=MathUtils.clamp(outside-inside,1.02,Math.min(12,depth-.82))
    const support=flank.distance(back.copy(origin).addScaledVector(dir,-radius),dir)
    const max=support-1.25
    const bra=breast?.distance(origin,dir.negate())??Infinity
    const min=Math.max(.66,radius-bra+.91)
    layers.set(i,{angle,height,depth,width,radius,max,min})
  }

  for(let pass=0;pass<4;pass++){
    for(const [i,p]of layers){
      for(const h of nearby){
        const q=layers.get(i+h)
        if(!q)continue
        p.max=Math.min(p.max,p.radius-q.radius+q.max+1.26)
        p.min=Math.max(p.min,p.radius-q.radius+q.min-1.26)
      }
    }
  }
  for(const [i,p]of layers)if(p.max<p.min+.45)layers.delete(i)

  for(let pass=0;pass<7;pass++){
    const smoothing=new Map<number,Layer>()
    for(const [i,p] of layers){
      let radius=0,depth=0,width=0,n=0
      for(const delta of nearby){
        const q=layers.get(i+delta)
        if(!q)continue
        radius+=q.radius;depth+=q.depth;width+=q.width;n++
      }
      if(n<2)continue
      const next=Math.min(p.radius+.036,.55*p.radius+.45*radius/n)
      smoothing.set(i,{...p,radius:next,max:p.max+next-p.radius,min:p.min+next-p.radius,depth:.56*p.depth+.44*depth/n,width:.6*p.width+.4*width/n})
    }
    layers.clear()
    for(const [i,p] of smoothing)layers.set(i,p)
  }

  const position:number[]=[],index:number[]=[]
  const lookup=new Map<number,number>()
  function vertex(i:number){
    if(lookup.has(i))return lookup.get(i)!
    const {angle,height,depth:d,width:w,radius,min,max}=layers.get(i)!
    const depth=MathUtils.clamp(d,min+.4,max)
    const width=Math.min(w,depth-min)
    const id=position.length/3
    lookup.set(i,id)
    const inside=radius-depth
    position.push(...point(angle,height,inside+width).toArray(),...point(angle,height,inside).toArray())
    return id
  }
  const sides=new Map<number,[number,number]>()
  function side(a:number,b:number){
    if(!sides.delete(b*100000+a))sides.set(a*100000+b,[a,b])
  }
  function cell(i:number,j:number,k:number){
    if(!layers.has(i)||!layers.has(j)||!layers.has(k))return
    const a=vertex(i),b=vertex(j),c=vertex(k)
    index.push(a,b,c,c+1,b+1,a+1)
    side(a,b);side(b,c);side(c,a)
  }
  for(const i of layers.keys()){
    if(layers.has(i+cols+1)){
      cell(i,i+1,i+cols+1)
      cell(i,i+cols+1,i+cols)
    }else cell(i,i+1,i+cols)
    if(!layers.has(i-1))cell(i,i+cols,i+cols-1)
  }
  const border=position.slice()
  for(const [a,b]of sides.values()){
    index.push(a,a+1,b+1,b+1,b,a)
    for(let j=0;j<6;j++){
      const d=.19*(border[b*3+j]-border[a*3+j])
      position[a*3+j]+=d
      position[b*3+j]-=d
    }
  }
  return {position:position.map(p=>Math.round(p*10000)),index}
}
