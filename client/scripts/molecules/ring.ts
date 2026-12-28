import { Quaternion,Vector3 } from 'three'
import { digest,rounded,type conformer } from './compound.ts'

type Model=ReturnType<typeof conformer>

export function transRing(model:Model,ring:number[]){
  const {atoms,bonds}=model
  const invalid=()=>new Error('Invalid 1,4-disubstituted cyclohexane in '+model.cid)
  if(ring.length!==6||new Set(ring).size!==6||!ring.every((i,k)=>atoms[i]?.[0]==='C'&&
    bonds.some(([a,b,n])=>n===1&&(a===i&&b===ring[(k+1)%6]||b===i&&a===ring[(k+1)%6]))))throw invalid()
  const points=atoms.map(([,x,y,z])=>new Vector3(x,y,z))
  const links=atoms.map(()=>new Set<number>())
  for(const [a,b]of bonds){links[a].add(b);links[b].add(a)}
  const axis=new Vector3()
  for(const [k,i]of ring.entries())axis.add(points[i].clone().cross(points[ring[(k+1)%6]]))
  if(axis.length()<1)throw invalid()
  axis.normalize()
  function branch(i:number){
    const off=[...links[i]].filter(a=>!ring.includes(a))
    const h=off.find(a=>atoms[a][0]==='H'),j=off.find(a=>atoms[a][0]!=='H')
    if(off.length!==2||h==null||j==null)throw invalid()
    const base=points[i]
    const heavy=points[j].clone().sub(base),light=points[h].clone().sub(base)
    const side=axis.dot(heavy.clone().normalize())
    if(Math.abs(side)<.1||side*axis.dot(light)>=0)throw invalid()
    return {i,j,h,base,heavy,light,side}
  }
  const a=branch(ring[0]),b=branch(ring[3])
  if(a.side*b.side<0)throw Error('Ring is already trans in '+model.cid)
  const {i,j,h,base,heavy,light}=Math.abs(a.side)>Math.abs(b.side)?a:b
  const group=new Set([j])
  for(const n of group)for(const k of links[n]){
    if(k===i)continue
    if(ring.includes(k))throw invalid()
    group.add(k)
  }
  // Exchange the axial substituent and hydrogen with a rigid rotation of the attached group.
  const target=light.clone().normalize(),origin=heavy.clone().normalize()
  const turn=new Quaternion().setFromUnitVectors(origin,target)
  points[h]=base.clone().addScaledVector(origin,light.length())
  const radii:Record<string,number>={H:1.1,C:1.7,N:1.55,O:1.52,S:1.8}
  const fixed=points.flatMap((_,k)=>group.has(k)||k===i?[]:[k])
  const branchAtoms=[...group]
  let best=Infinity,result:Vector3[]=[]
  for(let step=0;step<120;step++){
    const rotation=new Quaternion().setFromAxisAngle(target,step*Math.PI/60).multiply(turn)
    const trial=branchAtoms.map(k=>points[k].clone().sub(base).applyQuaternion(rotation).add(base))
    let penalty=0
    for(const [n,p]of trial.entries())for(const k of fixed){
      const m=branchAtoms[n]
      if(m===j&&links[i].has(k))continue
      const contact=(radii[atoms[m][0]]??1.7)+(radii[atoms[k][0]]??1.7)
      penalty+=(contact/p.distanceTo(points[k]))**12
    }
    if(penalty<best){best=penalty;result=trial}
  }
  if(!Number.isFinite(best))throw invalid()
  for(const [n,k]of branchAtoms.entries())points[k]=result[n]
  if(branch(ring[0]).side*branch(ring[3]).side>=0)throw invalid()
  const moved=points.map((p,k)=>[atoms[k][0],rounded(p.x),rounded(p.y),rounded(p.z)] as const)
  return {...model,trans:ring,atoms:moved,sha256:digest(JSON.stringify([model.sha256,ring,moved]))}
}
