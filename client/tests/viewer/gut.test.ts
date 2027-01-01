import { test } from 'node:test'
import assert from 'node:assert/strict'
import { joined } from './rims.ts'
import guides from '../../../data/parameters/intestine.json' with { type:'json' }
import { displaced,liquidColumn,type Digestive } from '../../src/viewer/gut/trace.ts'
import { meniscusMesh,rippleSurface } from '../../src/viewer/gut/ripples.ts'
import { pylorus } from '../../src/viewer/gut/outlet.ts'
import { depth } from '../../src/viewer/gut/liquid.ts'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { Box3, Matrix4, OrthographicCamera, Ray, Vector3, Triangle } from 'three'
import { outerShell,surface,triangles } from '../../scripts/alignment/surface.ts'
import { prepare } from '../../src/viewer/atlas/assets.ts'
import { unpack } from '../../src/viewer/gut/format.ts'
import { openings, reservoirVolume } from '../../src/viewer/gut/storage.ts'
import { delivery,fluid } from '../../src/simulation/exposure/intake.ts'
import { granules,releasePath } from '../../src/viewer/gut/granules.ts'
import { respiratoryPose } from '../../src/viewer/heart/motion.ts'
import { tablet } from '../../src/viewer/gut/tablet.ts'
import { particles } from '../../src/viewer/flow/particles.ts'
import { view } from '../../src/viewer/atlas/state.ts'
import { reveal } from '../../src/viewer/gut/index.ts'
import { lining } from '../../src/viewer/gut/lining.ts'
import { frameCamera } from '../../src/viewer/atlas/journey.ts'
import { localCamera } from '../../src/viewer/micro/registration.ts'
import { focusFold,foldView,registerVillus } from '../../src/viewer/gut/site.ts'
import { connections,efflux,effluxCount,mesentery,returnFlow } from '../../src/viewer/gut/return.ts'
import { villousBed } from '../../src/viewer/gut/plexus.ts'
import { perfusion } from '../../src/viewer/flow/pressure.ts'
import { gastric } from '../../src/viewer/gut/pour.ts'
import { peristalsis } from '../../src/viewer/gut/swallow.ts'
import { swallow,profile,oral } from '../../src/simulation/oral.ts'
import { drinkModel } from '../../src/simulation/drink/model.ts'

const { input } = drinkModel('caffeine')

const load=(id:string)=>Uint8Array.from(gunzipSync(readFileSync('assets/'+id+'.bin.gz'))).buffer
const scaffold=unpack(load('tract'))
const near=(a:number,b:number,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol,a+' ≠ '+b)
const vec=()=>new Vector3()

function rims(ports:ReturnType<typeof connections>) {
  try{
    joined(ports.wall,[{geometry:ports.into,open:17,rims:1},{geometry:ports.out,open:19,rims:1}])
  }finally{for(const g of Object.values(ports))g.dispose()}
}

test('Closing the stomach outlet retains both drink and solute while mixing continues',()=>{
  const x=input()
  const closed=oral({...x,serving:{...x.serving,emptyingMinutes:0}})
  const held=closed.at(24)
  near(held.liquid,x.serving.drinkMl)
  near(held.mixedMl,x.serving.drinkMl)
  near(held.stomach,x.dose)
  assert.equal(held.outflow+held.emptiedMl+held.systemic+held.uptake,0)
  const control=oral({...x,solute:{...x.solute,uptakePerHour:0}}).at(24)
  const active=oral(x).at(24)
  near(control.absorbedMl,active.absorbedMl)
  assert.ok(control.absorbedMl>100 && control.lumen>0 && control.blood===0)
  assert.ok(active.blood>0 && active.lumenMl>0 && active.wallMl>0)
})

test('Malformed and truncated digestive surfaces are rejected',()=>{
  const b=load('tract')
  assert.throws(()=>unpack(b.slice(4)))
  assert.throws(()=>unpack(b.slice(0,-2)))
  const tail=scaffold.groups.at(-1)!
  assert.throws(()=>unpack(b.slice(0,tail.byteOffset+tail.byteLength)))
  new Uint32Array(b)[0]=0
  assert.throws(()=>unpack(b))
})

