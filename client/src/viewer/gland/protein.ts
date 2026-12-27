import { Matrix4,Vector3 } from 'three'
import record from '../../../../data/parameters/pump.json' with {type:'json'}

export function protein(){
  const {atoms,ids,scale,cysteine,sulfur,split}=record
  const basis=new Matrix4().fromArray(record.basis)
  const radius=[1.7,1.55,1.52,1.8]
  const points=Array.from({length:atoms.length/4},(_,i)=>{
    const p=new Vector3().fromArray(atoms,4*i).multiplyScalar(scale)
    const type=atoms[i*4+3]
    return {p,type,r:radius[type],beta:i>=split,cys:cysteine.includes(i)}
  })
  const site=points[sulfur].p
  const shells=points.filter(({p})=>Math.abs(p.y)<25)
  const q=new Vector3()
  function occupied(x:number,z:number){
    for(const {p,r} of shells){
      if(q.set(x,p.y,z).distanceToSquared(p)<(r+3.7)**2)return true
    }
    return false
  }
  return {basis,points,site,occupied,ids,sulfur}
}
export type Protein=ReturnType<typeof protein>
