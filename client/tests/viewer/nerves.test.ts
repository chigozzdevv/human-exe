import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { gunzipSync } from 'node:zlib'
import { Mesh,Vector3 } from 'three'
import { interpret, reply } from '#assistant'
import { resolve } from '#events'
import { session } from '#player'
import { excitation, kinds, conduction, type Cable } from '../../src/simulation/nerves.ts'
import { prepare } from '../../src/viewer/atlas/assets.ts'
import { catalog } from '../../src/viewer/atlas/catalog.ts'
import { destination } from '../../src/viewer/atlas/request.ts'
import { decodeChest } from '../../src/viewer/chest/fit.ts'
import { decodeMuscle } from '../../src/viewer/muscle/fit.ts'
import { gastricMotion,gastricTerminals } from '../../src/viewer/neural/attachment.ts'
import { cardiacOrigin,cardiacPoint,chestPoint } from '../../src/viewer/heart/motion.ts'
import { peripheral } from '../../src/viewer/neural/index.ts'
import { network } from '../../src/viewer/neural/paths.ts'
import { outerShell, surface, triangles, vertices } from '../../scripts/alignment/surface.ts'
import { unpack } from '../../src/viewer/gut/format.ts'

const bytes=(s:string)=>Uint8Array.from(gunzipSync(readFileSync('assets/'+s+'.bin.gz'))).buffer
const close=(a:number,b:number,limit=1e-6)=>assert.ok(Math.abs(a-b)<limit,a+' differs from '+b)

test('surface EMG, adjusted flow and relative volume replay on their acquisition clock',()=>{
  const {plan}=interpret('Show me recorded breathing in 30 seconds','female')
  assert.ok(plan)
  assert.equal(plan.selection,1)
  const event=resolve('breath',plan.selection)
  const player=session(event,plan)
  const {tracks}=event.entry!
  const [emg,raw,flow,change]=tracks[1].groups.map(g=>g.series[0].values as number[])
  const offset=raw[0]-flow[0]
  assert.equal(emg.length,501)
  assert.equal(tracks[1].samples,20001)
  let total=0
  const sample=()=>{
    const frame=player.current()
    return event.depiction!.sample(frame)
  }
  for(const [index,t]of tracks[1].time.entries()) {
    player.seek(player.cut.seek(t))
    const v=sample()
    assert.equal(v.physiology!.at.emg,emg[index])
    assert.equal(v.vital.measured,undefined)
    close(v.vital.lung.airflow,flow[index]*1000)
    close(raw[index]-flow[index],offset)
    if(index>0)total+=10*(flow[index-1]+flow[index])
    close(total,change[index])
    close(total+2300,v.vital.lung.volume)
    const motor=excitation(v.vital,v.physiology)
    assert.ok(motor.surface!>=0&&motor.surface!<=1)
    assert.equal(v.vital.feedback!.measured,true)
    assert.equal(v.vital.feedback!.central,0)
    if(t<=7)assert.equal(v.vital.feedback!.peripheral,0)
  }
  close(total,0,.006)
  player.seek(player.cut.seek(1.14))
  const old=player.snapshot(),first=sample()
  assert.match(reply(player,'Show me the phrenic nerve',0),/Surface EMG/)
  assert.equal(player.current().view,'phrenic')
  reply(player,'return',0)
  reply(player,'replay diaphragm at half speed',0)
  assert.equal(player.current().clip?.chapter,'diaphragm')
  reply(player,'return',0)
  assert.deepEqual(player.snapshot(),old)
  assert.deepEqual(sample(),first)
  assert.equal(interpret('deep breathing','male').plan?.selection,0)
})

test('invalid junctions cannot form apparently continuous cables',()=>{
  const edge:Cable={from:1,to:2,side:1,kind:'phrenic',source:[],path:[1,0,0,1, 2,0,0,1]}
  const other={...edge,from:2,to:1}
  assert.throws(()=>conduction([edge,other]),/junction/)
  assert.throws(()=>conduction([edge,{...other,path:[2,0,0,1, 1,0,0,1]}]),/Cycle/)
  assert.throws(()=>conduction([{...edge,path:[1,2,3,1, 1,2,3,1]}]),/interval/)
})