for(const body of ['female','male']) {
  test(body+' lumen and serosa have only two open ends at both levels of detail',async()=>{
    let reference:Float32Array|undefined
    for(const id of ['overview-'+body,'anatomy-'+body]) {
      const a=await prepare(load(id),id,scaffold)
      try {
        const {groups,positions,villus,surfaces,capacity,intestine,axis}=a.digestive!
        assert.equal(capacity.distance(0),0)
        assert.equal(capacity.distance(capacity.capacity),1)
        for(let i=1;i<capacity.cumulative.length;i++){
          assert.ok(capacity.cumulative[i]>capacity.cumulative[i-1])
          near(capacity.distance(capacity.cumulative[i]),i/960)
        }
        for(const layer of [2,6]) {
          const f=groups[layer]
          for(let i=0;i<f.length;i+=3) {
            const x=f[i],y=f[i+1],z=f[i+2]
            const station=Math.min(axis.getW(x),axis.getW(y),axis.getW(z))+.125
            const point=(k:number)=>new Vector3().fromBufferAttribute(positions,k)
            const face=new Triangle(point(x),point(y),point(z))
            const radial=face.getMidpoint(new Vector3()).sub(intestine.getPoint((station-36)/240))
            assert.ok(face.getNormal(new Vector3()).dot(radial)>0)
          }
        }
        assert.ok(positions.array.every(Number.isFinite))
        const data=Float32Array.from(positions.array)
        if(reference) assert.deepEqual(data,reference)
        reference=data
        for(const start of [0,4]) {
          const faces=Uint32Array.from(groups.slice(start,start+4).flatMap(a=>Array.from(a)))
          assert.deepEqual(openings(faces).map(loop=>loop.length),[16,60])
        }
        for(const {geometry,name} of surfaces) {
          assert.ok(geometry.attributes.normal.array.every(Number.isFinite))
          assert.equal(a.parts.get(name)?.geometry,geometry)
        }
        near(villus.outer.distanceTo(villus.returnSite.p),villus.returnSite.radius)
        const bed=a.vessels!.branches.find(b=>b.to==='gut')!
        near(bed.stations.at(-1)!.p.distanceTo(villus.returnSite.p),0)
        assert.ok(villus.inner.distanceTo(villus.outer)>.001)
      } finally {a.dispose()}
    }
  })
  test(body+' gastric level integrates to the requested volume without piercing the contour',async()=>{
    const id='anatomy-'+body
    const a=await prepare(load(id),id,scaffold)
    try {
      const {storage}=a.digestive!
      const run=oral(input())
      for(const t of [0,5,5.4,12,18,30,42,50,60,240,600,1200,3600,28800,50,0]) {
        const ml=run.at(t/60).gastricMl
        const {level,capacity,plane,wet}=storage.fill(ml)
        assert.ok(capacity>ml && plane.length>0 && wet.length)
        assert.ok(plane.every(p=>Math.abs(p.y-level)<1e-9))
        near(reservoirVolume(storage.moved,storage.index,level),ml,.002)
      }
    } finally {a.dispose()}
  })
  test(body+' moving gastric surface closes at the rim and preserves the liquid volume',async()=>{
    const id='anatomy-'+body
    const a=await prepare(load(id),id,scaffold)
    const storage=a.digestive!.storage
    const draw=meniscusMesh(storage)
    try{
      for(const ml of [3,22,70,144,255,390,510,775,965,0]){
        const {plane,level,center}=storage.fill(ml,ml/97,.5)
        const {index,moved}=storage
        const faces:Triangle[]=[]
        for(let i=0;i<index.length;i+=3)faces.push(new Triangle(moved[index[i]],moved[index[i+1]],moved[index[i+2]]))
        const enclosure=surface(faces)
        draw.update(plane,.9,.91,center,true)
        const {nodes,indices}=rippleSurface(storage,plane,.9,.91,center)
        assert.equal(indices.length,draw.geometry.drawRange.count)
        assert.ok(indices.every(j=>j<nodes.length))
        let amplitude=0,volume=0
        for(const v of nodes){
          const q=v.p.clone()
          q.y+=v.height
          amplitude=Math.max(amplitude,Math.abs(v.height))
          if(v.edge)near(q.y,level)
          if(v.room>.0001)assert.ok(enclosure.inside(q),body+' '+ml+' mL')
          near(draw.geometry.attributes.position.getY(v.id),q.y,1e-6)
          volume+=v.height*v.area*1e6/6
        }
        if(ml>3)assert.ok(amplitude>1e-4)
        near(volume,0,1e-8)
        const previous=nodes.map(v=>v.height)
        const sample=(t:number)=>rippleSurface(storage,plane,t,.91,center).nodes.map(v=>v.height)
        if(ml>3)assert.notDeepEqual(sample(.1),previous)
        assert.deepEqual(sample(.9),previous)
      }
    }finally{draw.geometry.dispose();a.dispose()}
  })
  test(body+' pyloric flow stays inside the moving wall and joins the bowel at its true depth',async()=>{
    const id='anatomy-'+body
    const a=await prepare(load(id),id,scaffold)
    const tract=a.digestive!,{storage,axis,positions}=tract
    const {rim}=tract.sweep!.surface(positions.count)
    const {geometry,vertices,update}=pylorus(tract,rim)
    try{
      for(const ml of [3,38,84,220]){
        const time=ml/29,gate=.66
        const {level,distention}=storage.fill(ml,time,gate)
        const {index,moved}=storage
        const faces:Triangle[]=[]
        for(let i=0;i<index.length;i+=3)faces.push(new Triangle(moved[index[i]],moved[index[i+1]],moved[index[i+2]]))
        const enclosure=surface(faces)
        for(const fill of [.12,.54,.73,1]){
          const column={level:fill,reach:.72,time}
          update(column,gate,level)
          if(ml===220){
            assert.equal(geometry.drawRange.count,0)
            continue
          }
          assert.ok(geometry.drawRange.count>0)
          const wet=fill+.14*fill*(1-fill)*Math.sin(36*.89-3*time)
          let joined=0
          for(const [j,v] of vertices.entries()){
            const p=new Vector3().fromBufferAttribute(geometry.attributes.position,j)
            if(axis.getW(v)<36){
              if(p.y>level)assert.ok(enclosure.inside(p),body+' '+ml+'mL at '+axis.getW(v))
              continue
            }
            const expected=new Vector3().fromBufferAttribute(rim,v)
              .lerp(new Vector3().fromBufferAttribute(positions,v),Math.min(1,wet/Math.max(.00001,rim.getW(v))))
              .lerp(new Vector3().fromBufferAttribute(axis,v),.012)
            tract.sweep!.transform(expected,36,distention,expected)
            assert.ok(expected.distanceTo(p)<1e-6)
            joined++
          }
          assert.equal(joined,24)
          update(column,0,level)
          assert.equal(geometry.drawRange.count,0)
          update({...column,reach:0},gate,level)
          assert.equal(geometry.drawRange.count,0)
        }
      }
    }finally{geometry.dispose();a.dispose()}
  })
  test(body+' open pylorus keeps the stomach lining inside the outer wall as the stomach fills',async()=>{
    const id='overview-'+body
    const a=await prepare(load(id),id,scaffold)
    try{
      const {groups,storage,positions,axis}=a.digestive!
      const points=new Map<number,Vector3>()
      const vertex=(i:number)=>{
        if(!points.has(i))points.set(i,vec())
        return points.get(i)!
      }
      const faces:Triangle[]=[]
      for(const wall of [groups[1],groups[5]])for(let j=0;j<wall.length;j+=3){
        if(axis.getW(wall[j])>=32)faces.push(new Triangle(vertex(wall[j]),vertex(wall[j+1]),vertex(wall[j+2])))
      }
      const offset=vec()
      assert.ok(faces.length)
      for(let step=0;step<=32;step++){
        const {distention}=storage.fill(1050*step/32,37*step,1)
        for(const [i,p] of points)p.fromBufferAttribute(positions,i)
          .addScaledVector(offset.fromBufferAttribute(storage.offset,i),distention).multiplyScalar(1000)
        const wall=surface(faces)
        assert.ok(!faces.some(wall.intersects),id+' at fill '+step+'/32')
      }
    }finally{a.dispose()}
  })
  test(body+' stomach accommodates the full water run without piercing the skin or folding through itself',async()=>{
    const id='anatomy-'+body
    const a=await prepare(load(id),id,scaffold)
    try {
      const skin=surface(outerShell(triangles(a.parts.get('skin')!)))
      const {positions,storage,groups}=a.digestive!
      for(let ml=0;ml<=1050;ml+=25) {
        const {level,capacity,distention,plane}=storage.fill(ml)
        assert.ok(capacity>=ml && (ml===0||plane.length))
        near(reservoirVolume(storage.moved,storage.index,level),ml,.001)
        if(ml%150)continue
        const faces:Triangle[]=[]
        for(const j of [1,5]){
          const points:Vector3[]=[]
          const at=(i:number)=>points[i]??=vec().fromBufferAttribute(positions,i)
            .addScaledVector(vec().fromBufferAttribute(storage.offset,i),distention).multiplyScalar(1000)
          const f=groups[j]
          for(let i=0;i<f.length;i+=3)faces.push(new Triangle(at(f[i]),at(f[i+1]),at(f[i+2])))
        }
        const stomach=surface(faces)
        assert.equal(faces.find(t=>!skin.inside(t.a)||skin.intersects(t)||stomach.intersects(t)),undefined)
      }
    } finally{a.dispose()}
  })
  test(body+' travelling sips stay clear of the airway and keep their volume across contractions',async()=>{
    const id='anatomy-'+body
    const a=await prepare(load(id),id,scaffold)
    const path=peristalsis(a.digestive!)
    try {
      const tube=a.parts.get('trachea')!
      const index=tube.geometry.index!.array
      const at=(k:number)=>vec().fromBufferAttribute(tube.geometry.attributes.position,index[k]).applyMatrix4(tube.matrixWorld)
      const faces=Array.from({length:index.length/3},(_,k)=>new Triangle(at(k*3),at(k*3+1),at(k*3+2)))
      const bounds=new Box3().setFromObject(tube).expandByScalar(.005)
      const q=vec()
      for(let step=0;step<=64;step++) {
        const {boluses}=swallow(profile.serving,step/10)
        const actual=path.update(boluses)
        actual.forEach((v,i)=>near(v,boluses[i].volume,.022))
        for(const entry of path.vertices) {
          if(!entry || !bounds.containsPoint(entry.p)) continue
          for(const tri of faces) {
            if(Math.abs(tri.a.y-entry.p.y)>.03) continue
            tri.closestPointToPoint(entry.p,q)
            assert.ok(q.distanceTo(entry.p)>.0005)
          }
        }
      }
      path.update([])
      assert.equal(path.slug.drawRange.count,0)
      assert.ok(path.contour.array.every(x=>Math.abs(x)<1e-8))
    } finally {path.slug.dispose();a.dispose()}
  })
}

