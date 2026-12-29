import test from 'node:test'
import assert from 'node:assert/strict'
import { Quaternion,Vector3 } from 'three'
import { cleavage } from '../../scripts/molecules/cleavage.ts'
import { matchAtoms } from '../../scripts/molecules/mapping.ts'
import { planFor } from '#assistant'
import { library,resolve } from '#events'
import { session } from '#player'
import { detail } from '../../src/viewer/medicine/camera.ts'
import { bindingSite } from '../../src/simulation/sites.ts'
import sites from '../../../data/parameters/sites.json' with {type:'json'}
import { contact,separation } from '../../src/simulation/molecular/contacts.ts'
import { solventPath } from '../../src/viewer/molecular/water.ts'
import { proteinSpace } from '../../src/viewer/molecular/fold.ts'
import { compound,correspondence,protein,residue,scene } from '../../src/simulation/molecular/library.ts'
import { difference,firstMolecule,fragments,presentation,sequenceSpan } from '../../src/simulation/molecular/changes.ts'
import { faceChanges,register } from '../../src/viewer/molecular/align.ts'
import { coordinates,orientation } from '../../src/viewer/molecular/atoms.ts'
import { shell } from '../../src/viewer/molecular/hydration.ts'
import scripts from '../../../data/parameters/molecular/scenes.json' with {type:'json'}

test('water crosses each channel through its selectivity filter and NPA motifs without crossing another molecule',()=>{
  const channels=new Set<string>()
  for(const id of Object.keys(scripts)){
    const sceneData=scene(id)
    if(!sceneData.permeation)continue
    const model=protein(sceneData.structure)
    assert.ok(model.pore&&model.membrane,id)
    assert.deepEqual(sceneData.compounds,['water'])
    const space=proteinSpace(model),wall=space.positions.slice(model.count)
    const {sample,total,path,offsets,spacing}=solventPath(model,space)
    assert.ok(total>27&&total<34)
    for(const [i,p]of path.entries())if(i)assert.ok(p.y>path[i-1].y,id)
    for(const name of [...model.pore.npa,model.pore.filter]){
      const atom=space.positions[model.names.indexOf(name)]
      assert.ok(atom&&path.some(p=>p.distanceTo(atom)<3.7),name)
    }
    if(model.count)assert.ok(path.some(p=>p.distanceTo(space.positions[0])<1),id)
    function water(d:number){
      const p=new Vector3(),q=new Quaternion()
      sample(d,p,q)
      return offsets.map(v=>v.clone().applyQuaternion(q).add(p))
    }
    for(let i=0;i<=300;i++){
      const d=total*i/300
      const [o,h,k]=water(d)
      for(const a of wall){
        assert.ok(o.distanceTo(a)>2.44,id)
        assert.ok(Math.min(h.distanceTo(a),k.distanceTo(a))>1.56,id)
      }
      if(d+spacing>total)continue
      const next=water(d+spacing)
      assert.ok(o.distanceTo(next[0])>2.78,id)
      for(const a of next)assert.ok(Math.min(h.distanceTo(a),k.distanceTo(a),o.distanceTo(a))>1.57,id)
    }
    channels.add(model.id)
  }
  assert.equal(channels.size,3)
  assert.equal(scene('fluid').permeation,undefined)
})

