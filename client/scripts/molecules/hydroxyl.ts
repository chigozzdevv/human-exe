import { Vector3 } from 'three'
import { digest,rounded } from './compound.ts'
import { dictionary } from './residue.ts'
import { table } from './structure.ts'

export interface Hydroxyl {
  name:string
  cid:number
  template:string
  methylene:string
  neighbors:[string,string]
  stereo:'R'|'S'
  sha256:string
}

export function hydroxyl(ref:Hydroxyl,source:string){
  const parent=dictionary(ref.template,source)
  const {atoms,bonds}=parent
  const names=table(source,'chem_comp_atom',['atom_id']).map(row=>row[0])
  const at=(index:number)=>new Vector3(...atoms[index].slice(1).map(Number))
  const center=names.indexOf(ref.methylene)
  const [second,third]=ref.neighbors.map(name=>names.indexOf(name))
  const around=bonds.filter(([i,j])=>i===center||j===center)
  const adjacent=around.map(([i,j])=>i===center?j:i)
  const h=adjacent.filter(i=>atoms[i][0]==='H')
  if(around.length!==4||h.length!==2||atoms[center][0]!=='C'||second===third||
    ![second,third].every(i=>adjacent.includes(i)&&atoms[i][0]==='C')||around.some(b=>b[2]!==1))
    throw Error('Check substitution site for '+ref.name)
  const p=at(center)
  const last=at(h[1])
  const determinant=at(h[0]).sub(last).dot(at(second).sub(last).cross(at(third).sub(last)))
  if(Math.abs(determinant)<.3)throw Error('Unresolved tetrahedron in '+ref.template)
  const hydrogen=h[Number((determinant<0)!==(ref.stereo==='R'))]
  const axis=at(hydrogen).sub(p).normalize()
  const oxygen=p.clone().addScaledVector(axis,1.43)
  const normal=axis.clone().cross(at(second).sub(p)).normalize()
  const alpha=(180-108.5)*Math.PI/180
  const tip=new Vector3()
  let best=-Infinity
  for(let i=0;i<72;i++){
    const v=normal.clone().applyAxisAngle(axis,i*Math.PI/36)
    const candidate=oxygen.clone().addScaledVector(axis,.96*Math.cos(alpha)).addScaledVector(v,.96*Math.sin(alpha))
    let gap=Infinity
    for(const [j,[element]] of atoms.entries())if(j!==hydrogen&&j!==center){
      const margin=element==='H'?1.1:1.55
      gap=Math.min(gap,candidate.distanceTo(at(j))-margin)
    }
    if(gap>best){best=gap;tip.copy(candidate)}
  }
  const link=around.find(([i,j])=>i===hydrogen||j===hydrogen)!
  atoms[hydrogen]=['H',...tip.toArray().map(rounded)]
  link[link[0]===hydrogen?0:1]=atoms.length
  bonds.push([atoms.length,hydrogen,1])
  atoms.push(['O',...oxygen.toArray().map(rounded)])
  return {cid:ref.cid,template:ref.template,atoms,bonds,sha256:digest(JSON.stringify([parent.sha256,atoms,bonds]))}
}
