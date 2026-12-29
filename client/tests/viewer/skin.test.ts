import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { OrthographicCamera, Vector3 } from 'three'
import { surface,triangles,outerShell } from '../../scripts/alignment/surface.ts'
import { prepare } from '../../src/viewer/atlas/assets.ts'
import { frameCamera } from '../../src/viewer/atlas/journey.ts'
import { microscope } from '../../src/viewer/microscope.ts'
import { surfaceFit,skinPose } from '../../src/viewer/skin/fit.ts'
import { dermalLoop } from '../../src/viewer/skin/plexus.ts'
import { dermalTransport } from '../../src/viewer/skin/transport.ts'
import { adiposePose,adiposeView,adipocytes,adiposeSite,interstitialSites } from '../../src/viewer/skin/adipose.ts'
import { depotCenter,depotRadii,depotRipple } from '../../src/viewer/skin/depot.ts'
import { cutaneous } from '../../src/viewer/skin/index.ts'
import { gland } from '../../src/viewer/skin/gland.ts'
import { slide } from '../../src/viewer/micro/slide.ts'
import { rings,meshData } from '../../src/viewer/flow/collar.ts'
import { fraction,scatter } from '../../src/viewer/flow/particles.ts'
import { readings } from '../../src/simulation/physiology.ts'
import { library,find,resolve } from '#events'
import { transports } from '#data'
import { planFor, execute } from '#assistant'
import { session } from '#player'

const len=(a:Vector3,b:Vector3)=>assert.ok(a.distanceTo(b)<1e-7)
test('skin flow splits around the gland and carries patch and depot uptake into one return',()=>{
  const network=dermalLoop(),transport=dermalTransport(network)
  const {graph,routes,paths}=transport
  const balance=graph.nodes.map(()=>0)
  assert.equal(routes.length,network.bed.length+network.coil.length+network.branches.length)
  for(const edge of graph.channels){
    assert.ok(edge.flow>0&&graph.pressure[edge.start]>graph.pressure[edge.end])
    balance[edge.start]-=edge.flow
    balance[edge.end]+=edge.flow
  }
  for(const [i,v] of balance.entries())assert.ok(Math.abs(v-(i===0?-1:i===1?1:0))<1e-8)
  const p=new Vector3(),q=new Vector3()
  const visited=new Set<number>()
  for(const route of routes){
    assert.ok(route.fraction>0)
    route.at(0,p)
    len(network.origin,p)
    for(let j=1;j<=1500;j++){
      const {channel,radius}=route.at(j/1500,q)
      assert.ok(radius>=5.19&&q.distanceTo(p)<30)
      visited.add(channel)
      p.copy(q)
    }
    len(network.exit,p)
  }
  assert.equal(visited.size,paths.length)
  for(const patch of [false,true])for(let i=0;i<561;i++){
    const port=transport.access(patch,i)
    const entry=paths[port.at(0,p).channel-2].path
    assert.ok(patch?network.bed.some(b=>entry===b.path):network.branches.includes(entry))
    len(p,port.point)
    port.at(1,p)
    len(p,network.exit)
  }
  const blood=(clock:number)=>{
    const cells:number[][]=[]
    transport.perfuse(clock,p,(point,r,id)=>cells.push([...point.toArray(),r,id]))
    assert.ok(cells.length>0&&cells.length<=2000)
    return cells
  }
  const first=blood(1)
  assert.notDeepEqual(blood(2),first)
  assert.deepEqual(blood(1),first)
})

test('sweat follows the coiled duct, stops at zero secretion and retraces after a seek',()=>{
  const slideView=slide(0x341b21),duct=gland(slideView)
  const centers=duct.tube.path.getSpacedPoints(455),center=new Vector3()
  function frame(released:number){
    const packet:number[][]=[]
    duct.carried({sweat:1230,released},(p,d,w)=>{
      const t=fraction(scatter(packet.length)+released*.031)*455,i=Math.floor(t)
      center.lerpVectors(centers[i],centers[i+1],t-i)
      assert.ok(center.distanceTo(p)+d*.5<20)
      assert.ok(w>0&&w<=1)
      packet.push(p.toArray())
    })
    assert.equal(packet.length,207)
    return packet
  }
  try{
    duct.carried({sweat:0,released:40},()=>assert.fail('Stationary sweat is moving'))
    duct.carried({},()=>assert.fail('No sweat record'))
    const states=Array.from({length:11},(_,i)=>frame(i*231))
    assert.notDeepEqual(states[0],states[1])
    for(let i=10;i>=0;i--)assert.deepEqual(states[i],frame(i*231))
  }finally{duct.dispose();slideView.dispose()}
})

