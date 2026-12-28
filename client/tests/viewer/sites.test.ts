
import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { library,find } from '#events'
import { origin } from '../../scripts/molecules/origin.ts'
import { bindingSite } from '../../src/simulation/sites.ts'
import sources from '../../../studio/assets/bindings/sites.json' with {type:'json'}
import comparison from '../../../data/parameters/receptor.json' with {type:'json'}

test('source attribution distinguishes the binding region from fusion partners and expression hosts',()=>{
  const text=`
_struct_asym.id A
_struct_asym.entity_id 1
#
loop_
_entity_src_gen.entity_id
_entity_src_gen.pdbx_beg_seq_num
_entity_src_gen.pdbx_end_seq_num
_entity_src_gen.pdbx_gene_src_scientific_name
_entity_src_gen.pdbx_host_org_scientific_name
1 1 79 'Homo sapiens' 'Trichoplusia ni'
1 80 132 'Escherichia coli' 'Trichoplusia ni'
1 133 201 'Homo sapiens' 'Trichoplusia ni'
#
_exptl.method 'X-RAY DIFFRACTION'
#
_refine.ls_d_res_high 2.10
#
`
  const chain=[19,80,132,149].map(seq=>({chain:'A',seq}))
  const selected=[chain[0],chain[3]]
  assert.deepEqual(origin(text,'example',chain,selected),{
    method:'X-ray diffraction',organisms:['Homo sapiens'],additional:['Escherichia coli'],resolution:2.1,
  })
  assert.throws(()=>origin(text,'example',chain,[{chain:'A',seq:230}]),/No protein source/)
  assert.throws(()=>origin(text.replace('2.10','?'),'example',chain,selected),/Missing reference/)
})

test('the bound structures retain ligand connectivity and a local contact with the selected protein',()=>{
  const expected:Record<string,string>={
    aspirin:'5F1A',naproxen:'3NT1',diclofenac:'1PXX',ibuprofen:'4PH9',metformin:'8JTS',
    'regular-human-insulin':'6SOF',acarbose:'1B2Y',empagliflozin:'7VSI',glibenclamide:'5YKF',
    semaglutide:'7KI0',tirzepatide:'7FIM',amlodipine:'7JPX',lisinopril:'1O86',enalapril:'9QAV',
    digoxin:'4RET',hydrochlorothiazide:'9BWT',spironolactone:'3VHU',atorvastatin:'8PKN',
    simvastatin:'1HW9',warfarin:'6WV3',famotidine:'7UL3',vonoprazan:'5YLU',ondansetron:'6W1M',
    escitalopram:'5I71',gabapentin:'8FD7','vitamin-c':'8JEW','vitamin-d3':'1J78',
    'creatine-monohydrate':'9KRH',eggs:'5DJ4',chicken:'5DJ4',cheese:'5DJ4',milk:'5DJ4/3FGU',
    yoghurt:'3FGU',glucose:'4ZW9/3FGU/3FGU',sucrose:'3FGU','rice-beans':'3FGU',
    'rice-plantain':'3FGU','beans-plantain':'3FGU',stress:'7BTS',epinephrine:'7BTS',
    'cigarette-nicotine':'9LH9','nicotine-gum':'9LH9','nicotine-patch':'9LH9',salbutamol:'7DHI',
    etomidate:'9FG9',propofol:'6X3T',naloxone:'9PXU',dapagliflozin:'8HEZ',losartan:'9ZXC',
    fentanyl:'8EF5',morphine:'8EF6','menstrual-cycle':'1A52/1A28',testosterone:'2AM9',
  }
  const used=new Set([comparison.caffeine.id,comparison.adenosine.id,'2HI4'])
  for(const {id} of library.values()){
    const e=find(id)
    if(e.kind!=='recorded')continue
    const sites=[e.binding,...Object.values(e.poses??{}),...[e.pathway].flat().map(p=>p?.binding)].filter(k=>k!=null)
    assert.equal(sites.join('/'),expected[id]??'',id)
    for(const key of sites)used.add(key)
  }
  assert.deepEqual(used,new Set(Object.keys(sources)))
  for(const [id,ref] of Object.entries(sources)){
    const site=bindingSite(id)!
    assert.equal(site.id,id)
    assert.equal(site.sha256,ref.sha256)
    assert.equal(site.count,ref.count)
    assert.equal(site.ligand,ref.ligand)
    const points=site.atoms.map(([,x,y,z])=>new Vector3(+x,+y,+z))
    const graph=Array.from(points,()=>new Set<number>())
    for(const [a,b,n] of site.bonds) {
      assert.equal(a<site.count,b<site.count)
      assert.ok(n===1||n===2)
      assert.ok(!graph[a].has(b))
      const distance=points[a].distanceTo(points[b])
      assert.ok(distance>.86&&distance<2.22)
      graph[a].add(b)
      graph[b].add(a)
    }
    const seen=new Set([0])
    for(const i of seen) for(const j of graph[i])seen.add(j)
    assert.equal(seen.size,ref.count)
    const ligand=points.slice(0,ref.count)
    const minimum=Math.min(...points.slice(ref.count).map(a=>Math.min(...ligand.map(b=>a.distanceTo(b)))))
    assert.ok(minimum>1.65&&minimum<4.2,id+' '+minimum)
    assert.ok(site.trace.length>0)
    for(const chain of site.trace){
      for(const [i,p] of chain.entries()) if(i>0) {
        assert.ok(new Vector3(...p).distanceTo(new Vector3(...chain[i-1]))<4.56)
      }
    }
  }
  assert.throws(()=>bindingSite('__proto__'))
})