test('each binding pocket gets an uninterrupted close-up during normal playback on both models',t=>{
  let visits=0
  for(const [id,entry] of library)for(const track of entry.tracks.keys()){
    const event=resolve(id,track),d=event.depiction
    if(!d?.sections.binding)continue
    for(const body of ['female','male'] as const){
      const player=session(event,planFor({ event: id, selection: track }, body))
      const [start,end]=d.guide?.(body).sections.binding??d.sections.binding
      const seconds=player.cut.seconds*(end-start)
      const steps=Math.ceil(seconds*16)
      let longest=0,run=0
      for(let j=0;j<steps;j++){
        player.seek(player.cut.seconds*start+seconds*(j+.5)/steps)
        const state=d.sample(player.current())
        const shot=state.medicine??state.visit
        const camera=detail(shot)
        const binding=state.medicine?.binding??state.binding
        assert.ok(camera?.site==='binding'&&binding&&shot,id)
        const phase=state.molecular?.nativePhase
        const close=binding.membrane?d.sections.pressure?shot.phase>.88:shot.phase>.29&&shot.phase<.48:
          phase!=null&&phase>.45&&phase<.655&&camera.weight>.9
        run=close&&(state.molecular?.weight??0)<.1?run+1:0
        longest=Math.max(longest,run)
      }
      assert.ok(seconds*longest/steps>.87,id+' / '+track+' / '+body)
      visits++
    }
  }
  t.diagnostic(visits+' binding close-ups')
  assert.ok(visits>0)
})

test('each unoccupied site highlights a bonded residue while deposited ligands retain their own centre',()=>{
  for(const key of Object.keys(scripts)){
    const script=scene(key),model=protein(script.structure)
    const marker=residue(model,script.omitLigand)
    const {positions,landmarks,site,ligand}=proteinSpace(model,undefined,script.omitLigand)
    if(model.count&&!script.omitLigand){
      assert.ok(!landmarks&&!marker,key)
      continue
    }
    assert.ok(marker&&landmarks&&model.landmark,key)
    const focal=positions.flatMap((_,i)=>landmarks[i]?[i]:[])
    assert.ok(focal.length>=4&&focal.includes(model.names.indexOf(model.landmark)),key)
    for(const i of focal){
      assert.ok(model.names[i].startsWith(marker.prefix),key)
      assert.ok(site.distanceTo(positions[i])<ligand,key)
      assert.ok(model.bonds.some(([a,b])=>a===i||b===i),key)
    }
  }
})

test('contact framing keeps each selected atom and its bonded neighbours inside one coordinate system',()=>{
  function check(key:string,{aim,positions}:ReturnType<typeof proteinSpace>){
    assert.ok(aim.look.z>0&&Math.abs(1-aim.look.length())<1e-6,key)
    assert.ok(aim.ids.length>=2&&aim.span>0,key)
    for(const i of aim.ids){
      assert.ok(aim.bonded.has(i))
      assert.ok(positions[i].distanceTo(aim.center)+.69<aim.span*.48,key)
    }
    if(!aim.pair)return
    const {a,b,distance}=aim.pair
    const axis=positions[b].clone().sub(positions[a])
    assert.ok(Math.abs(axis.length()-distance)<1e-5,key)
    assert.ok(Math.abs(axis.normalize().dot(aim.look))<.28,key)
  }
  for(const key of Object.keys(sites)){
    const site=bindingSite(key)!
    check(key,proteinSpace({...site,contacts:site.polar,coordination:site.metal,axis:site.plane?.normal,membrane:site.plane}))
  }
  for(const key of Object.keys(scripts)){
    const script=scene(key)
    const target=protein(script.structure)
    const space=proteinSpace(target,script.comparison?protein(script.comparison):undefined,script.omitLigand)
    check(key,space)
    for(const [a,b] of target.bonds){
      if(space.aim.ids.includes(a))assert.ok(space.aim.bonded.has(b))
      if(space.aim.ids.includes(b))assert.ok(space.aim.bonded.has(a))
    }
  }
})

test('protonation preserves the macrocycle and gives each amine a fourth bond and one positive charge',()=>{
  const parent=compound('azithromycin'),ion=compound('azithromycin-ion')
  const change=difference('azithromycin','azithromycin-ion')
  assert.equal(change.first.size,2)
  assert.equal(change.second.size,4)
  assert.match(change.description,/N–H added/)
  assert.deepEqual(ion.atoms.slice(0,parent.atoms.length),parent.atoms)
  assert.deepEqual(ion.bonds.slice(0,parent.bonds.length),parent.bonds)
  assert.deepEqual(ion.charges,Array.from(change.first,i=>[i,1]))
  for(const index of change.first){
    assert.equal(ion.atoms[index][0],'N')
    const links=ion.bonds.filter(([a,b])=>a===index||b===index)
    assert.equal(links.length,4)
    const h=links.at(-1)![1],p=coordinates(ion)
    assert.equal(ion.atoms[h][0],'H')
    assert.ok(Math.abs(p[h].distanceTo(p[index])-1.02)<.001)
  }
})

