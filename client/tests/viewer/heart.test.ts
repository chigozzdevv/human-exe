import { models } from '../../src/simulation/circulation.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { Matrix4,Mesh,MeshBasicMaterial,Vector3,type BufferGeometry } from 'three'
import { surface,triangles,vertices } from '../../scripts/alignment/surface.ts'
import { chordae } from '../../src/viewer/heart/chordae.ts'
import { prepare } from '../../src/viewer/atlas/assets.ts'
import { fitHeart, valves } from '../../src/viewer/heart/fit.ts'
import { decodeHeart } from '../../src/viewer/heart/surface.ts'
import { chestPoint } from '../../src/viewer/heart/motion.ts'
import { trace } from '../../src/viewer/heart/trace.ts'
import { conduit } from '../../src/viewer/heart/conduit.ts'
import { baseline, circulationAt, recordedBeat, ventilationAt, vitals } from '../../src/simulation/vitals.ts'
import { allocation, pathsByBody, parcel, volumes } from '../../src/simulation/perfusion.ts'

function geometry(skins:ReturnType<typeof conduit>[]){
  const weld=new Map<string,Vector3>()
  function faces(g:BufferGeometry){
    const mesh=new Mesh(g)
    const points=vertices(mesh).map(p=>{
      const id=p.toArray().map(v=>Math.round(v*1e5)).join('/')
      if(!weld.has(id))weld.set(id,p)
      return weld.get(id)!
    })
    return triangles(mesh,points)
  }
  const walls=skins.flatMap(s=>faces(s.jacket))
  const tubes=surface(walls)
  assert.ok(!walls.some(tubes.intersects),'folded or intersecting vessel sleeves')
  for(const c of skins){
    if(!c.cusps)continue
    const leaves=faces(c.cusps)
    assert.ok(!leaves.some(tubes.intersects),'leaflet through vessel wall')
    assert.ok(!leaves.some(surface(leaves).intersects),'folded valve')
  }
}

function supports(cords:ReturnType<typeof chordae>){
  cords.update()
  const m=new Matrix4(),p=new Vector3(),q=new Vector3()
  for(const [i,{base,crown,matrix,leaf,contact}]of cords.fan.entries()){
    cords.muscles.getMatrixAt(i,m)
    near(p.set(0,0,0).applyMatrix4(m).distanceTo(q.copy(base).applyMatrix4(matrix)),0)
    near(p.set(0,1,0).applyMatrix4(m).distanceTo(q.copy(crown).applyMatrix4(matrix)),0)
    let n=i*12
    for(const side of [-1,1])for(const pair of [0,1]){
      cords.strands.getMatrixAt(n++,m)
      const joint=new Vector3(0,.5,0).applyMatrix4(m)
      const start=contact+side*Math.round((.08+.20*pair)*leaf.sector)
      for(const end of [start,start+side*Math.round(.114*leaf.sector)]){
        cords.strands.getMatrixAt(n++,m)
        near(p.set(0,-.5,0).applyMatrix4(m).distanceTo(joint),0)
        near(p.set(0,.5,0).applyMatrix4(m).distanceTo(leaf.edge(end,q)),0)
      }
    }
  }
}

const bytes=()=>Uint8Array.from(readFileSync('../studio/assets/interiors/chambers.glb')).buffer
const near=(x:number,y:number,tol=1e-6)=>assert.ok(Math.abs(x-y)<tol,x+' ≠ '+y)

