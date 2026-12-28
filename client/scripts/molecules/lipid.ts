import { Matrix4,Quaternion,Vector3 } from 'three'
import type { Compound } from '../../src/simulation/molecular/library.ts'
import { digest,rounded } from './compound.ts'
import { network } from './mapping.ts'

export type Lipid={name:string,cid:number,sha256:string,ester:{backbone:string,chains:(string|null)[]}}
type Atom={element:string,p:Vector3}
type Fragment={atoms:Atom[],bonds:number[][]}

function part(model:Compound) {
  if(model.charges?.length)throw Error('Expected neutral fragments')
  const atoms=model.atoms.map(([el,x,y,z])=>({element:String(el),p:new Vector3(+x,+y,+z)}))
  const linked=(i:number,el:string,n=1)=>model.bonds.flatMap(([a,b,k])=>{
    const j=i===a?b:i===b?a:-1
    return n===k&&atoms[j]?.element===el?[j]:[]
  })
  function keep(remove:Set<number>){
    const keys=new Map<number,number>()
    const retained=atoms.filter((_,i)=>{
      if(remove.has(i))return false
      keys.set(i,keys.size)
      return true
    })
    const bonds=model.bonds.flatMap(([a,b,n])=>keys.has(a)&&keys.has(b)?[[keys.get(a)!,keys.get(b)!,n]]:[])
    return {atoms:retained,bonds,keys}
  }
  function single(i:number,el:string,n=1){
    const v=linked(i,el,n)
    if(v.length!==1)throw Error('Invalid '+el+' connection in '+model.name)
    return v[0]
  }
  return {atoms,linked,keep,single}
}

function basis(x:Vector3,y:Vector3){
  x.normalize()
  const z=new Vector3().crossVectors(x,y).normalize()
  return new Matrix4().makeBasis(x,new Vector3().crossVectors(z,x),z)
}

function distance(a:Atom,b:Atom){
  const r=(el:string)=>el==='H'?.97:el==='C'?1.53:1.39
  const d=a.p.distanceToSquared(b.p)/(r(a.element)+r(b.element))**2
  return d>=1.05?0:d<.7?Infinity:(1.05-d)**2*40
}

function variants(acid:Compound,frame:Fragment,site:number,c:number,aim:Vector3){
  const {atoms,single,linked,keep}=part(acid)
  const carbons=atoms.flatMap(({element},i)=>element==='C'&&linked(i,'O',2).length&&linked(i,'O').length?[i]:[])
  if(carbons.length!==1)throw Error('Expected a carboxylic acid')
  const center=carbons[0],oh=single(center,'O'),oxo=single(center,'O',2)
  const tail=keep(new Set([oh,single(oh,'H')]))
  const delta=atoms[center].p.clone().sub(atoms[oh].p)
  const reference=basis(delta,atoms[oxo].p.clone().sub(atoms[center].p)).transpose()
  const origin=frame.atoms[site].p
  const backward=frame.atoms[c].p.clone().sub(origin).normalize()
  const side=new Vector3(1,0,0).cross(backward).normalize()
  const options=[]
  for(let i=0;i<36;i++){
    const dir=backward.clone().applyAxisAngle(side,116.5*Math.PI/180).applyAxisAngle(backward,i*Math.PI/18)
    const carbon=origin.clone().addScaledVector(dir,1.34)
    const turn=new Quaternion().setFromRotationMatrix(basis(dir,backward).multiply(reference))
    const fitted=tail.atoms.map(({element,p})=>({element,p:p.clone().sub(atoms[center].p).applyQuaternion(turn).add(carbon)}))
    let score=0
    for(const [k,a] of fitted.entries())for(const [j,b] of frame.atoms.entries()){
      if(j===site||j===c&&k===tail.keys.get(center))continue
      score+=distance(a,b)
    }
    if(!Number.isFinite(score))continue
    const direction=fitted.reduce((v,a)=>v.add(a.p),new Vector3()).divideScalar(fitted.length).sub(origin).normalize()
    options.push({site,index:tail.keys.get(center)!,atoms:fitted,bonds:tail.bonds,score:score+1-direction.dot(aim)})
  }
  if(!options.length)throw Error('No open ester orientation for '+acid.name)
  return options
}

export function lipid(ref:Lipid,models:Record<string,Compound>){
  const {backbone,chains}=ref.ester
  const template=models[backbone]
  const core=part(template)
  const mid=core.atoms.findIndex((a,i)=>a.element==='C'&&core.linked(i,'C').length===2)
  if(mid<0||chains.length!==3||!chains.some(Boolean))throw Error('Expected a glycerol backbone and three positions')
  const ends=core.linked(mid,'C')
  // Number the two terminal carbons by the signed volume at the central carbon.
  if(network(template).volume(mid,[core.single(mid,'O'),...ends])<0)ends.reverse()
  const positions=[ends[0],mid,ends[1]].map((c,i)=>({c,site:core.single(c,'O'),chain:chains[i]}))
  const frame=core.keep(new Set(positions.flatMap(({site,chain})=>chain?[core.single(site,'H')]:[])))
  const down=positions.reduce((d,{c,site})=>d.add(core.atoms[site].p).sub(core.atoms[c].p),new Vector3()).normalize()
  const options=positions.flatMap(({site,c,chain})=>chain?[variants(models[chain],frame,frame.keys.get(site)!,frame.keys.get(c)!,down)]:[])
  type Tail=typeof options[number][number]
  let best:Tail[]=[],limit=Infinity
  function choose(selected:Tail[],cost:number){
    if(selected.length===options.length){best=selected;limit=cost;return}
    for(const pose of options[selected.length]){
      let score=cost+pose.score
      if(score>=limit)continue
      for(const placed of selected){
        for(const a of placed.atoms){
          if(score>=limit)break
          for(const b of pose.atoms)score+=distance(a,b)
        }
      }
      if(score<limit)choose([...selected,pose],score)
    }
  }
  choose([],0)
  if(!best.length)throw Error('No clash-free orientation for '+ref.name)
  const {atoms,bonds}=frame
  for(const p of best){
    const offset=atoms.length
    bonds.push([p.site,p.index+offset,1],...p.bonds.map(([i,j,n])=>[i+offset,j+offset,n]))
    atoms.push(...p.atoms)
  }
  const xyz=atoms.map(({element,p})=>[element,...p.toArray().map(rounded)])
  return {cid:ref.cid,ester:ref.ester,atoms:xyz,bonds,sha256:digest(JSON.stringify([xyz,bonds]))}
}