for(const sex of ['female','male'])test(sex+' skin surface, gland supply, dermal loops and vein share a frame',async()=>{
  const lens=microscope(),camera=new OrthographicCamera()
  const base={center:new Vector3(),span:1.85,yaw:0,pitch:0,shift:0}
  const network=dermalLoop()
  for(const tier of ['overview','anatomy']) {
    const id=tier+'-'+sex
    const p=new Vector3()
    const a=await prepare(Uint8Array.from(gunzipSync(readFileSync('assets/'+id+'.bin.gz'))).buffer,id)
    try {
      const skin=surface(outerShell(triangles(a.parts.get('skin')!)))
      const structures=[...a.parts].filter(([name])=>/^(femur|forearm|pelvis|ribs|humerus|lower_leg)/.test(name)&&!name.includes('muscle'))
        .map(([name,mesh])=>({name,wall:surface(triangles(mesh))}))
      for(const thigh of [false,true]){
        const site=surfaceFit(a,thigh)
        const tissue=cutaneous(site)
        assert.ok(site.site.distanceTo(site.anchor)>.01)
        assert.ok(site.site.distanceTo(site.anchor)<.116)
        const {arterial,venous,frame}=site
        assert.ok(Math.abs(site.outline(0))<.01)
        for(let y=-32000;y<=32000;y+=31)assert.ok(Math.abs(site.outline(y))<5000)
        for(const {mesh,link,end,enter,sides} of tissue.seams){
          const cut=meshData(mesh.geometry)
          const borders=rings(cut)
          assert.equal(borders.length,3,'Only the two parent ends and the skin bed are open')
          const port=enter?arterial:venous
          const position=a.vessels!.fluid.geometry.attributes.position
          const parent=new Set(a.vessels!.sections[port.branch.index].flat().map(i=>new Vector3().fromBufferAttribute(position,i).toArray().join()))
          const trunk=borders.filter(row=>row.every(i=>parent.has(cut.points[i].toArray().join())))
          assert.equal(trunk.length,2,'Both ends share the original vessel wall')
          const branch=borders.find(row=>!trunk.includes(row))!
          assert.equal(branch.length,sides)
          const rim=branch.map(i=>cut.points[i])
          const local=end.getAttribute('position')
          for(let i=0;i<sides;i++){
            const anchor=new Vector3().fromBufferAttribute(local,(enter?0:local.count-sides)+i).applyMatrix4(frame)
            assert.ok(rim.some(v=>v.distanceTo(anchor)<1e-7),'Mismatched capillary entrance')
          }
          const faces=triangles(mesh)
          const vessel=surface(faces),near=new Vector3(),normal=new Vector3()
          for(const {center,radius} of tissue.cells){
            const gap=vessel.nearest(p.copy(center).applyMatrix4(frame),near,normal,(radius+2)*1e-6)
            assert.ok(gap>=(radius+1.5)*1e-6,'fat cell intersects a supply or drainage vessel')
          }
          assert.equal(faces.some(t=>skin.intersects(t)),false,'skin')
          for(const {name,wall}of structures)assert.equal(faces.some(t=>wall.intersects(t)),false,name)
          for(const attribute of ['position','normal']){
            const a=link.getAttribute(attribute),b=end.getAttribute(attribute)
            const vertex=(j:number)=>new Vector3().fromBufferAttribute(a,(enter?a.count-sides:0)+j)
            const ring=Array.from({length:sides},(_,j)=>new Vector3().fromBufferAttribute(b,(enter?0:b.count-sides)+j))
            const start=ring.findIndex(v=>v.equals(vertex(0)))
            assert.notEqual(start,-1)
            for(let j=0;j<sides;j++)len(vertex(j),ring[(start+j)%sides])
          }
        }
        assert.ok(network.feed.getTangent(0).transformDirection(frame).dot(site.inlet.getTangent(1))>.9999)
        assert.ok(network.drain.getTangent(1).transformDirection(frame).dot(site.outlet.getTangent(0))>.9999)
        arterial.branch.sample(arterial.t,p)
        len(p,site.inlet.getPointAt(0))
        venous.branch.sample(venous.t,p)
        len(p,site.outlet.getPointAt(1))
        len(site.inlet.getPointAt(1),network.origin.clone().applyMatrix4(frame))
        len(site.outlet.getPointAt(0),network.exit.clone().applyMatrix4(frame))
        for(const {path} of network.bed) {
          len(network.feed.getPoint(1),path.getPoint(0))
          len(network.drain.getPoint(0),path.getPoint(1))
        }
        for(const path of network.branches){
          len(path.getPoint(0),network.origin)
          len(path.getPoint(1),network.exit)
          for(let i=0;i<=60;i++) {
            const v=path.getPointAt(i/60)
            assert.ok(v.x<=-2200&&v.x>=-3020)
            assert.ok(v.y<420&&v.y>=-420)
          }
        }
        for(const phase of [.13,.25,.5,.78,.96]) {
          const pose=skinPose(base,.55,{kind:thigh?'injection':'patch',phase},site)
          frameCamera(camera,pose,.55,4)
          const local=lens.mount(camera,frame,17000)
          for(const point of [network.origin,network.exit,network.bed[3].middle]){
            const u=point.clone().applyMatrix4(frame).project(camera)
            const v=point.clone().project(local)
            assert.ok(Math.abs(u.x-v.x)+Math.abs(u.y-v.y)<1e-7)
          }
        }
        if(thigh)for(const aspect of [.48,1.69]){
          const {field}=tissue
          const enter=adiposePose(base,aspect,site,field,.5)
          const fluid=adiposePose(base,aspect,site,field,.5,1)
          len(enter.center,field.center.clone().applyMatrix4(frame))
          len(fluid.center,field.pocket.clone().applyMatrix4(frame))
          assert.ok(fluid.span<enter.span)
          frameCamera(camera,fluid,aspect,4)
          const projection=field.pocket.clone().project(lens.mount(camera,frame,17000))
          assert.ok(Math.hypot(projection.x,projection.y)<1e-7)
        }
        tissue.dispose()
      }
    }finally{a.dispose()}
  }
})