test('perfusion rejects isolated vessels, missing endpoints and non-finite resistance',()=>{
  const link=(a:number,b:number,length=42)=>({a,b,length,flow:0})
  assert.throws(()=>perfusion([link(0,1),link(2,3)],new Float64Array(4),0,3),/Disconnected/)
  assert.throws(()=>perfusion([link(0,1)],new Float64Array(3),0,1),/Missing/)
  assert.throws(()=>perfusion([link(0,1,Infinity)],new Float64Array(2),0,1),/resistance/)
  assert.throws(()=>perfusion([link(0,1,0)],new Float64Array(2),0,1),/segment/)
})

test('both villi join the incoming intestinal bed and portal return in world coordinates',async()=>{
  const {gastric}=await import('../../src/viewer/gut/pour.ts')
  const run=oral(input())
  for(const id of ['anatomy-female','anatomy-male']){
    const body=await prepare(load(id),id,scaffold)
    try{
      const tract=body.digestive!
      const tap=registerVillus(tract,body.vessels!)
      const {inlet,outlet,capillary,incoming,world,vein}=tap
      rims(connections(tap))
      const bed=villousBed(tap)
      const balance=new Float64Array(bed.joints.length)
      const degrees=new Uint16Array(balance.length)
      for(const {a,b,path,start,flow}of bed.edges){
        near(path.getPointAt(0).distanceTo(bed.joints[start]),0)
        near(path.getPointAt(1).distanceTo(bed.joints[a===start?b:a]),0)
        assert.ok(bed.pressure[a]>bed.pressure[b]&&flow>0)
        balance[a]-=flow
        balance[b]+=flow
        degrees[a]++
        degrees[b]++
      }
      near(bed.joints[bed.inlet].distanceTo(inlet.getPointAt(1)),0)
      near(bed.joints[bed.outlet].distanceTo(outlet.getPointAt(0)),0)
      for(const [i,value] of balance.entries()){
        near(value,i===bed.inlet?-1:i===bed.outlet?1:0,1e-10)
        assert.ok(degrees[i]>=2||i===bed.inlet||i===bed.outlet)
      }
      const covered=new Set()
      const p=vec()
      for(let i=0;i<4096;i++){
        const route=bed.route(i)
        for(const link of route.links)covered.add(link)
        route.point(0,p)
        near(p.distanceTo(bed.joints[bed.inlet]),0)
        route.point(1,p)
        near(p.distanceTo(bed.joints[bed.outlet]),0)
      }
      assert.equal(covered.size,bed.edges.length)
      near(inlet.getPoint(0).applyMatrix4(world).distanceTo(incoming),0)
      near(inlet.getPoint(1).distanceTo(capillary.getPoint(0)),0)
      near(outlet.getPoint(0).distanceTo(capillary.getPoint(1)),0)
      near(outlet.getPoint(1).applyMatrix4(world).distanceTo(vein.stations[0].p),0)
      const layer=lining(tract)
      assert.ok(layer.count>600&&layer.neighbors.length>120)
      const lens=localCamera(1e-6,false,.002),cam=new OrthographicCamera(),breath=respiratoryPose()
      const fitted:Matrix4[]=[],micro:Matrix4[]=[]
      for(const fill of [0,.245,.75,1,.245]){
        breath.update(body.vessels,fill*3-.51)
        layer.move(fill,(i,m)=>{
          fitted[i]=m.clone()
          const r=layer.roots[i],v=vec().setFromMatrixPosition(m)
          near(r.face.closestPointToPoint(v,vec()).distanceTo(v),0)
          if(i===layer.target)near(v.distanceTo(tract.villus.inner),0,5e-8)
          assert.ok(m.determinant()>0)
        })
        layer.detail(fill,(i,m)=>micro[i]=m.clone())
        assert.equal(micro.length,layer.neighbors.length)
        for(const aspect of [.47,1.61]){
          const base={center:tract.stomach,span:.12,yaw:.21,pitch:.04,shift:0}
          for(const t of [.235,.25,.273,.299,.48]){
            const pose=focusFold(base,tap,t,aspect,1,'venule',breath.point)
            frameCamera(cam,pose,aspect,4)
            if(t<=.273)near(reveal(tract,cam,view(),breath),1)
            const local=lens.align(cam,tap,breath)
            const pixels=new Set<number>()
            for(const m of fitted){
              const q=breath.point(vec().set(0,246,0).applyMatrix4(m)).project(cam)
              if(Math.max(Math.abs(q.x),Math.abs(q.y))<1)pixels.add(Math.floor(4*(1+q.x))+8*Math.floor(3*(1+q.y)))
            }
            if(t===.235)assert.ok(pixels.size>=46,'Incomplete coverage by the approaching villi')
            for(const [i,source] of layer.neighbors.entries()){
              const tip=vec().set(0,504,0)
              const a=breath.point(tip.clone().applyMatrix4(fitted[source])).project(cam)
              const b=local.bend(tip.applyMatrix4(micro[i])).project(local.camera)
              if(Math.max(Math.abs(a.x),Math.abs(a.y))<1)
                assert.ok(600*Math.hypot((a.x-b.x)*aspect,a.y-b.y)<.25,'Villus drift during magnification')
            }
          }
        }
      }
      near(tap.lacteal.getPoint(0).applyMatrix4(world).distanceTo(tap.collector.getPoint(0)),0)
      const surface=mesentery(body.vessels!,tap)
      assert.ok(surface.index!.count>300)
      const original=body.vessels!.fluid.geometry.attributes.position
      const points=surface.attributes.position
      const coords=new Set<string>()
      for(let i=0;i<original.count;i++){
        const v=vec().fromBufferAttribute(original,i)
        if(v.distanceTo(vein.stations[0].p)>.032)continue
        coords.add(v.applyMatrix4(tap.local).toArray().map(Math.fround).join())
      }
      for(let i=0;i<points.count;i++)assert.ok(coords.has(vec().fromBufferAttribute(points,i).toArray().join()))
      surface.dispose()
      for(const aspect of [.53,1,1.72]){
        const view=foldView(tap,.79,aspect)
        near(view.lens.applyMatrix4(world).distanceTo(vein.stations[0].p),0)
        assert.ok(view.span>3000)
      }
      for(const time of [0,.188,2.81,2479.3]){
        const markers:Vector3[]=[]
        efflux(tap,time,.77,(point,size,strength)=>{
          markers.push(point.clone().applyMatrix4(world))
          assert.ok(size>0&&size<=49&&strength>=0&&strength<=1)
        })
        assert.equal(markers.length,effluxCount)
        let seen=0
        returnFlow(tap,time,.77,(point,size)=>{
          near(point.distanceTo(markers[seen++]),0)
          assert.ok(size>0&&size<.00005)
        })
        assert.equal(seen,markers.length)
        returnFlow(tap,time,0,()=>assert.fail('A closed portal cannot emit solute'))
      }
      for(let i=0;i<=45;i++) {
        const t=(4.95+i*.05)/60
        const balance=run.at(t),field=run.field(t)
        const fill=gastric(tract,balance,field)
        const pool=reservoirVolume(tract.storage.moved,tract.storage.index,fill.level)
        near(pool+fill.volume,balance.gastricMl,.002)
        assert.ok(fill.head>=fill.tail && fill.volume>=0 && fill.volume<=balance.freshMl)
      }
    } finally {body.dispose()}
  }
})

