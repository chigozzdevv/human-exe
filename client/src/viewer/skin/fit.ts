import { CatmullRomCurve3,Matrix4,Raycaster,Vector3,type BufferGeometry } from 'three'
import type { Anatomy } from '../atlas/assets.ts'
import type { VascularModel } from '../flow/routes.ts'
import { contour } from './section.ts'
import type { Surface } from '../../simulation/surface.ts'
import { approach,ease,type Framing } from '../atlas/journey.ts'
import references from '../../../../data/parameters/muscle.json' with {type:'json'}

export function matchRim(link:BufferGeometry,section:BufferGeometry,enter:boolean,sides:number) {
  const a=link.getAttribute('position'),b=section.getAttribute('position')
  const an=link.getAttribute('normal'),bn=section.getAttribute('normal')
  const start=enter?a.count-sides:0,end=enter?0:b.count-sides
  const p=new Vector3().fromBufferAttribute(a,start),q=new Vector3()
  let offset=0,best=Infinity
  for(let i=0;i<sides;i++){
    const distance=p.distanceToSquared(q.fromBufferAttribute(b,end+i))
    if(distance<best){best=distance;offset=i}
  }
  for(let i=0;i<sides;i++){
    const j=end+(offset+i)%sides
    a.setXYZ(start+i,b.getX(j),b.getY(j),b.getZ(j))
    an.setXYZ(start+i,bn.getX(j),bn.getY(j),bn.getZ(j))
  }
}

function atHeight(branch:VascularModel['branches'][number],height:number) {
  let gap=Infinity,t=0
  const p=new Vector3()
  for(let i=1;i<400;i++) {
    branch.sample(i/400,p)
    const distance=Math.abs(p.y-height)
    if(distance<gap){gap=distance;t=i/400}
  }
  const r=branch.sample(t,p)
  return {p,r,t,branch}
}

export function surfaceFit(a:Anatomy,thigh=false) {
  const network=a.vessels!
  const anchor=new Vector3().fromArray(references[network.body][thigh?'thigh':'forearm'].l)
  const ray=new Raycaster(anchor.clone().add(new Vector3(.19,0,0)),new Vector3(-1,0,0),0,.19)
  const mesh=a.parts.get('skin')!
  const hit=ray.intersectObject(mesh,false)[0]
  if(!hit?.face)throw Error('No skin at the selected limb')
  const site=hit.point
  const x=hit.face.normal.clone().transformDirection(mesh.matrixWorld)
  if(x.x<0)x.negate()
  const z=x.clone().cross(new Vector3(0,1,0)).normalize()
  const y=z.clone().cross(x)
  const frame=new Matrix4().makeBasis(x,y,z).scale(new Vector3(1e-6,1e-6,1e-6)).setPosition(site)
  const local=(d:number,h:number,v=0)=>new Vector3(d,h,v).applyMatrix4(frame)
  const arterial=atHeight(network.branches.find(b=>b.to===(thigh?'lFoot':'lHand'))!,site.y+.019)
  const venous=atHeight(network.branches.find(b=>b.from===(thigh?'lAnkle':'lPalm'))!,site.y-.017)
  function vessel(enter:boolean){
    const node=enter?arterial:venous,k=enter?1:-1
    const p=[node.p,node.p.clone().lerp(anchor,.66).addScaledVector(y,k*.004),
      anchor.clone().lerp(site,.57).addScaledVector(y,k*.005),local(-5600,k*1520),local(-3050,k*457),local(-2210,k*338)]
    const curve=new CatmullRomCurve3(enter?p:p.reverse())
    curve.arcLengthDivisions=580
    return curve
  }
  return {id:a.id,frame,site,outline:contour(mesh,frame),anchor,x,z,arterial,venous,local,thigh,inlet:vessel(true),outlet:vessel(false)}
}

export type Skin=ReturnType<typeof surfaceFit>
export function windowAtSkin({phase:u,inspect,kind}:Surface) {
  if(kind==='adipose'){
    const weight=inspect?1:ease(u,.01,.194)*(1-ease(u,.816,1))
    const detail=inspect?1:ease(u,.217,.319)*(1-ease(u,.674,.806))
    return {weight,detail}
  }
  const introduced=kind==='patch'||kind==='injection'
  const weight=inspect?1:ease(u,-.24,.088)*(1-(introduced?ease(u,.86,1):ease(u,.926,1.298)))
  const detail=inspect?1:ease(u,.219,.344)*(1-ease(u,.688,.795))
  return {weight,detail}
}

export function skinPose(pose:Framing,aspect:number,value:Surface,region:Skin) {
  const {phase:u,kind}=value
  const {weight}=windowAtSkin(value)
  if(!weight)return pose
  const factor=1/Math.min(1,aspect**.78)
  const angle=Math.atan2(region.x.x,region.x.z)
  const open=approach(pose,region.anchor,.191*factor,weight,.43,-.08)
  const zoom=ease(u,-.04,.362)*(1-ease(u,.683,1.059))
  const near=ease(u,.319,.512)*(1-ease(u,.534,.728))
  const inlet=kind==='injection'||kind==='patch'
  const target=u<.5?region.inlet.getPointAt(ease(u,-.04,.218)):region.outlet.getPointAt(ease(u,.797,1.04))
  const pick=target.lerp(region.local(inlet?kind==='injection'?-2230:-580:-950,0),ease(u,.112,.305)*(1-ease(u,.695,.855)))
  const detail=approach(open,pick,.00322*factor,zoom,angle-1.31,.07)
  const d=kind==='thermal'?-215:kind==='injection'?-2580:kind==='patch'?-123:-1140+1180*ease(u,.49,.68)
  return approach(detail,region.local(d,0),.00132*factor,near,angle-1.14,-.12)
}