test('the azole contact resolves to the recorded heme coordination in the occupied enzyme',()=>{
  const site=protein('6MA7'),pair=contact(site)!
  assert.equal(pair.kind,'metal')
  assert.deepEqual([site.names[pair.a],site.names[pair.b]],['B.HEM601.FE','C.TPF602.N5'])
  assert.ok(Math.abs(pair.distance-2.198)<.001)
  assert.match(separation(site)!,/2\.20 Å/)
})

test('each conversion aligns the shared atoms with a rigid rotation, without distorting the free structures',()=>{
  for(const [key,script] of Object.entries(scripts)){
    if(script.mode!=='conversion'||!('compounds'in script))continue
    for(let i=1;i<script.compounds.length;i++){
      const a=script.compounds[i-1],b=script.compounds[i]
      const source=compound(a),target=compound(b)
      const before=coordinates(source),after=coordinates(target),original=coordinates(target)
      const pairs=correspondence(a,b)
      const change=difference(a,b)
      assert.equal(change.preserved,pairs.length)
      assert.ok(change.first.size&&change.second.size,key)
      for(const [model,set] of [[source,change.first],[target,change.second]] as const){
        for(const i of set)if(model.atoms[i][0]==='H'){
          assert.ok('protonate'in model&&model.protonate?.length,key)
          assert.ok(model.bonds.some(([j,k])=>k===i&&set.has(j)&&model.atoms[j][0]==='N'),key)
        }
      }
      if(a==='ethanol')assert.match(change.description,/C–O becomes C=O/)
      if(b==='sulfate')assert.match(change.description,/O–S added/)
      assert.deepEqual(pairs,matchAtoms(source,target),key)
      for(const [j,k] of pairs)assert.equal(source.atoms[j][0],target.atoms[k][0])
      const rotation=register(before,after,pairs)
      assert.ok(Math.abs(rotation.length()-1)<1e-9,key)
      for(const [j,k] of target.bonds){
        const error=after[j].distanceTo(after[k])-original[j].distanceTo(original[k])
        assert.ok(Math.abs(error)<1e-9,key)
      }
      const residual=Math.sqrt(pairs.reduce((sum,[j,k])=>sum+before[j].distanceToSquared(after[k]),0)/pairs.length)
      assert.ok(residual<2,key)
      if(a==='paracetamol'&&b==='napqi'){
        assert.ok(residual<1.2)
        assert.equal(pairs.length,11)
        assert.match(change.description,/C–O becomes C=O.*C–N becomes C=N/)
      }
      if(a==='paracetamol'&&(b==='glucuronide'||b==='sulfate')){
        assert.ok(residual<.01)
        assert.deepEqual(pairs[0],[0,1])
        assert.equal(target.bonds.filter(([x,y])=>x===1||y===1).length,2)
      }
    }
  }
})