test('the renderer rejects a flow packet beyond its allocated vertex count',()=>{
  const dots=particles(1)
  try{
    dots.begin(900,1)
    dots.add(vec(),1,0)
    dots.add(vec(),1,1)
    assert.throws(()=>dots.add(vec(),1,1),/capacity/)
    dots.end()
    assert.equal(dots.points.geometry.drawRange.count,1)
  }finally{dots.dispose()}
})

test('the falling stream terminates at the pool and preserves every sampled sip in both stomachs',async()=>{
  const {stream,gastric}=await import('../../src/viewer/gut/pour.ts')
  const run=oral(input())
  const {serving}=profile
  for(const id of ['anatomy-female','anatomy-male']){
    const body=await prepare(load(id),id,scaffold)
    const a=body.digestive!
    const inlet=stream(a)
    const position=inlet.geometry.attributes.position
    const {index,moved}=a.storage
    const count=index.length-3*openings(a.groups[1]).reduce((n,v)=>n+v.length,0)
    try {
      for(const k of [0,2,8,11])for(const age of [.06,.18,.3,.72,.97,1.11,1.213,1.3]){
        const t=k*serving.intervalSeconds+serving.transitSeconds+age
        const balance=run.at(t/60),field=run.field(t/60)
        const fill=gastric(a,balance,field)
        const measured=inlet.update(fill,t*.63)
        near(measured,fill.volume,.001)
        if(!fill.volume){
          assert.equal(inlet.geometry.drawRange.count,0)
          continue
        }
        near(fill.inlet.v0.distanceTo(a.swallow.getPoint(1)),0)
        near(fill.inlet.v3.y,fill.level)
        const points=moved.map(v=>v.clone().multiplyScalar(1000))
        const faces=[]
        for(let j=0;j<count;j+=3)faces.push(new Triangle(points[index[j]],points[index[j+1]],points[index[j+2]]))
        const walls=surface(faces)
        for(let j=0;j<position.count;j+=7){
          const p=vec().fromBufferAttribute(position,j).multiplyScalar(1000)
          assert.ok(walls.inside(p)||walls.nearest(p,vec(),vec())<.08,id+' inlet '+t+' s, vertex '+j)
        }
      }
    } finally {inlet.geometry.dispose();body.dispose()}
  }
})

