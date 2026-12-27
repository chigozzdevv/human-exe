import test from 'node:test'
import assert from 'node:assert/strict'
import { Matrix4 } from 'three'
import record from '../../../data/parameters/nkcc2.json' with {type:'json'}
import { bindingSite } from '../../src/simulation/sites.ts'
import { membraneFrame } from '../../src/viewer/micro/transmembrane.ts'
import { nkcc2 } from '../../src/viewer/renal/cotransporter.ts'
import { weights } from '../../src/viewer/medicine/camera.ts'

test('the predicted cotransporter retains two high-confidence intervals and no ligand model',()=>{
  const {points,ids}=nkcc2()
  assert.equal(record.model,'AF-Q13621-F1-model_v6')
  assert.equal(record.checksum,'C1C868B7F8B563AC')
  assert.equal(ids.length,463)
  assert.equal(points.length,3519)
  assert.ok(record.confidence.every(v=>v>=70&&v<=100))
  assert.ok(Math.abs(new Matrix4().fromArray(record.basis).determinant()-1)<1e-9)
  const ca=ids.map((i,j)=>{
    assert.equal(points[i].type,0)
    assert.equal(record.residues[j],175+j+(j>=274?9:0))
    return points[i].p
  })
  for(let i=1;i<ca.length;i++){
    const distance=ca[i].distanceTo(ca[i-1])
    if(i!==274)assert.ok(distance>2.81&&distance<4.12,record.residues[i]+' / '+distance)
  }
  for(const [k,[a,b]]of record.segments.entries()){
    const sign=k%2?1:-1
    assert.ok(sign*ca[record.residues.indexOf(a)].y>8)
    assert.ok(sign*ca[record.residues.indexOf(b)].y< -8)
  }
  assert.ok(!('ligand' in record))
})

test('both human SGLT2 structures keep the recorded ligand pose and fourteen oriented membrane spans',()=>{
  for(const id of ['7VSI','8HEZ']){
    const binding=bindingSite(id)!
    const {ids,points,reference,rotation,ligand}=membraneFrame(binding)
    const {source,helices}=binding.membrane!
    assert.equal(source,'P31639')
    assert.equal(helices.length,14)
    assert.ok(ids.length>580)
    assert.ok(Math.abs(rotation.determinant()-1)<1e-10)
    for(const [i,helix] of helices.entries()){
      const sign=i%2?-1:1
      assert.ok(points[helix[0]].p.y*sign>6&&points[helix.at(-1)!].p.y*sign< -6)
    }
    for(const [i,p]of reference.entries())assert.ok(p.clone().add(ligand).distanceTo(points[i].p)<1e-10)
    const shot={effect:id==='7VSI'?'distribution':'glucose',locked:false}
    for(const phase of [0,.23,.7,.98,1]){
      const active=weights({...shot,site:'binding',from:id==='7VSI'?'kidney':'tubule',next:'body',phase},binding)
      assert.equal(active.urinary,1)
    }
    assert.equal(weights({...shot,phase:0,site:'body',from:'binding',next:undefined},binding).urinary,1)
  }
})