test('the thiol pathway retains the phenolic oxygen and gains a new hydroxyl on peptide cleavage',()=>{
  const steps=['napqi','apap-gsh','apap-cys','mercapturate']
  let oxygen=0,sulfur=-1
  for(const [index,id] of steps.entries()){
    const {atoms,bonds}=compound(id)
    const previous=steps[index-1]
    if(previous){
      const pairs=new Map(correspondence(previous,id).map(([i,j])=>[i,j]))
      oxygen=pairs.get(oxygen)!
      sulfur=previous==='napqi'?atoms.findIndex(([e])=>e==='S'):pairs.get(sulfur)!
      assert.equal(atoms[sulfur][0],'S')
      const bonded=(i:number)=>bonds.filter(([a,b])=>a===i||b===i).map(([a,b])=>a===i?b:a)
      assert.deepEqual(bonded(oxygen).map(k=>atoms[k][0]).sort(),['C','H'])
      assert.ok(bonded(oxygen).some(i=>bonded(i).some(k=>bonded(k).includes(sulfur))))
      if(id==='apap-cys'){
        assert.equal(atoms.filter(([e])=>e==='O').length,4)
        const retained=new Set(pairs.values())
        const added=atoms.flatMap(([e],i)=>e!=='H'&&!retained.has(i)?[i]:[])
        assert.equal(added.length,1)
        assert.equal(atoms[added[0]][0],'O')
        assert.notEqual(added[0],oxygen)
        assert.match(difference(previous,id).description,/C–N lost.*C–O added/)
        assert.deepEqual(matchAtoms(compound(id),compound(previous)).map(([j,i])=>[i,j]).sort(([a],[b])=>a-b),correspondence(previous,id))
      }
    }
  }
  assert.match(difference('napqi','apap-gsh').description,/C–S added/)
  assert.match(difference('apap-cys','mercapturate').description,/C–N added/)
})

test('every transition holds a separated pair and rejoins the same conformer without a jump',()=>{
  for(const count of [2,3]){
    let last=0
    for(let i=0;i<=2000;i++){
      const phase=firstMolecule+sequenceSpan*i/2000
      const p=presentation(phase,count)
      assert.ok(p.index>=0&&p.index<count-1)
      assert.ok(p.enter===1||p.leave===1)
      assert.ok(p.index+p.shift>=last&&p.index+p.shift-last<.005)
      last=p.index+p.shift
    }
    for(let i=1;i<count;i++){
      const phase=firstMolecule+sequenceSpan*i/count
      const p=presentation(phase,count)
      assert.equal(p.index,i-1)
      assert.equal(p.shift,.5)
      assert.ok(p.both)
    }
    assert.equal(last,count-1)
  }
})

test('a rigid fit can undo arbitrary movement without reflecting a stereocentre',()=>{
  const a=[[1,0,0],[0,1,0],[0,0,1],[0,0,0]].map(p=>new Vector3(...p))
  const q=new Quaternion().setFromAxisAngle(new Vector3(.4,.2,-1).normalize(),2.58)
  const b=a.map(p=>p.clone().applyQuaternion(q).addScalar(17))
  register(a,b,a.map((_,i)=>[i,i]))
  for(let i=0;i<a.length;i++)assert.ok(a[i].distanceTo(b[i])<1e-8)
})

test('hydration keeps the appropriate ends of rigid water molecules closest to each ion',()=>{
  for(const id of ['sodium','chloride','calcium','potassium']){
    const ion=compound(id),sample=shell(ion)
    assert.equal(sample.waters.length,id==='calcium'?8:6)
    const water=coordinates(sample.structure)
    for(const t of [0,.25,1,16])for(const i of sample.waters.keys()){
      const {turn,center}=sample.at(i,t)
      const [o,h,k]=water.map(p=>p.clone().sub(water[0]).applyQuaternion(turn).add(center))
      assert.ok(Math.abs(o.distanceTo(h)-water[0].distanceTo(water[1]))<1e-9)
      if(id!=='chloride')assert.ok(o.length()<Math.min(h.length(),k.length())&&Math.abs(o.length()-ion.hydration!.distance)<.04)
      else assert.ok(h.length()<o.length()&&Math.abs(h.length()-2.25)<.06)
    }
  }
})

test('polymer modifications remain bonded on both sides of the modified residue',()=>{
  const model=protein('5F19')
  const hasBond=(left:string,right:string,n=1)=>{
    const a=model.names.indexOf('A.'+left),b=model.names.indexOf('A.'+right)
    assert.ok(a!==-1&&b!==-1)
    assert.ok(model.bonds.some(([i,j,m])=>m===n&&(a===i&&b===j||a===j&&b===i)))
  }
  assert.equal(residue(model)?.label,'O-acetylserine 530 on chain A')
  hasBond('PHE529.C','OAS530.N')
  hasBond('OAS530.OG','OAS530.C1A')
  hasBond('OAS530.C1A','OAS530.OAC',2)
  hasBond('OAS530.C','LEU531.N')
})