test('the connected chamber reservoirs replace both fixed heart pools without adding blood',()=>{
  for(const body of ['female','male'] as const) {
    const paths=pathsByBody[body]
    const pools=allocation[body]
    assert.equal(paths.length,44)
    assert.equal(paths.filter(p=>p.edges.some(e=>models[body][e.index].from.endsWith('Pelvic'))).length,4)
    for(let phase=0;phase<=128;phase++) {
      const state=vitals(phase/128*60/baseline.pulse)
      const v=volumes(body,state)
      near(v.reduce((a,b)=>a+b),5000)
      near(v[0],state.heart.volume[0]+state.heart.volume[1],.0002)
      near(v[8],state.heart.volume[4]+state.heart.volume[5],.0002)
      for (const ml of v) assert.ok(ml>0)
      for (const path of paths) {
        let t=0
        for (const [i,e] of path.edges.entries()) {
          const next=path.edges[(i+1)%path.edges.length]
          assert.equal(e.output,next.input)
          t+=e.transit
          const at=t-state.heart.offset[e.output]
          const before=parcel(path,at-1e-6,state), after=parcel(path,at+1e-6,state)
          assert.equal(before.index,e.index)
          assert.equal(after.index,next.index)
          assert.ok(before.fraction>.9999 && after.fraction<.0001)
        }
      }
      for(const {gate,input,output,transit} of pools.filter(e=>e.gate>=0)) {
        assert.ok(state.heart.offset[output]-state.heart.offset[input]<transit)
        if(state.heart.flow[gate]===0) assert.equal(state.heart.opening[gate===0 ? 0:2],0)
      }
    }
  }
})

test('WebAssembly preserves gas and blood balances across a repeatable source clock',()=>{
  const first=circulationAt(0)
  for(let i=0;i<=128;i++) {
    const p=circulationAt(i/128), lung=ventilationAt(i/128), start=ventilationAt(0)
    for(let j=0;j<8;j++) near(p.volume[j],first.volume[j]+p.passed[(j+7)%8]-p.passed[j])
    for(const k of ['oxygen','carbon'] as const) {
      const gas=lung[k]
      near(gas.total-start[k].total,gas.inspired-gas.expired-gas.used)
    }
    assert.ok(lung.oxygen.arterial>lung.oxygen.venous)
    assert.ok(lung.carbon.arterial<lung.carbon.venous)
  }
  near(ventilationAt(1).oxygen.transfer*baseline.breaths,250,.001)
  near(ventilationAt(1).carbon.transfer*baseline.breaths,-200,.001)
  near(first.stroke*first.rate,5800,.1)
  const start=vitals(.37)
  vitals(400)
  assert.deepEqual(vitals(.37),start)
})

test('each primary rim survives welding, and an unregistered cap is rejected',async()=>{
  const data=bytes(), json=new TextDecoder().decode(data.slice(20,20+new DataView(data).getUint32(12,true)))
  const copy=data.slice(0)
  const modified=json.replace(/"regionId":10/g,'"regionId":18')
  assert.notEqual(json,modified)
  new Uint8Array(copy).set(new TextEncoder().encode(modified),20)
  await assert.rejects(async()=>{
    const model=await decodeHeart(copy)
    try { model.get(1,10) } finally { model.dispose() }
  })
  const h=await decodeHeart(data)
  assert.deepEqual(h.rims.map(r=>r.points.length),[178,174,153,127,137,54,72,116,68,43,61,52])
  assert.equal(h.patches.filter(p=>p.region===10 && p.geometry.attributes.position.count===3).length,1)
  h.dispose()
})

