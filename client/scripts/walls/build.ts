import { mkdirSync } from 'node:fs'
import lobule from '../../../data/parameters/lobule.json' with {type:'json'}
import { anatomy } from '../alignment/space.ts'
import { clearances, expand } from './clearance.ts'
import { load, positions, vascular } from '../vascular/source.ts'
import { components, patches, pairs, type Patch } from './regions.ts'
import { identify, sources } from './source.ts'
import { completion,inputs } from './branches.ts'
import { recover } from './restore.ts'
import { reduce, refine, weld } from './refine.ts'
import { contour, envelope } from './shell.ts'
import { space } from './space.ts'
import { gastric } from './gastric.ts'
import { passage } from './lumen.ts'
import { displace } from './viscera.ts'
import { portal } from './portal.ts'
import { axial } from './axial.ts'
import { archive, empty } from './pack.ts'
import { folder } from './archive.ts'

const [location,selection]=process.argv.slice(2)
if(selection&&!['female','male'].includes(selection))throw Error('Unknown anatomical reference '+selection)
if(!location)throw Error('Supply the BodyParts3D 4.0 is_a OBJ directory')
mkdirSync(folder,{recursive:true})
const male=await load('anatomy-male',false,true)
const model=sources(location,male,inputs)
const fixed=(n:number)=>Math.fround(Math.round(n*1e4)/1e7)*1000

for(const body of ['female','male'] as const) {
  if(selection&&body!==selection)continue
  const female=body==='female'
  const base=female?await load('anatomy-female',false,true):male
  const high=await load('anatomy-'+body,true),low=await load('overview-'+body,true)
  const originalBranches=completion(model,male,high,base)
  const groups=()=>new Map([...base.keys()].filter(vascular).map(key=>[key,empty()]))
  const detail=groups(),overview=groups()
  const frame=anatomy(high,high.get('skin')!,body,{},true)
  const broad=anatomy(low,(female?low:high).get('skin')!,body,{},true)
  const extra=await space(body)
  const barriers=frame.still.concat(broad.still).filter(o=>/skin|dermis|rib|sternum|spine|pelvis|sacrum|femur/.test(o.key)).map(w=>w.hull)
  const abdomen=gastric(body,barriers)
  const lines=portal('anatomy-'+body,high,extra)
  const flow=clearances(lines)
  const station=lines.find(b=>b.from==='gut')!.stations[0]
  const filled=passage(body,station)
  const {used,routes}=axial(body,model,high,{...frame,still:frame.still.concat(broad.still,extra)})
  const replaced=new Set<string>()
  let restored=0,gonads=0,dorsal=0,kidney=0
  function add(seed:Patch,key:string,id:string,restoredSource:boolean,vein:boolean,title?:string){
    const sets=components(seed.points,seed.faces)
    if(sets.length>1){
      for(const index of sets){
        const piece=weld(seed.points,index)
        if(piece.faces.length)add(piece,key,id,restoredSource,vein,title)
      }
      return
    }
    if(restoredSource)restored++
    const smooth=refine(seed)
    const fine=reduce(smooth,false)
    abdomen.align(id,fine)
    const axis=abdomen.axis(id)
    let moved=displace(fine,filled,barriers,axis)
    // The pelvic brim can require a second direction, which the final skeletal fit supplies.
    if(moved<0)moved=displace(fine,filled,[],axis)
    if(moved<0)throw Error('Unresolved digestive contact at '+body+' '+id)
    const registered=moved>0||[lobule.portal,lobule.artery,lobule.vein].includes(id)||axis
    const light=registered?fine:reduce(smooth,true)
    for(const part of new Set([fine,light])) {
      expand(part,flow.get(key))
      for(const p of part.points)p.set(fixed(p.x),fixed(p.y),fixed(p.z))
    }
    detail.get(key)!.add(fine,id,restoredSource,vein,false,title)
    overview.get(key)!.add(light,id,restoredSource,vein,false,title)
  }
  for(const [name,mesh]of base){
    if(!vascular(name))continue
    const fitted=positions(high.get(name)!)
    const tags=model.records.get(name)!
    const hits=female?pairs(male.get(name)!,mesh).map(i=>tags[i]):tags
    const pieces=patches(mesh).map(indices=>({indices,...identify(indices,hits)}))
    originalBranches.replace(name,pieces)
    for(const {indices,id,count,other}of pieces){
      const label=model.names.get(id)??''
      // The reference includes a duplicate liver segment in the abdominal vein mesh.
      if(/^hepatovenous segment\b/i.test(label))continue
      if(used.has(id)){replaced.add(id);continue}
      if(/testicular/.test(label)){gonads++;continue}
      if(female&&/penis/.test(label)){dorsal++;continue}
      let key=name
      if(name==='pulmonary_vessels'&&/renal/.test(label)){key='arteries_abdomen';kidney++}
      if(/penis/.test(label))key=(name.startsWith('ve')?'veins':'arteries')+'_pelvis'
      const vein=name.startsWith('ve')||/vein|venous|sinus/i.test(label)
      const grafts=originalBranches.component(id)
      const fit=weld(fitted,indices)
      if(!grafts&&!fit.faces.length)continue
      const original=!grafts&&count>=12&&!other&&pieces.filter(part=>part.id===id).length===1?
        recover(model,id,fit,indices,hits,fitted):undefined
      const title=grafts||count>=12&&!other?label:undefined
      for(const seed of grafts??[original??fit])add(seed,key,id,!!original||!!grafts,vein,title)
    }
  }
  for(const {id,key}of originalBranches.additions){
    const label=model.names.get(id)||'Branch of right middle cerebral artery'
    const branches=originalBranches.component(id)
    if(!branches?.length)throw Error('Duplicate vessel '+id)
    for(const seed of branches)add(seed,key,id,true,/vein|venous|sinus/i.test(label),label)
  }
  originalBranches.check()
  if(replaced.size!==used.size)throw Error('Missing trunk '+[...used.difference(replaced)].join(', '))
  for(const {key,axis,id,vein} of routes){
    const curved=key.startsWith('carotid')||key==='aorta'||key.startsWith('vena_')
    const label=[...new Set(id.split('+').map(part=>model.names.get(part)))].join(' / ')
    const core=key==='aorta'?envelope(axis,.63,.088):undefined
    detail.get(key)!.add(core??(curved?envelope(axis,.84,.125):contour(axis,24)),id,false,vein,true,label)
    overview.get(key)!.add(core??(curved?envelope(axis,.88,.21):contour(axis,16)),id,false,vein,true,label)
  }
  if(gonads!==4||dorsal!==(female?7:0)||kidney!==7)throw Error('Unexpected source anatomy '+[gonads,dorsal,kidney].join())
  console.log(body,restored,'restored',gonads,'gonadal replacements',dorsal,'incompatible components',kidney,'renal corrections')
  archive(body,lines,false,frame,detail)
  archive(body,lines,true,broad,overview,detail)
}