test('reaction views retain the handedness of shared centres and keep changed bonds in view',()=>{
  for(const key of Object.keys(scripts)){
    const step=scene(key)
    if(step.mode!=='conversion')continue
    const ids=step.compounds!,models=ids.map(compound),layouts=models.map(coordinates)
    const base=orientation(layouts[0],step.orient?.[0])
    for(const point of layouts[0])point.applyQuaternion(base)
    const changes=ids.slice(1).map((id,i)=>difference(ids[i],id))
    const neighbors=models.map(m=>m.atoms.map((_,k)=>m.bonds.flatMap(([a,b])=>a===k?[b]:b===k?[a]:[])))
    for(let i=1;i<ids.length;i++){
      const pairs=correspondence(ids[i-1],ids[i])
      const pick=new Map(pairs.map(([a,b])=>[a,b]))
      const [prev,next]=[layouts[i-1],layouts[i]]
      register(prev,next,pairs)
      const volume=(p:Vector3[],origin:number,indices:number[])=>{
        const [a,b,c]=indices.map(n=>p[n].clone().sub(p[origin]))
        return a.cross(b).dot(c)
      }
      for(const [a,b] of pairs){
        const first=neighbors[i-1][a],last=neighbors[i][b]
        if(models[i-1].atoms[a][0]!=='C'||first.length!==4||last.length!==4)continue
        const shared=first.filter(n=>last.includes(pick.get(n)!))
        if(shared.length<3)continue
        assert.ok(volume(prev,a,shared)*volume(next,b,shared.map(n=>pick.get(n)!))>0,key)
      }
    }
    faceChanges(models,layouts,changes)
    for(const [i,m]of models.entries()){
      const focus=new Set([...changes[i-1]?.second??[],...changes[i]?.first??[]])
      for(const [a,b] of m.bonds)if(focus.has(a)&&focus.has(b)){
        const d=layouts[i][a].clone().sub(layouts[i][b]).normalize()
        assert.ok(Math.hypot(d.x,d.y)>.6,key)
      }
    }
  }
})

test('symmetric ester cleavage accepts interchangeable ends only when parent charges agree',()=>{
  const [parent,a,b]=scene('cholineRelease').compounds!.map(compound)
  const [first,second]=parent.charges!
  assert.equal(first[1],second[1])
  assert.throws(()=>cleavage({...parent,charges:[first]},a,b),/unique cleavage/)
  const peptide=protein('7R0C')
  assert.equal(peptide.bonds.filter(([i,j])=>i<peptide.count&&j<peptide.count&&
    peptide.atoms[i][0]==='S'&&peptide.atoms[j][0]==='S').length,1)
  assert.equal(peptide.bonds.filter(([i,j])=>i<peptide.count&&j<peptide.count&&
    peptide.names[i].split('.')[1]!==peptide.names[j].split('.')[1]).length,10)
})

test('hydrolysis preserves every parent heavy atom and supplies one new oxygen from water',()=>{
  const reactions=new Set()
  for(const key of Object.keys(scripts)){
    const step=scene(key)
    if(step.mode!=='cleavage')continue
    const ids=step.compounds!,[parent,a,b]=ids.map(compound)
    const matches=cleavage(parent,a,b)
    assert.deepEqual(correspondence(ids[0],ids[1]+'+'+ids[2]),matches)
    const atoms=new Set<number>(),products=new Set<string>()
    for(const [i,side,j]of matches){
      const atom=(side?b:a).atoms[j][0]
      assert.equal(atom,i===-1?'O':parent.atoms[i][0])
      assert.notEqual(atom,'H')
      atoms.add(i)
      products.add(side+'/'+j)
    }
    assert.equal(atoms.size,parent.atoms.filter(([e])=>e!=='H').length+1)
    assert.equal(products.size,atoms.size)
    const {marked:[site,first,second]}=fragments(ids)
    const leaving=fragments(ids).element
    assert.ok(leaving==='N'||leaving==='O')
    assert.deepEqual(Array.from(site,j=>parent.atoms[j][0]),['C',leaving])
    assert.deepEqual(Array.from(first,j=>a.atoms[j][0]),['C','O'])
    assert.deepEqual(Array.from(second,j=>b.atoms[j][0]),[leaving])
    reactions.add(key)
  }
  for(const step of ['angiotensin','lactase','maltase','sucrase','cholineRelease','signalRemoval','lastEster'])assert.ok(reactions.has(step))
  assert.equal(fragments(scene('angiotensin').compounds!).element,'N')
  assert.equal(fragments(scene('cholineRelease').compounds!).element,'O')
  assert.throws(()=>cleavage(compound('lactose'),compound('alpha-glucose'),compound('glucose')))
})