for (const body of ['female','male']) test(body+' keeps all ten joins attached as heart and chest move',async()=>{
  const heart=await decodeHeart(bytes())
  const anchors:Vector3[]=[]
  for(const id of ['anatomy-'+body,'overview-'+body]) {
    const a=await prepare(Uint8Array.from(gunzipSync(readFileSync('assets/'+id+'.bin.gz'))).buffer,id)
    const rig=fitHeart(heart,a.vessels!)
    const joins=[...rig.joins,...rig.returns]
    const skins=joins.map((join,i)=>conduit(join,valves[i]?.leaflets??0))
    const parcels=trace(rig,skins,a.vessels!)
    const mat=new MeshBasicMaterial()
    const cords=chordae(heart,rig,skins,mat,mat)
    assert.equal(cords.fan.length,5)
    const p=new Vector3(),q=new Vector3()
    try {
      for (let k=0;k<65;k++) {
        const phase=k<=32?k/32:(k%16)/15
        const pulse=k<=32?circulationAt(phase):recordedBeat(phase,100,(k<=48?43:137)*100/60)
        const frame={...vitals(0),heart:pulse,lung:ventilationAt(k/64)}
        rig.pose(frame)
        if(k===8){
          parcels.update(frame,.8,2000)
          const layout=parcels.cells.instanceMatrix.array.slice()
          const coarse=parcels.cells.geometry.index!.count
          assert.ok(parcels.cells.count>0)
          parcels.update(frame,.8,20000)
          assert.deepEqual(parcels.cells.instanceMatrix.array,layout)
          assert.ok(parcels.cells.geometry.index!.count>coarse)
        }
        for(const [i,j] of joins.entries()) {
          const skin=skins[i],open=frame.heart.opening[i]??0
          skin.update(open)
          const pos=skin.jacket.attributes.position
          const last=skin.rows.length-1
          for(const [row,rim] of [[0,j.a],[last,j.b??j.cuff!]] as const) {
            const n=skin.rows[row].length
            assert.equal(n,rim.points.length)
            for(const point of rim.points) {
              let nearest=Infinity
              for(let v=0;v<n;v++) nearest=Math.min(nearest,p.fromBufferAttribute(pos,v+skin.offset[row]).distanceToSquared(point))
              assert.ok(nearest<1e-12,'rim detached at '+j.tag)
            }
          }
          if(!j.b) {
            near(skin.along(1,p).distanceTo(j.end),0)
            const {fluid,branches,sections}=a.vessels!
            const wall=fluid.geometry.attributes
            near(branches[j.branch].stationAt(j.join),j.station)
            const ends=joins.filter(v=>v.branch===j.branch).flatMap(v=>v.cuff!.points)
            for(const v of sections[j.branch][j.station]) {
              assert.equal(wall.cardiacPort.getX(v),0)
              chestPoint(p.fromBufferAttribute(wall.position,v),rig.origin,frame.lung.breath,q)
              near(Math.min(...ends.map(r=>r.distanceTo(q))),0,1e-9)
            }
          }
          if(skin.cusps) {
            const row=skin.row,n=skin.rows[row].length
            const cusp=skin.cusps.attributes.position
            for(let v=0;v<n;v++) {
              p.fromBufferAttribute(cusp,v)
              q.fromBufferAttribute(pos,v+skin.offset[row])
              near(p.distanceTo(q),0)
            }
            const leaf=skin.leaf!
            for(let k=0;k<leaf.count;k++){
              const next=k*leaf.sector
              for(let v=1;v<=leaf.sector/2;v++){
                const d=leaf.edge(next+v,p).distanceTo(leaf.edge(next-v,q))
                if(open===0)near(d,0)
                else if(open>.9&&v===leaf.sector/2)assert.ok(d>.001)
              }
            }
          }
          if(id.startsWith('anatomy')) anchors.push(j.center.clone())
          else near(j.center.distanceTo(anchors[k*joins.length+i]),0)
        }
        supports(cords)
        if(k===0||k===10||k===22||k===52)geometry(skins)
        for(const [i,join] of joins.entries()){
          const order=i-valves.length<0?0:i-valves.length
          if(!join.b) {
            near(parcels.project(join.branch,join.join,order,k,p)!,0)
            near(p.distanceTo(join.end),0)
            if(join.tag>=12&&join.tag<=15){
              parcels.center(join.branch,join.join-1e-8,order,q)
              near(p.distanceTo(q),0)
            }
          }
          if(join.b) {
            parcels.project(join.branch,.5,order,k,p)
            const mid=skins[i].along(.5,q)
            near(p.sub(mid).dot(join.axis),0)
          }
          const next=join.b?joins[i+1]:i>=valves.length?joins.find(v=>v.b&&v.index===join.index):undefined
          if(next){
            const a=parcels.project(join.branch,1,order,k,p)!
            const b=parcels.project(next.branch,0,order,k,q)!
            near(a,b)
            near(p.distanceTo(q),0)
          }
        }
      }
    } finally {cords.dispose();mat.dispose();parcels.dispose();skins.forEach(s=>s.dispose());a.dispose()}
  }
  heart.dispose()
})
