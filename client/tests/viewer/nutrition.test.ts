import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { Vector3 } from 'three'
import { prepare } from '../../src/viewer/atlas/assets.ts'
import { locate } from '../../src/viewer/endocrine/fit.ts'
import { closeup,endocrine } from '../../src/viewer/endocrine/index.ts'
import { granules,secretoryBed } from '../../src/viewer/endocrine/granules.ts'
import { fraction,seed } from '../../src/viewer/flow/particles.ts'
import type { Observation } from '../../src/simulation/activity.ts'
import { planFor, execute } from '#assistant'
import { session } from '#player'
import { library,resolve } from '#events'

test('endocrine tissue stays behind the molecular lens across magnification changes',()=>{
  const sites=new Set<string>()
  for(const [id,entry] of library)for(let i=0;i<entry.tracks.length;i++){
    const event=resolve(id,i),scene=event.depiction
    if(!scene?.places.islet&&!scene?.places.medulla)continue
    for(const body of ['female','male'] as const){
      const player=session(event,planFor({ event: id, selection: i }, body))
      for(let k=0;k<=240;k++){
        player.seek(k*player.cut.seconds/240)
        const reading:Observation=scene.sample(player.current())
        const v=reading.visit??reading.medicine,lens=reading.molecular
        if(!v||v.site!=='medulla'&&v.site!=='islet'||v.site!==lens?.host||lens.weight===1)continue
        const lensPose=closeup(v,lens.hostZoom)!
        assert.ok(lensPose.weight>=closeup(v)!.weight)
        if(lens.hostZoom>3.2){
          assert.equal(lensPose.weight,1,id)
          assert.equal(lensPose.approach,1,id)
          sites.add(v.site)
        }
      }
    }
  }
  assert.deepEqual(sites,new Set(['islet','medulla']))
})

function open(id:string) {
  const plan=planFor({ event: id }, 'female')
  const event=resolve(plan.event)
  const p=session(event,plan)
  const at=(t:number)=>{
    p.seek(p.cut.seek(t))
    return event.depiction!.sample(p.current())
  }
  return {p,at}
}
function close(a:number,b:number,tol=1e-6){
  assert.ok(Math.abs(a-b)<tol,a+' vs '+b)
}

for(const organ of ['adrenal','pancreas'] as const)test(organ+' release and circulating hormone use separate signals',()=>{
  const slide=granules(organ)
  const {curves}=secretoryBed()
  try{
    slide.carried(3,{organ,activity:1,concentration:0},()=>assert.fail('Release is not a blood concentration'))
    function samples(t:number){
      const carried:number[][]=[]
      slide.carried(t,{organ,activity:0,concentration:1},(p,w,k)=>{
        const u=fraction(t*.258+seed(carried.length))
        const center=curves[k].getPointAt(u)
        assert.ok(p.distanceTo(center)+.49<6.48)
        assert.equal(w,1)
        carried.push(p.toArray())
      })
      assert.equal(carried.length,slide.capacity)
      return carried
    }
    const frame=samples(7)
    assert.notDeepEqual(samples(8),frame)
    assert.deepEqual(samples(7),frame)
  }finally{slide.dispose()}
})

for(const body of ['female','male'])test(body+' adrenal and pancreatic capillaries join anatomical branches at both resolutions',async()=>{
  const network=secretoryBed()
  for(const tier of ['overview','anatomy']) {
    const id=tier+'-'+body
    const a=await prepare(Uint8Array.from(gunzipSync(readFileSync('assets/'+id+'.bin.gz'))).buffer,id)
    try{
      for(const key of ['pancreas','adrenal'] as const) {
        const site=locate(a,key)
        const model=endocrine(site)
        assert.ok(site.depth>.001)
        const p=new Vector3()
        for(const branch of network.curves) {
          close(site.inlet.getPointAt(1).distanceTo(branch.getPoint(0).applyMatrix4(site.frame)),0,1e-8)
          close(site.outlet.getPointAt(0).distanceTo(branch.getPoint(1).applyMatrix4(site.frame)),0,1e-8)
        }
        site.arterial.branch.sample(site.arterial.t,p)
        close(p.distanceTo(site.inlet.getPointAt(0)),0,1e-8)
        site.venous.branch.sample(site.venous.t,p)
        close(p.distanceTo(site.outlet.getPointAt(1)),0,1e-8)
        model.dispose()
      }
    } finally{a.dispose()}
  }
})

test('pancreatic close-up distinguishes absorption from glucose and synthesis from insulin level',()=>{
  const {at,p}=open('standard-meal')
  const start=at(0)
  assert.equal(start.gut?.water,50)
  assert.equal(start.gut?.carbohydrate,1)
  assert.equal(start.gut?.fat,1)
  assert.equal(at(120).gut?.water,null)
  const peak=at(720)
  assert.equal(peak.hormone?.organ,'pancreas')
  close(peak.hormone!.activity,1)
  assert.ok(peak.gut!.insulin!<1)
  assert.equal(peak.visit?.site,'islet')
  const later=at(736)
  close(later.gut!.insulin!,1)
  assert.equal(later.gut!.carbohydrate,undefined)
  assert.equal(later.physiology!.at.absorption,3.3)
  assert.equal(at(1200).gut?.absorption,0)
  close(at(21600).physiology!.at.absorptionTotal!,59.9775)
  assert.deepEqual(at(720),peak)
  assert.match(execute(p, { op: 'inspect', target: 'islet' }, 0),/beta cells/)
})

test('water and sodium recordings preserve missing volume, independent ureter flow and urine production',()=>{
  for(const name of ['water','water-with-sodium']){
    const challenge=name==='water-with-sodium'
    const {at}=open(name)
    const start=at(0)
    close(start.gut!.water!,1049.992)
    close(at(2517.98).gut!.water!,.002)
    const gap=at(2518)
    assert.equal(gap.gut?.water,null)
    const end=at(3600)
    const {sides,ml,voided,filtered,bladderSodium}=end.filtration!
    assert.equal(bladderSodium,end.physiology?.at.stored)
    assert.ok(bladderSodium!=null&&bladderSodium>0)
    assert.equal(voided,0)
    close(ml,challenge?1.56045783:59.37063417)
    close(sides!.L.ml,challenge?.77311333:29.68197333)
    close(sides!.L.ml,sides!.R.ml)
    assert.notEqual(sides!.L.ml+sides!.R.ml,ml)
    assert.equal(!!sides!.R.rate,!challenge)
    assert.ok(filtered>0)
    if(challenge)assert.match(end.detail,/Do not reproduce/)
    assert.deepEqual(at(0),start)
  }
})

test('stress replay uses the original activation intervals and keeps both epinephrine readings',()=>{
  const {at}=open('stress')
  const early=at(100)
  assert.equal(early.hormone?.organ,'adrenal')
  close(early.hormone!.activity,.3)
  close(at(377).hormone!.activity,0)
  close(at(894).hormone!.activity,.6)
  close(at(1291).hormone!.activity,.9)
  assert.ok(early.physiology!.at.aorta!>0)
  assert.deepEqual(at(100),early)
})