test('The carrier and the drink share gastric emptying, mixing and intestinal liquid transfer',()=>{
  const run=oral(input())
  const {serving}=profile
  for(const t of [0,5.4,6,11,198,436,1132,4728,9800]){
    const active=run.at(t/60),other=fluid(serving,t)
    near(other.gastric*serving.drinkMl,active.liquid,.002)
    near(other.fresh*serving.drinkMl,active.freshMl,.006)
    near(other.lumen*serving.drinkMl,active.lumenMl,.002)
    near(other.outflow,active.outflow,.00015)
  }
  for(const t of [.1,4.25,5.81,14,18.01,210,245,1872,13e3]){
    const g=delivery({route:'tablet'},{elapsed:t,strength:{},release:null,absorption:null})!
    const {cup,throat,boluses,serving}=g.oral!
    near(throat*serving.drinkMl,boluses.reduce((total,s)=>total+s.volume,0))
    near((cup+throat)*serving.drinkMl+g.moved!+g.water!,serving.drinkMl+profile.carrier.initialMl)
    assert.ok(g.chyme!<=g.moved!&&g.chyme!>=0)
  }
})

function outletClearance(tract:Digestive,pill:ReturnType<typeof tablet>){
  const {positions,axis,storage,groups}=tract
  const points=new Map<number,Vector3>()
  const point=(i:number)=>{
    if(!points.has(i))points.set(i,vec())
    return points.get(i)!
  }
  const faces:Triangle[]=[]
  for(const row of groups.slice(1,3))for(let j=0;j<row.length;j+=3){
    const s=axis.getW(row[j])
    if(s>=32&&s<=42)faces.push(new Triangle(point(row[j]),point(row[j+1]),point(row[j+2])))
  }
  const mesh=pill.group
  const {length,radius}=mesh.geometry.parameters
  const top=vec().setY(length/2),bottom=vec().setY(-length/2)
  const ray=new Ray(bottom,vec().setY(1)),hit=vec(),q=vec(),inverse=new Matrix4()
  function clear(a:Vector3,b:Vector3){
    const distance=ray.distanceSqToSegment(a,b,hit)
    return hit.y>top.y||distance>radius**2
  }
  // In capsule coordinates every point on the wall must clear the entire shaft and both caps.
  function outside(face:Triangle){
    if(ray.intersectTriangle(face.a,face.b,face.c,false,hit)&&hit.y<=top.y)return false
    for(const cap of [top,bottom])if(face.closestPointToPoint(cap,q).distanceToSquared(cap)<=radius**2)return false
    return clear(face.a,face.b)&&clear(face.b,face.c)&&clear(face.c,face.a)
  }
  assert.ok(faces.length>0)
  const previous=new Vector3()
  for(let elapsed=625;elapsed<=1050;elapsed++){
    const meal=delivery({route:'capsule',coated:true},{elapsed,strength:{},release:null,absorption:null})!
    const d=meal.oral!
    const pool=gastric(tract,{freshMl:d.fresh,gastricMl:meal.water!},d)
    pill.set(d,1,pool)
    assert.ok(mesh.visible)
    if(elapsed>625)assert.ok(mesh.position.distanceTo(previous)<.002,'Capsule jumps at '+elapsed+' s')
    previous.copy(mesh.position)
    mesh.updateMatrixWorld()
    inverse.copy(mesh.matrixWorld).invert()
    for(const [i,p] of points){
      p.fromBufferAttribute(positions,i).addScaledVector(q.fromBufferAttribute(storage.offset,i),pool.distention)
      tract.sweep!.transform(p,axis.getW(i),pool.distention,p).applyMatrix4(inverse)
    }
    assert.ok(faces.every(outside),'Capsule contacts wall at '+elapsed+' s')
  }
}