test('the paired cysteines beside the nicotine pocket retain the deposited disulfide bridge',()=>{
  const receptor=protein('5KXI')
  const i=receptor.names.indexOf('A.CYS199.SG'),j=receptor.names.indexOf('A.CYS200.SG')
  assert.ok(i>=0&&j>=0)
  assert.ok(receptor.bonds.some(([a,b,n])=>n===1&&((i===a&&j===b)||(i===b&&j===a))))
  const p=coordinates(receptor)
  assert.ok(Math.abs(p[i].distanceTo(p[j])-2.046)<.01)
})

test('equivalent aromatic drawings leave only the added oxygen highlighted in hydroxylation',()=>{
  const oxidation=difference('warfarin','hydroxywarfarin')
  assert.equal(oxidation.first.size,1)
  assert.equal(oxidation.second.size,2)
  assert.match(oxidation.description,/\(C–O added\)/)
  const rearrangement=difference('pgh2','pge2')
  assert.equal(rearrangement.preserved,25)
  assert.match(rearrangement.description,/O–O lost, C–O becomes C=O/)
  assert.match(difference('paracetamol','napqi').description,/C=C becomes C–C/)
})

test('acarbose sugars and the modified peptide retain every inter-residue link',()=>{
  for(const [id,size,links]of [['2QMJ',44,2],['7RBT',82,9]] as const){
    const {bonds,names,count}=protein(id)
    const ligand=bonds.filter(([i,j])=>i<count&&j<count)
    const reached=new Set([0])
    for(const n of reached)for(const [i,j]of ligand)if(i===n||j===n)reached.add(i===n?j:i)
    assert.equal(count,size)
    assert.equal(reached.size,count)
    assert.equal(ligand.filter(([i,j])=>names[i].split('.')[1]!==names[j].split('.')[1]).length,links)
  }
})

test('opposite groups stay trans throughout cyclohexyl oxidation',()=>{
  for(const id of ['glimepiride','hydroxyglimepiride','carboxyglimepiride']){
    const m=compound(id)
    assert.ok('trans'in m&&m.trans)
    const ring=m.trans,points=coordinates(m),normal=new Vector3()
    assert.equal(new Set(ring).size,6)
    for(const [i,k]of ring.entries())normal.add(points[k].clone().cross(points[ring[(i+1)%6]]))
    normal.normalize()
    const side=[ring[0],ring[3]].map(k=>{
      const external=m.bonds.flatMap(([a,b])=>a===k?[b]:b===k?[a]:[]).filter(j=>!ring.includes(j))
      const heavy=external.find(j=>m.atoms[j][0]!=='H')!
      const light=external.find(j=>m.atoms[j][0]==='H')!
      const toward=(i:number)=>points[i].clone().sub(points[k]).normalize().dot(normal)
      assert.ok(Math.abs(toward(heavy))<.65&&Math.abs(toward(light))>.85,id)
      return toward(heavy)
    })
    assert.ok(side[0]*side[1]<0,id)
    for(const [a,b]of m.bonds)assert.ok(points[a].distanceTo(points[b])<1.9,id)
  }
})