for(const body of ['female','male'] as const){
  const graph=network(body)
  test(body+' nerve pathways maintain shared endpoints and pulse continuity across every branch',()=>{
    const {fibres,nodes,rank,edges,roots}=graph
    assert.equal(fibres.length,177)
    assert.equal(nodes.size,159)
    assert.equal(roots.length,19)
    assert.equal(new Set(fibres.flatMap(t=>t.source)).size,474)
    assert.deepEqual(new Set(fibres.map(t=>t.kind)),new Set(kinds))
    for(const s of fibres) {
      const label=catalog.get('nerve_'+s.kind)!.label
      assert.deepEqual(destination('Inspect the '+label,body),{scale:'body',key:'nerve_'+s.kind})
      assert.deepEqual(nodes.get(s.from),s.path.slice(0,3))
      assert.deepEqual(nodes.get(s.to),s.path.slice(-4,-1))
      close(s.positions[0],rank.get(s.from)!)
      close(s.positions.at(-1)!,rank.get(s.to)!)
      assert.ok(s.positions.every((v,j)=>!j||v>s.positions[j-1]))
      for(const target of edges.get(s.to)??[])close(s.positions.at(-1)!,fibres[target].positions[0])
    }
  })
  test(body+' packed cord, peripheral nerves and motor targets match both detail levels',async()=>{
    const load=(name:string)=>prepare(bytes(name+'-'+body),name+'-'+body,unpack(bytes('tract')))
    const high=await load('anatomy'),low=await load('overview')
    const nerves=peripheral(body,cardiacOrigin(high.vessels!))
    const points=vertices(nerves.mesh)
    const faces=triangles(nerves.mesh,points)
    const p=new Vector3(),n=new Vector3()
    const locate=(i:number)=>new Vector3().fromArray(graph.nodes.get(i)!)
    const skin=surface(outerShell(triangles(high.parts.get('skin')!)))
    try{
      assert.ok(points.every(skin.inside))
      for(const a of [high,low]){
        const bone=surface([...a.parts].filter(([key])=>catalog.get(key)?.system==='skeleton').flatMap(([,mesh])=>triangles(mesh)))
        const cord=triangles(a.parts.get('spinal_cord')!)
        const column=surface(cord)
        const stem=surface(triangles(a.parts.get('brainstem')!))
        assert.ok(!cord.some(bone.intersects)&&cord.some(stem.intersects),a.id+' spinal canal')
        assert.ok(!faces.some(bone.intersects),a.id+' nerve vs bone')
        const envelope=surface(triangles(a.parts.get('skin')!))
        assert.ok(!faces.some(envelope.intersects),a.id+' nerve vs skin')
        for(const key of graph.roots)if(![534,485].includes(key))assert.ok(column.inside(locate(key)))
        const heart=surface(triangles(a.parts.get('heart')!))
        const diaphragm=surface(triangles(a.parts.get('diaphragm')!))
        const chest=await decodeChest(bytes('chest-'+body),a)
        const muscle=await decodeMuscle(bytes('muscle-'+body),a)
        const bronchus=new Mesh(chest.surfaces.find(s=>s.key==='bronchi')!.geometry)
        const tube=surface(triangles(bronchus))
        const digestive=a.digestive!
        const gut=gastricMotion(digestive)
        const rest=cardiacOrigin(a.vessels!)
        const core=a.bounds.get('heart')!.getCenter(new Vector3())
        const local=(v:Vector3,t:number)=>chestPoint(v,rest,t,new Vector3())
        try {
          for(const {from,to,kind,side}of graph.fibres) {
            if(kind==='vagus'&&graph.roots.includes(from))close(stem.nearest(locate(from),p,n),0,.002)
            if(kind==='cardiac'){
              const site=locate(to)
              close(heart.nearest(site,p,n),0,.002)
              const tip=site.multiplyScalar(.001)
              const point=p.clone().multiplyScalar(.001)
              const cycle=[0,.4,.8,1,.35,0]
              for(const beat of cycle) {
                const contract=(v:Vector3)=>cardiacPoint(v,core,beat,new Vector3())
                close(local(contract(tip),1-beat).distanceTo(local(contract(point),1-beat)),0,2e-6)
              }
            }
            if(kind==='phrenic'&&!graph.edges.has(to))close(diaphragm.nearest(locate(to),p,n),0,.002)
            if(kind==='pulmonary')close(tube.nearest(locate(to),p,n),0,.002)
            if(kind==='gastric'){
              const grip=side>0?'anterior':'posterior'
              const id=gastricTerminals[grip]
              const initial=new Vector3().fromBufferAttribute(digestive.positions,id)
              for(const t of [0,.84,.11,.37,1,.22,0]){
                const {distention}=digestive.storage.fill(t*1050)
                const tip=locate(to).multiplyScalar(.001).add(gut[grip](p,t))
                const at=initial.clone().addScaledVector(n.fromBufferAttribute(digestive.storage.offset,id),distention)
                close(local(tip,1-t).distanceTo(local(at,1-t)),0,2e-6)
              }
            }
            if(kind==='motor'&&to>=-2)close(muscle.legs[side===1?0:1].site.distanceTo(locate(to).multiplyScalar(.001)),0,2e-6)
          }
        }finally{
          for(const m of [bronchus.material].flat())m.dispose()
          chest.dispose()
          muscle.dispose()
        }
      }
    } finally{high.dispose();low.dispose();nerves.dispose()}
  })
}