for(const body of ['female','male']) {
  test(body+' capsule follows the bolus through the bend, gastric inlet, outlet and proximal intestine',async()=>{
    const id='anatomy-'+body
    const a=await prepare(load(id),id,scaffold)
    const tract=a.digestive!
    const {positions,groups,storage}=tract
    const pill=tablet(tract),throat=peristalsis(tract)
    const coated=granules(tract,respiratoryPose())
    const mesh=pill.group
    const faces:Triangle[]=[],points:Vector3[]=[]
    const point=(index:number)=>points[index]??=vec()
    for(const g of groups.slice(0,3)){
      for(let i=0;i<g.length;i+=3)faces.push(new Triangle(point(g[i]),point(g[i+1]),point(g[i+2])))
    }
    const q=vec(),v=vec()
    try{
      for(const elapsed of [.81,3.2,5.55,6.1,6.258,7.6,16,617,782,854,974,1220,1611,6.1]){
        const meal=delivery({route:'capsule',coated:true},{elapsed,strength:{},release:null,absorption:null})!
        const d=meal.oral!
        throat.update(d.boluses)
        const fill=gastric(tract,{freshMl:d.fresh,gastricMl:meal.water!},d)
        pill.set(d,1,fill)
        assert.ok(mesh.visible)
        if(d.transit<0){
          const sip=d.boluses[0]
          assert.ok(sip.tail<=d.position&&sip.head>=d.position)
        }
        if(elapsed>10&&elapsed<120)assert.ok(mesh.position.y<fill.level)
        mesh.updateMatrixWorld()
        points.forEach((p,i)=>{
          p.fromBufferAttribute(positions,i).add(q.fromBufferAttribute(throat.contour,i))
            .addScaledVector(q.fromBufferAttribute(storage.offset,i),fill.distention)
          tract.sweep!.transform(p,tract.axis.getW(i),fill.distention,p).multiplyScalar(1000)
        })
        const wall=surface(faces)
        const attr=mesh.geometry.attributes.position
        for(let i=0;i<attr.count;i+=7){
          v.fromBufferAttribute(attr,i).applyMatrix4(mesh.matrixWorld).multiplyScalar(1000)
          assert.ok(wall.inside(v),elapsed+' s at vertex '+i)
        }
      }
      outletClearance(tract,pill)
      const transform=new Matrix4()
      const runs:number[][]=[]
      for(const elapsed of [923,2000,460,923]){
        const solid=1-.0003*elapsed
        const food=delivery({route:'capsule'},{elapsed,strength:{},release:null,absorption:null},solid)!
        const d=food.oral!
        d.coating={pellets:.62*(1-solid),dissolved:.2*(1-solid)}
        const pool=gastric(tract,{freshMl:d.fresh,gastricMl:food.water!},d)
        const path=releasePath(tract,d,pool)
        path(.35,q)
        assert.ok(q.distanceTo(pool.route.getPoint(1))<.00005)
        coated.release(d,pool,1,elapsed)
        assert.ok(coated.mesh.visible&&coated.mesh.count>24)
        points.forEach((p,i)=>{
          p.fromBufferAttribute(positions,i).addScaledVector(q.fromBufferAttribute(storage.offset,i),pool.distention)
          tract.sweep!.transform(p,tract.axis.getW(i),pool.distention,p).multiplyScalar(1000)
        })
        const wall=surface(faces)
        const run:number[]=[]
        for(let i=0;i<coated.mesh.count;i++){
          coated.mesh.getMatrixAt(i,transform)
          run.push(...transform.elements)
          v.setFromMatrixPosition(transform).multiplyScalar(1000)
          assert.ok(wall.inside(v),elapsed+' / '+i+' at '+v.toArray().join(','))
        }
        runs.push(run)
        coated.release(d,pool,0,elapsed)
        assert.equal(coated.mesh.visible,false)
      }
      assert.deepEqual(runs[0],runs.at(-1))
    }finally{coated.dispose();pill.dispose();throat.slug.dispose();a.dispose()}
  })
}

