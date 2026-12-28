import { Matrix4,Vector3 } from 'three'
import { chemicalFormula } from '../../src/simulation/molecular/composition.ts'
import { digest,rounded } from './compound.ts'
import { records } from './structure.ts'
import { polymer,type Chain } from './residue.ts'

export interface Extension {
  tail:{pdb:string,chain:string,sequence:string[],end:string}
  link:{residue:number,spacers:number,diacid:number}
  cid:number
  formula:string
  inchiKey:string
  citation:string
}

type Geometry={points:Vector3[],elements:string[],bonds:number[][]}
const radians=(x:number)=>x*Math.PI/180
const vector=(p:Vector3,q:Vector3)=>p.clone().sub(q).normalize()

function chain(pdb:string,key:string,text:string){
  const model=polymer({pdb,chains:[key]},text)
  const atoms=records(pdb,text).filter(a=>a.chain===key)
  const points=model.atoms.map(a=>new Vector3(...a.slice(1).map(Number)))
  const index=(seq:number,name:string)=>{
    const i=atoms.findIndex(a=>a.seq===seq&&a.atom===name)
    if(i<0)throw Error('Missing '+pdb+' '+key+' '+seq+' '+name)
    return i
  }
  const plane=(seq:number)=>{
    const c=points[index(seq,'C')]
    const x=vector(points[index(seq,'CA')],c)
    const z=x.clone().cross(vector(points[index(seq,'O')],c)).normalize()
    return new Matrix4().makeBasis(x,z.clone().cross(x),z).setPosition(c)
  }
  const last=Math.max(...atoms.map(a=>a.seq))
  if(atoms.length!==points.length||!Number.isInteger(last))throw Error('Missing peptide positions')
  return {model,atoms,index,points,plane,last}
}

function endGroup(model:Geometry,a:number,b:number,c:number,element:string,length:number,order=1){
  const center=model.points[b]
  const point=vector(center,model.points[a]).add(vector(center,model.points[c])).setLength(length).add(center)
  model.elements.push(element)
  model.bonds.push([b,model.points.length,order])
  return model.points.push(point)-1
}

function join(core:ReturnType<typeof chain>,source:ReturnType<typeof chain>,tail:Extension['tail']){
  const start=core.last
  const geometry:Geometry={points:core.points.slice(),elements:core.atoms.map(a=>a.el),bonds:core.model.bonds.slice()}
  if(!tail.sequence.length||source.last!==start+tail.sequence.length||
    core.atoms[core.index(start,'CA')].type!==source.atoms[source.index(start,'CA')].type||
    tail.sequence.some((type,i)=>source.atoms[source.index(start+i+1,'CA')].type!==type))
    throw Error('Incompatible terminal residue template')
  // Superpose the final carbonyl plane before transferring the missing residues.
  const fit=core.plane(start).multiply(source.plane(start).invert())
  const added=new Map<number,number>()
  source.atoms.forEach((atom,i)=>{
    if(atom.seq<=start||atom.atom==='OXT')return
    geometry.elements.push(atom.el)
    added.set(i,geometry.points.push(source.points[i].clone().applyMatrix4(fit))-1)
  })
  for(const [a,b,n]of source.model.bonds)if(added.has(a)&&added.has(b))geometry.bonds.push([added.get(a)!,added.get(b)!,n])
  const c=core.index(start,'C'),n=added.get(source.index(start+1,'N'))!
  if(Math.abs(geometry.points[c].distanceTo(geometry.points[n])-1.33)>.07)throw Error('Terminal junction length')
  geometry.bonds.push([c,n,1])
  const [alpha,carbon,oxygen]=['CA','C','O'].map(k=>added.get(source.index(source.last,k))!)
  const acid=tail.end==='acid'
  if(!acid&&tail.end!=='amide')throw Error('Invalid terminal group')
  endGroup(geometry,alpha,carbon,oxygen,acid?'O':'N',acid?1.31:1.33)
  return geometry
}

function place(a:Vector3,b:Vector3,c:Vector3,length:number,angle:number,rotation:number){
  const axis=vector(c,b)
  const normal=vector(a,b).projectOnPlane(axis).normalize().applyAxisAngle(axis,radians(rotation))
  return normal.multiplyScalar(length*Math.sin(radians(angle))).addScaledVector(axis,-length*Math.cos(radians(angle))).add(c)
}