test('physiology profiles match the source identity, clock, interventions and gaps',()=>{
  const runs:Record<string,number>={}
  for(const {id,tracks} of library.values()){
    const d=find(id)
    if(d.kind!=='recorded'||!d.recording||!Object.hasOwn(transports[d.recording]??{},'profiles'))continue
    for(const i of tracks.keys()){
      const run=resolve(id,i).model()
      assert.ok(run.track)
      const signals=readings(run,d.recording,id,i)
      const {profile}=signals
      assert.throws(()=>readings(run,d.recording!,id,i+1))
      assert.throws(()=>signals.sample(run.horizon+.1))
      for(const t of run.time)assert.ok(profile.time.includes(t))
      for(const [k,f] of Object.entries(profile.series)) {
        const gap=f.values.findIndex(x=>x===null)
        if(gap>0) assert.equal(signals.sample((profile.time[gap-1]+profile.time[gap])/2).at[k],null)
        if(f.integral && f.integral!=='oxygen'&&f.integral!=='carbon')
          assert.ok(f.values.every((v,i,a)=>!i||v!>=a[i-1]!))
      }
      runs[id]=(runs[id]??0)+1
    }
  }
  assert.deepEqual(runs,{
    'standard-meal':1,water:1,'water-with-sodium':1,exercise:2,breath:2,altitude:1,
    'cold-water':1,cough:1,stress:1,'fluid-loss':1,
  })
})

test('exposure, transport and interrupted playback follow the original source seconds',()=>{
  function open(id:string) {
    const plan=planFor({ event: id }, 'male')
    const event=resolve(plan.event)
    const p=session(event,plan)
    const at=(t:number)=>{
      p.seek(p.cut.seek(t))
      return event.depiction!.sample(p.current())
    }
    return {at,p}
  }
  const high=open('altitude')
  assert.equal(high.at(50).physiology!.at.ambient,760)
  const intake=high.at(50.02)
  assert.equal(intake.physiology!.at.ambient,525)
  assert.ok(intake.vital.measured!.oxygen!<0)
  assert.equal(high.at(950).vital.measured!.saturation,.913)
  const cold=open('cold-water')
  assert.equal(cold.at(50).surface?.contact,false)
  assert.equal(cold.at(50.02).surface?.contact,true)
  assert.equal(cold.at(3650.02).surface?.contact,false)
  const skin=cold.at(500)
  assert.equal(skin.surface?.sweat,undefined)
  assert.ok(skin.surface!.skin!<skin.surface!.core!)
  const fluid=open('fluid-loss')
  const early=fluid.at(46)
  const end=fluid.at(14520)
  assert.ok(Math.abs(end.surface!.released!-256.85674674)<1e-6)
  assert.ok(end.surface!.perfused!>early.surface!.perfused!)
  assert.deepEqual(fluid.at(46),early)
  assert.match(execute(fluid.p, { op: 'inspect', target: 'sweat' }, 0),/whole-body/i)
  const cough=open('cough')
  assert.equal(cough.at(31).vital.lung.airflow,-5464.1)
})