for(const body of ['female','male'] as const){
  test(body+' displaced liquid advances from one inlet and never wraps at the outlet',async()=>{
    const id='overview-'+body
    const a=await prepare(load(id),id,scaffold)
    try {
      const tract=a.digestive!,guide=guides[body]
      const {steps}=scaffold.poses![body]
      for(let i=0;i<steps;i++){
        const fill=i/(steps-1)
        const arc=tract.sweep!.travel(fill).getLength()*1000
        assert.ok(Math.abs(arc/guide.arcMm-1)<.08,body+' small bowel length '+arc+' at fill '+fill)
      }
      const errors=guide.points.map((xyz,i)=>vec().fromArray(xyz).multiplyScalar(.001).distanceTo(tract.sweep!.center(54+i)!))
      assert.ok(errors.reduce((sum,value)=>sum+value,0)/errors.length<.035)
      const camera=new OrthographicCamera(),pose=respiratoryPose()
      for(const station of [54,104,173,207,235,262,296,324,370,396]){
        const center=tract.sweep!.center(station)!
        frameCamera(camera,{center,span:.009,yaw:.7,pitch:-.3,shift:0},.55,4)
        near(reveal(tract,camera,view(),pose),1)
      }
      const {rim,normal}=tract.sweep!.surface(tract.positions.count)
      const mesh=tract.groups[2]
      const edge=vec(),sum=vec(),cross=vec(),first=vec(),next=vec()
      function area(h:number) {
        let total=0
        for(let i=0;i<960;i++){
          sum.set(0,0,0)
          for(let j=0;j<=24;j++){
            const index=mesh[(24*i+j%24)*6]
            next.set(rim.getX(index),rim.getY(index),rim.getZ(index))
            next.lerp(first.fromBufferAttribute(tract.positions,index),Math.min(1,h/Math.max(.00001,rim.getW(index))))
            if(j)sum.add(cross.crossVectors(edge,next))
            edge.copy(next)
            if(!h)near(first.fromBufferAttribute(normal,index).length(),1,1e-6)
          }
          total+=sum.length()/2
        }
        return total
      }
      const all=area(1)
      for(const f of [0,.02,.1,.25,.5,.8,.97,1])near(area(depth(f))/all,f,.005)
      for(const fill of [0,.255,1]){
        const capacity=tract.capacity.volume(fill)
        const advancing=liquidColumn(tract,fill,capacity/4,capacity/4,0)
        near(advancing.reach,tract.capacity.distance(capacity/2,fill))
        near(advancing.level,.5,.00001)
        const absorbed=liquidColumn(tract,fill,capacity/4,capacity/8,0)
        near(absorbed.reach,advancing.reach)
        near(absorbed.level,depth(.25))
        const seen=new Map<number,number>()
        let first=-1
        for(let i=0;i<=150;i++){
          const emptied=capacity*i/50
          let count=0
          displaced(tract,fill,emptied,(id,x)=>{
            if(first===-1)first=id
            if(i>51)assert.notEqual(id,first)
            assert.ok(x>=0&&x<=tract.capacity.distance(emptied,fill))
            if(seen.has(id))assert.ok(x>seen.get(id)!)
            seen.set(id,x)
            count++
          })
          if(i===0)assert.equal(count,0)
          if(i>50)assert.ok(count>100&&count<=224)
        }
        assert.ok(seen.size>450)
      }
    }finally{ a.dispose() }
  })
  test(body+' dissolved and solid contents follow the moving lumen through every intestinal bend',async()=>{
    const id='anatomy-'+body
    const a=await prepare(load(id),id,scaffold)
    try{
      const {sweep,positions,axis,groups}=a.digestive!
      const mesh=groups[2],rows=mesh.length/(24*6)
      const caps=openings(mesh)
      const point=vec()
      for(const fill of [0,.223,.731,1,.093]){
        const points:Vector3[]=[],faces:Triangle[]=[]
        const at=(i:number)=>{
          if(points[i])return points[i]
          const p=vec().fromBufferAttribute(positions,i)
          return points[i]=sweep!.transform(p,axis.getW(i),fill,p).multiplyScalar(1000)
        }
        for(let i=0;i<mesh.length;i+=3)faces.push(new Triangle(at(mesh[i]),at(mesh[i+1]),at(mesh[i+2])))
        for(const ring of caps){
          const center=ring.reduce((p,i)=>p.add(at(i)),vec()).divideScalar(ring.length)
          for(const [i,j] of ring.entries())faces.push(new Triangle(center,at(ring[(i+1)%ring.length]),at(j)))
        }
        const cross=vec()
        const enclosed=faces.reduce((v,{a,b,c})=>v+a.dot(cross.crossVectors(b,c)),0)/6000
        const volume=a.digestive!.capacity.volume(fill)
        near(volume,enclosed,.001)
        const column=liquidColumn(a.digestive!,fill,volume,volume*.32,fill*8)
        near(a.digestive!.capacity.distance(volume,fill),1)
        const wall=surface(faces)
        const path=sweep!.travel(fill)
        assert.equal(path.points.length,rows+1)
        for(let i=0;i<rows;i++){
          const u=(i+.5)/rows
          const where=' at '+fill+' fill, section '+i
          path.getPoint(u,point)
          assert.ok(wall.inside(point.multiplyScalar(1000)),'centreline'+where)
          for(const angle of [i*2.4,-i*2.4]){
            sweep!.content(u,angle,.65,fill,point)
            assert.ok(wall.inside(point.multiplyScalar(1000)),'dissolved tracer'+where)
            sweep!.content(u,angle,.53,fill,point,column)
            assert.ok(wall.inside(point.multiplyScalar(1000)),'liquid parcel'+where)
          }
          if(!i)continue
          const q=sweep!.center(36+i/(rows/240))!
          sweep!.transform(q,36+i/(rows/240),fill,point)
          near(point.distanceTo(path.points[i]),0)
        }
      }
    }finally{a.dispose()}
  })
}