// Rotamers are used only for isolated structures, never for the deposited binding contacts.
function graft(geometry:Geometry,origin:number[],link:Extension['link'],seed:number){
  const {diacid,spacers}=link
  const model={points:geometry.points.slice(),elements:geometry.elements.slice(),bonds:geometry.bonds.slice()}
  const {points,elements,bonds}=model
  const path=origin.slice()
  const extend=(element:string,length:number,angle:number,rotation:number)=>{
    const [a,b,c]=path.slice(-3)
    const site=place(points[a],points[b],points[c],length,angle,rotation)
    elements.push(element)
    bonds.push([c,points.length,1])
    const next=points.push(site)-1
    path.push(next)
    return next
  }
  const torsion=()=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    return (seed>>>29)<6?180:(seed>>>26)%2?65:-65
  }
  const acyl=()=>{
    const carbon=extend('C',1.33,122,torsion())
    const next=extend('C',1.52,116,180)
    endGroup(model,path.at(-3)!,carbon,next,'O',1.23,2)
  }
  for(let i=0;i<spacers;i++){
    acyl()
    for(let j=0;j<2;j++){
      extend('O',1.43,111,torsion())
      extend('C',1.43,112,torsion())
      extend('C',1.52,110,torsion())
    }
    extend('N',1.46,111,torsion())
  }
  acyl()
  const beta=extend('C',1.53,112,torsion())
  const alpha=extend('C',1.53,112,torsion())
  const nitrogen=extend('N',1.46,110,torsion())
  // Use the signed tetrahedral orientation of L-glutamate at the gamma-linked spacer.
  const center=points[alpha],v=vector(points[beta],center),u=vector(points[nitrogen],center)
  const branch=v.clone().add(u).setLength(-.58).add(v.clone().cross(u).setLength(.815)).setLength(1.52).add(center)
  const carboxyl=points.push(branch)-1
  elements.push('C')
  bonds.push([alpha,carboxyl,1])
  const oxygen=points.push(place(points[beta],center,branch,1.23,120,90))-1
  elements.push('O')
  bonds.push([carboxyl,oxygen,2])
  endGroup(model,alpha,carboxyl,oxygen,'O',1.31)
  acyl()
  for(let i=2;i<diacid;i++)extend('C',1.53,113,i%4?180:torsion())
  const extra=extend('O',1.31,117,torsion())
  endGroup(model,path.at(-3)!,path.at(-2)!,extra,'O',1.23,2)
  return model
}

function score({points,bonds}:Geometry,begin:number){
  let penalty=0
  const graph=points.map(()=>new Set<number>())
  for(const [a,b]of bonds){graph[a].add(b);graph[b].add(a)}
  for(let i=begin;i<points.length;i++){
    for(let j=0;j<i;j++){
      const d=points[i].distanceToSquared(points[j])
      if(d>10.89||graph[i].has(j))continue
      if([...graph[i]].some(k=>graph[k].has(j)))continue
      if(d<5.76)return Infinity
      penalty+=(3.3-Math.sqrt(d))**2
    }
  }
  return penalty
}

export function extended(ref:Pick<Chain,'pdb'|'chains'>&{extension:Extension},text:string,template:string){
  const {extension:spec,pdb}=ref
  const {tail,link}=spec
  const core=chain(pdb,ref.chains[0],text)
  const donor=chain(tail.pdb,tail.chain,template)
  if(core.atoms[core.index(link.residue,'CA')].type!=='LYS'||![link.residue,link.diacid,link.spacers].every(Number.isInteger)
    ||link.diacid<4||link.spacers<0||link.spacers>8||link.diacid>40)throw Error('Invalid acylated peptide')
  const start=join(core,donor,tail)
  const origin=['CD','CE','NZ'].map(k=>core.index(link.residue,k))
  let best=Infinity,solution:Geometry|undefined
  for(let i=0;i<96;i++){
    const model=graft(start,origin,link,i+1)
    const rank=score(model,core.points.length)
    if(rank<best){solution=model;best=rank}
  }
  if(!solution)throw Error('No clash-free extension for '+pdb)
  const {points,elements,bonds}=solution
  const offset=points.reduce((v,p)=>v.add(p),new Vector3()).divideScalar(points.length)
  const atoms=points.map((p,i)=>[elements[i],...p.sub(offset).toArray().map(rounded)])
  const sha256=digest([digest(text),digest(template),JSON.stringify([atoms,bonds])].join('/'))
  const model={atoms,bonds,pdb,sha256,modeled:{from:core.points.length,template:tail.pdb,cid:spec.cid,citation:spec.citation}}
  if(chemicalFormula({...model,name:pdb})!==spec.formula)throw Error('Inconsistent formula for '+pdb)
  return model
}