test('the adipose sample shares a perfused branch and leaves the depot and fluid clear',()=>{
  const network=dermalLoop(),transport=dermalTransport(network)
  const field=adiposeSite({network,transport},[])
  assert.ok(network.branches.includes(field.branch.path))
  assert.equal(field.channels.size,network.branches.length)
  assert.ok(transport.routes.some(route=>route.main.path===field.branch))
  assert.ok(field.clearance(field.pocket)>2.1)
  const radii=depotRadii.clone().multiplyScalar(1+depotRipple)
  const cells=adipocytes(field).sort((a,b)=>a.center.y-b.center.y)
  assert.ok(cells.length>0)
  const p=new Vector3()
  for(const [i,{center,radius}] of cells.entries()){
    assert.ok(center.distanceTo(field.pocket)>radius+2)
    assert.ok(field.clearance(center)>radius+1.7)
    const margin=(p.copy(center).sub(depotCenter).divide(radii).length()-1)*Math.min(...radii.toArray())
    assert.ok(margin>=radius-1e-9)
    for(let j=i+1;j<cells.length&&cells[j].center.y<center.y+160;j++){
      assert.ok(center.distanceTo(cells[j].center)>radius+cells[j].radius+1.7)
    }
  }
  const fluid=interstitialSites(field,cells)
  assert.ok(fluid.length>0)
  for(const point of fluid){
    assert.ok(field.clearance(point)>1.5)
    assert.ok(cells.every(({center,radius})=>point.distanceTo(center)>radius+1.5))
  }
})

test('only absolute readings colour the plasma and fluid between fat cells',()=>{
  for(const body of ['male','female'] as const)for(const id of ['azithromycin','tirzepatide']){
    const p=session(resolve(id),planFor({ event: id }, body))
    const d=p.event.depiction!
    const [start,end]=d.sections.adipose
    p.seek(15*(start+end))
    const data=d.sample(p.current()),skin=adiposeView(data)!
    assert.equal(skin.kind,'adipose')
    assert.equal(skin.concentration,data.exposure!.strength.plasma)
    assert.equal(skin.interstitial,id==='azithromycin'?data.exposure!.strength.fat:undefined)
    p.seek(0)
    execute(p, { op: 'inspect', target: 'adipose' }, 0)
    const selected=adiposeView(d.sample(p.current()))
    assert.equal(selected?.kind,'adipose')
    assert.equal(selected?.inspect,true)
    assert.equal(adiposeView(data,0)?.phase,0)
  }
})

test('the subcutaneous display follows its own input separately from circulating material',()=>{
  for(const id of ['liraglutide','semaglutide','regular-human-insulin','tirzepatide']){
    const p=session(resolve(id),planFor({ event: id }, 'female'))
    const d=p.event.depiction!
    const [start,end]=d.sections.skin
    let last=0
    for(let i=0;i<=100;i++){
      p.seek(30*(start+(end-start)*i/100))
      const sample=d.sample(p.current())
      const depot=sample.surface!
      assert.equal(depot.kind,'injection')
      assert.ok(depot.released!>=last&&depot.released!<1,id)
      assert.ok(depot.rate!>=0&&depot.rate!<=1)
      last=depot.released!
      p.inspect('skin')
      const held=d.sample(p.current())
      assert.equal(held.surface!.released,last)
      assert.deepEqual(held.colorant,sample.colorant)
      p.restore()
    }
    assert.ok(last>.05)
    p.seek(0)
    p.inspect('skin')
    const initial=d.sample(p.current())
    assert.equal(initial.surface!.released,0)
    if(id==='semaglutide'||id==='liraglutide')assert.ok(initial.surface!.concentration!>0)
  }
})
