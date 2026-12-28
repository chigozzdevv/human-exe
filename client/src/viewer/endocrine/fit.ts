import type { VascularModel } from '../flow/routes.ts'
import { CatmullRomCurve3,Matrix4,Raycaster,Vector3 } from 'three'
import positions from '../../../../data/parameters/endocrine.json' with {type:'json'}
import type { Anatomy } from '../atlas/assets.ts'

const pancreasStation=.49
export type Organ='adrenal'|'pancreas'
function connect(network:VascularModel,organ:Organ) {
  const gland=organ==='adrenal'
  const key=gland?'adrenal_r':'pancreas'
  const site=new Vector3().fromArray(positions[network.body][key])
  const pick=(from:string,to:string,t:number)=>{
    const branch=network.branches.find(e=>e.from===from&&e.to===to)!
    const p=new Vector3()
    const r=branch.sample(t,p)
    return {branch,t,p,r}
  }
  const arterial=gland?pick('renal','rKidney',.54):pick('abdomen','spleen',pancreasStation)
  const venous=gland?pick('renalReturn','ivc',.316):pick('splenic','portal',.62)
  const axis=gland?-1:1
  const frame=new Matrix4().makeScale(axis*1e-6,1e-6,axis*1e-6).setPosition(site)
  const fit=(v:Vector3)=>v.clone().applyMatrix4(frame)
  const run=(dir:number,p:Vector3)=>{
    const corner=p.clone().lerp(site,.34)
    corner.z-=.002
    const path=[p,corner,corner.clone().lerp(site,.74),fit(new Vector3(796*dir,0,0)),fit(new Vector3(126*dir,0,0))]
    const curve=new CatmullRomCurve3(dir<0?path:path.reverse())
    curve.arcLengthDivisions=416
    return curve
  }
  return {key,organ,site,frame,arterial,venous,inlet:run(-1,arterial.p),outlet:run(1,venous.p)}
}

const connections=new WeakMap<VascularModel,Partial<Record<Organ,ReturnType<typeof connect>>>>()

export function supply(network:VascularModel,organ:Organ){
  let regions=connections.get(network)
  if(!regions)connections.set(network,regions={})
  return regions[organ]??=connect(network,organ)
}

export function locate(a:Anatomy,organ:Organ) {
  const region=supply(a.vessels!,organ)
  const {key,site}=region
  const part=a.parts.get(key)!
  const ray=new Raycaster(site.clone().add(new Vector3(0,0,.16)),new Vector3(0,0,-1))
  const hits=ray.intersectObject(part,false)
  let depth=0
  for(let k=1;k<hits.length;k+=2) {
    const front=hits[k-1].point,back=hits[k].point
    if(front.z>site.z&&back.z<site.z)depth=2*Math.min(front.z-site.z,site.z-back.z)
  }
  if(depth<.0008)throw Error('No interior of '+key)
  return {id:a.id,...region,part,depth}
}

export type Gland=ReturnType<typeof locate>
