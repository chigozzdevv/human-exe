import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { gunzipSync } from 'node:zlib'
import { Vector3 } from 'three'
import { planFor } from '#assistant'
import { library,resolve } from '#events'
import { session } from '#player'
import { replayRange } from '../../src/player/replay.ts'
import { leadingSip } from '../../src/simulation/oral.ts'
import { prepare } from '../../src/viewer/atlas/assets.ts'
import { unpack } from '../../src/viewer/gut/format.ts'
import { stomachPool } from '../../src/viewer/gut/pour.ts'
import { tablet } from '../../src/viewer/gut/tablet.ts'
import { cardiacOrigin,chestPoint } from '../../src/viewer/heart/motion.ts'
import { medicinePose,weights } from '../../src/viewer/medicine/camera.ts'

const read=(key:string)=>Uint8Array.from(gunzipSync(readFileSync('assets/'+key+'.bin.gz'))).buffer
const base={center:new Vector3(),span:2.1,yaw:0,pitch:0,shift:0}

for(const body of ['female','male'] as const)test(body+' intake follows the rendered swallow and then the dissolving solid',async t=>{
  const key='anatomy-'+body
  const a=await prepare(read(key),key,unpack(read('tract')))
  const tract=a.digestive!,origin=cardiacOrigin(a.vessels!),pill=tablet(tract)
  let approaches=0,meals=0,tablets=0
  try {
    for(const [id,entry] of library)for(const i of entry.tracks.keys()){
      const event=resolve(id,i)
      if(!event.depiction?.sections.swallow)continue
      const plan=planFor({ event: id, selection: i }, body)
      const player=session(event,plan)
      const throat=replayRange(event,player.cut,'swallow',body)!
      const stomach=replayRange(event,player.cut,'stomach',body)!
      const name=[id,i,body].join('/')
      function sample(time:number,aspect:number){
        player.seek(time)
        const o=event.depiction!.sample(player.current())
        const action=o.visit??o.medicine!
        const pose=medicinePose(a,base,aspect,action,undefined,undefined,undefined,o)
        return {pose,weight:weights(action).gut,gut:o.gut!,point:(p:Vector3)=>chestPoint(p,origin,o.vital.lung.breath,new Vector3())}
      }
      if(throat.start>0)approaches++
      else meals++
      for(const aspect of [.48,1.6]){
        assert.equal(sample(0,aspect).pose.span,base.span,name)
        if(throat.start>0){
          const before=sample(throat.start-1e-6,aspect)
          const after=sample(throat.start,aspect)
          assert(0<before.pose.span&&before.pose.span<sample(throat.start*.57,aspect).pose.span,name)
          assert(before.pose.center.distanceTo(after.pose.center)<1e-5,name)
          assert(Math.abs(before.pose.span-after.pose.span)<1e-5,name)
          assert.equal(before.weight,1,name)
          assert.equal(after.weight,1,name)
        }
        for(const phase of [.31,.48,.75,.92]){
          const {pose,point,gut}=sample(throat.start+(throat.end-throat.start)*phase,aspect)
          const u=gut.oral&&!gut.oral.liquid?gut.oral.position:leadingSip((gut.serving??gut.oral)!)
          assert(pose.center.distanceTo(point(tract.swallow.getPointAt(u)))<1e-6,name)
        }
        const before=sample(stomach.start-1e-6,aspect)
        const after=sample(stomach.start,aspect)
        assert(before.pose.center.distanceTo(after.pose.center)<.001,name)
        const {pose,point,gut}=sample(stomach.start+.48*(stomach.end-stomach.start),aspect)
        if(!gut.oral||gut.oral.liquid||gut.oral.solidity<.12)continue
        pill.set(gut.oral,1,stomachPool(tract,gut))
        assert(pill.group.visible,name)
        assert(pose.center.distanceTo(point(pill.group.position))<1e-6,name)
        if(aspect>1)tablets++
        sample(stomach.end,aspect)
        assert.deepEqual(sample(stomach.start+.48*(stomach.end-stomach.start),aspect).pose,pose,name)
      }
    }
    assert(approaches&&meals&&tablets)
    t.diagnostic(approaches+' approaches, '+meals+' immediate swallows, '+tablets+' visible tablets')
  }finally{pill.dispose();a.dispose()}
})