test('complete protein scaffolds retain the reference chains, ligand centre and membrane registration',()=>{
  for(const [key,ref] of Object.entries(sources)){
    const site=bindingSite(key)!
    if(!('fold' in ref))continue
    const n=site.trace.flat().length
    assert.ok(n>135,key)
    assert.equal(site.environment,ref.fold.environment)
    const center=new Vector3()
    for(const atom of site.atoms.slice(0,site.count))center.add(new Vector3(...atom.slice(1).map(Number)))
    assert.ok(center.divideScalar(site.count).length()<.002,key)
    if('layer' in ref.fold){
      const plane=site.plane
      assert.ok(plane,key)
      assert.equal(plane.source,ref.fold.layer.source)
      assert.ok(plane.segments>=2&&plane.segments<=ref.fold.layer.spans.length,key)
      assert.ok(Math.abs(new Vector3(...plane.normal).length()-1)<.001,key)
      const heights=site.trace.flat().map(p=>new Vector3(...p).dot(new Vector3(...plane.normal))-plane.offset)
      assert.ok(Math.min(...heights)<-12&&Math.max(...heights)>12,key)
    }else assert.equal(site.plane,undefined)
  }
})

test('the paired A₂A view preserves each archived heavy-atom distance',()=>{
  for(const reference of [comparison.caffeine,comparison.adenosine]) {
    const site=bindingSite(reference.id)!
    const points=site.atoms.map(([,x,y,z])=>new Vector3(+x,+y,+z))
    const aligned=reference.atoms.map(a=>new Vector3(...a.xyz))
    for(const [i,x] of aligned.entries()) for(const [j,y] of aligned.entries())
      assert.ok(Math.abs(x.distanceTo(y)-points[i].distanceTo(points[j]))<.005)
  }
})

test('the contact shells superimpose on the registered poses by a rigid transform',async()=>{
  const {align}=await import('../../src/viewer/micro/site.ts')
  for(const ref of [comparison.caffeine,comparison.adenosine]){
    const site=bindingSite(ref.id)!
    const points=site.atoms.map(([,x,y,z])=>new Vector3(+x,+y,+z))
    const aligned=ref.atoms.map(a=>new Vector3(...a.xyz))
    const transform=align(points,aligned)
    assert.ok(Math.abs(transform.determinant()-1)<1e-8)
    for(const [i,p] of aligned.entries())assert.ok(p.distanceTo(points[i].applyMatrix4(transform))<.018)
  }
})

test('polar contact annotations match the deposited non-hydrogen atom distances',()=>{
  for(const id of Object.keys(sources)){
    const site=bindingSite(id)!
    assert.equal(site.atoms.length,site.names.length)
    const pair=new Set<string>()
    for(const [a,b,d] of site.polar) {
      assert.ok(a<site.count&&b>=site.count)
      assert.ok(d>=2.4&&d<=3.5)
      const at=(i:number)=>new Vector3(...site.atoms[i].slice(1).map(Number))
      for(const i of [a,b])assert.ok(['N','O'].includes(String(site.atoms[i][0])))
      assert.ok(Math.abs(at(a).distanceTo(at(b))-d)<.003)
      assert.ok(!pair.has(a+','+b))
      pair.add(a+','+b)
    }
  }
  const pose=bindingSite('5MZP')!
  assert.equal(pose.atoms.length,2294)
  assert.deepEqual(pose.polar.map(([a,b,d])=>[pose.names[a],pose.names[b],d]),[['C.CFF2401.O11','A.ASN253.ND2',2.894]])
  const comparison=bindingSite('2YDO')!
  assert.equal(comparison.atoms.length,2429)
  assert.equal(comparison.polar.filter(([,b,d])=>comparison.names[b]==='A.ASN253.OD1'&&d===3.111).length,1)
})

test('2HI4 retains heme iron coordination and excludes the crystal inhibitor',async()=>{
  const site=bindingSite('2HI4')!
  assert.equal(site.atoms.length,3888)
  assert.equal(site.names.some(id=>id.includes('.BHF')),false)
  const i=site.names.indexOf('B.HEM900.FE')
  assert.equal(site.bonds.filter(([a,b])=>a===i||b===i).length,4)
  assert.deepEqual(site.metal,[[i,site.names.indexOf('A.CYS458.SG')]])
  const {freeMolecule}=await import('../../src/viewer/flow/receptor.ts')
  const before=freeMolecule(false),after=freeMolecule(true)
  assert.equal(before.geometry.count,14)
  assert.equal(after.geometry.count,13)
  assert.equal(before.geometry.bonds.length,15)
  assert.equal(after.geometry.bonds.length,14)
  assert.equal(before.methyl,6)
  assert.equal(after.methyl,-1)
  assert.equal(after.geometry.bonds.filter(([, ,n])=>n===2).length,4)
})
