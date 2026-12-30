import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { scatter } from '../../src/viewer/flow/particles.ts'
import { Box3, DoubleSide, Mesh, MeshBasicMaterial, OrthographicCamera, Raycaster, Vector3 } from 'three'
import { prepare } from '../../src/viewer/atlas/assets.ts'
import { renalSampleWindow } from '../../src/viewer/micro/contour.ts'
import { renalSite,type SampleSite } from '../../src/viewer/molecular/sampling.ts'
import { tissuePose } from '../../src/viewer/atlas/relocate.ts'
import { frameCamera } from '../../src/viewer/atlas/journey.ts'
import { respiratoryPose } from '../../src/viewer/heart/motion.ts'
import type { VascularModel } from '../../src/viewer/flow/routes.ts'
import { renalVisit } from '../../src/viewer/renal/visit.ts'
import { objective } from '../../src/viewer/renal/lens.ts'
import { bindingSite } from '../../src/simulation/sites.ts'
import { angstrom,contact } from '../../src/viewer/micro/apical.ts'
import { localCamera } from '../../src/viewer/micro/registration.ts'
import { unit,reach } from '../../src/viewer/renal/site.ts'
import { glomerulus,renalWindow } from '../../src/viewer/renal/tuft.ts'
import { context,conduit,gates } from '../../src/viewer/renal/links.ts'
import { meshData,rings } from '../../src/viewer/flow/collar.ts'
import { proximal, returnTip, supplyTip } from '../../src/viewer/renal/paths.ts'
import { decodeRenal, type Renal } from '../../src/viewer/renal/fit.ts'
import { rim } from '../../src/viewer/renal/rim.ts'
import { surface,triangles,vertices } from '../../scripts/alignment/surface.ts'
import { amount } from '../../src/viewer/renal/drainage.ts'
import { collect,papillaryExit,pelvicExit,urinaryMarkers } from '../../src/viewer/renal/urine.ts'
import { volume } from '../../src/viewer/renal/tissue.ts'
import { drinkModel } from '../../src/simulation/drink/model.ts'
import { oral } from '../../src/simulation/oral.ts'

const { input } = drinkModel('caffeine')

function renalProjection(side:Renal['sides'][number],network:VascularModel){
  const lens=localCamera(unit)
  const camera=new OrthographicCamera()
  const motion=respiratoryPose()
  const v=new Vector3(),p=new Vector3()
  for(const breath of [0,.25,.72,1]){
    motion.update(network,breath)
    for(const ratio of [.487,1.5]){
      for(const time of [.07,.58,.98]){
        const frame=objective(time,ratio)
        const target=frame.center
        const markers=[target,supplyTip,returnTip,proximal.getPointAt(.48),proximal.getPointAt(.22),new Vector3()]
        for(const focus of markers){
          const point=v.copy(focus).applyMatrix4(side.world)
          frameCamera(camera,{...frame,center:motion.point(point),span:frame.span*unit,yaw:side.yaw+frame.yaw},ratio,4)
          const attached=lens.align(camera,side,motion)
          assert.ok(Math.abs(attached.span-frame.span)<1e-7)
          for(const marker of markers){
            const body=motion.point(v.copy(marker).applyMatrix4(side.world),p).project(camera)
            const cell=v.copy(marker).project(attached.camera)
            assert.ok(cell.z>=-1&&cell.z<=1)
            if(marker===focus)assert.ok(Math.hypot(cell.x,cell.y)<1e-6)
            if(Math.max(Math.abs(body.x),Math.abs(body.y))<=1){
              const pixels=600*Math.hypot((body.x-cell.x)*ratio,body.y-cell.y)
              assert.ok(pixels<1,'Kidney drift at 1200 px height was '+pixels+' px')
            }
          }
        }
      }
    }
  }
}

async function checkLinks(s:Renal['sides'][number]){
  const g=await glomerulus(load('glomerulus'))
  const joined=context(s,g)
  try{
    const {place,length}=g.blood
    const a=new Vector3(),b=new Vector3()
    for(const edge of [0,length]){
      place(edge-1e-7,4,a,s)
      place(edge+1e-7,4,b,s)
      assert.ok(a.distanceTo(b)<1e-5)
    }
    const paths=['inlet','outlet','tubule'] as const
    for(const [i,branch] of joined.branches.entries()){
      const original=gates(g,paths[i])[0]
      const rim=s.openings[paths[i]]
      assert.equal(rim.length,original.length)
      for(const p of original)assert.ok(rim.some(q=>p.distanceTo(q)<.00001))
      const faces=triangles(branch,vertices(branch).map(p=>p.multiplyScalar(.001)))
      const wall=surface(faces)
      assert.ok(!faces.some(wall.intersects),'Fold in the '+paths[i]+' transition')
      const openings=rings(meshData(branch.geometry))
      assert.equal(openings.length,4)
      assert.equal(openings.filter(r=>r.length===27).length,2)
      const normal=new Vector3()
      const radius=paths[i]==='tubule'?1.83:.232*3.8
      for(let j=0;j<=128;j++){
        s.extend(paths[i],reach*j/128,a)
        const clearance=wall.nearest(a,b,normal)-radius
        assert.ok(clearance>.25,'Insufficient cargo clearance along '+paths[i]+' at '+j)
      }
    }
  }finally{joined.dispose();g.dispose()}
}

function renalSample(body:Awaited<ReturnType<typeof prepare>>,renal:Renal,side:Renal['sides'][number]){
  const motion=respiratoryPose()
  const base={center:side.organ,span:.21,yaw:side.yaw,pitch:0,shift:0}
  for(const medium of ['tubule','interstitium'] as const){
    const site:SampleSite={organ:'kidney_'+side.side,medium,blood:false}
    const location=renalSite(site,renal)!
    const lumen=medium==='tubule'
    const {wall,kidney}=location
    assert.equal(kidney,side)
    assert.equal(wall,lumen?side.wall.ascending:side.wall.proximal)
    const {target,origin,span}=renalSampleWindow(lumen,wall)
    const capillary=wall.blood[Math.floor(wall.blood.length/2)]
    const axis=wall.lining[Math.floor(wall.lining.length/2)]
    assert.ok(capillary.distanceTo(target)>6.8)
    assert.ok(lumen?axis.distanceTo(target)<10:axis.distanceTo(target)>26)
    for(const breath of [-1,.645,2.217]){
      motion.update(body.vessels,breath)
      for(const aspect of [.47,1.65]){
        let last=base.span
        for(let n=0;n<=36;n++){
          const tissue={site,focus:n/36}
          const pose=tissuePose(body,base,{tissue},aspect,motion,renal)
          assert.ok(Number.isFinite(pose.center.length()+pose.yaw+pose.pitch+(pose.roll??0)))
          assert.ok(pose.span<=last+1e-10)
          last=pose.span
          if(n<36)continue
          assert.ok(pose.center.distanceTo(motion.point(origin.clone().applyMatrix4(wall.world)))<1e-10)
          assert.ok(Math.abs(pose.span*Math.min(1,aspect**.64)-span*1e-6)<1e-10)
        }
      }
    }
  }
}

function wallProjection(side:Renal['sides'][number],network:VascularModel){
  const local=localCamera(1e-6,true)
  const camera=new OrthographicCamera()
  const motion=respiratoryPose()
  for(const ratio of [.462,1.5])for(const breath of [-1,0,1.021,3.65]){
    motion.update(network,breath)
    const base={center:motion.point(side.organ),span:.144,yaw:2.73,pitch:.08,shift:0}
    const filter=renalVisit(base,side,{site:'glomerulus',from:'kidney',next:'tubule',
      phase:1,locked:false,effect:'diuresis'},ratio,motion)!
    for(const effect of ['diuresis','glucose','fluid']){
      const glucose=effect==='glucose'
      const visit=(phase:number)=>renalVisit(base,side,{site:'tubule',
        from:glucose?'kidney':'glomerulus',next:glucose?'binding':'ureter',
        locked:false,effect,phase},ratio,motion)!
      if(!glucose)assert.deepEqual(visit(0).pose,filter.pose)
      for(const t of [.437,.57,.78,.827,.91]){
        const {pose,wall}=visit(t)
        assert.ok(wall)
        assert.equal(wall.site,effect==='diuresis'?side.wall.ascending:side.wall.proximal)
        frameCamera(camera,pose,ratio,4)
        const aligned=local.align(camera,wall.site,motion)
        for(const row of [wall.site.lining,wall.site.blood]){
          const middle=row[Math.floor(row.length/2)]
          const p=motion.point(middle.clone().applyMatrix4(wall.site.world)).project(camera)
          const q=aligned.bend(middle.clone()).project(aligned.camera)
          const error=Math.hypot(ratio*(p.x-q.x),p.y-q.y)*600
          assert.ok(error<.25,network.body+' / '+effect+' / '+t+' / '+error+' px')
        }
      }
      if(!glucose){
        const final=visit(1).pose
        const next=renalVisit(base,side,{site:'ureter',from:'tubule',next:'bladder',
          phase:0,locked:false,effect},ratio,motion)!
        assert.ok(final.center.distanceTo(next.pose.center)<1e-9)
        assert.ok(Math.abs(final.span-next.pose.span)<1e-9)
      }
    }
  }
}

function carrierProjection(side:Renal['sides'][number],network:VascularModel){
  const local=localCamera(1e-6,true,.000064),atomic=localCamera(angstrom,true)
  const camera=new OrthographicCamera()
  const motion=respiratoryPose()
  const salt=contact(side.wall.ascending,'diuresis')
  const glucose=contact(side.wall.proximal,'glucose')
  for(const [effect,code,site,from,next] of [
    ['diuresis',undefined,'tubule','glomerulus','ureter'],
    ['glucose','8HEZ','tubule','kidney','binding'],
    ['distribution','7VSI','kidney','heart','binding'],
  ] as const){
    const binding=bindingSite(code)
    const apex=binding?glucose:salt
    const sideWall=binding?side.wall.proximal:side.wall.ascending
    for(const aspect of [.47,1.5])for(const breath of [-1,.26,1.14,3.65]){
      motion.update(network,breath)
      const base={center:motion.point(side.organ),span:.144,yaw:2.73,pitch:.08,shift:0}
      const shot=(phase:number,exit=false)=>renalVisit(base,side,{
        site:exit?'binding':site,from:exit?site:from,next:exit?'body':next,effect,phase,locked:false,
      },aspect,motion,binding)
      if(binding) {
        const end=shot(1)!,start=shot(0,true)!
        assert.equal(start.carrier?.weight,1)
        assert.ok(end.pose.center.distanceTo(start.pose.center)<1e-12)
        assert.ok(Math.abs(end.pose.span-start.pose.span)<1e-15)
        for(const key of ['yaw','pitch','roll'] as const)
          assert.ok(Math.abs((end.pose[key]??0)-(start.pose[key]??0))<1e-9)
      }
      const fixed=renalVisit(base,side,{site:binding?'binding':'carrier',from,phase:.5,next:undefined,locked:true,effect},aspect,motion,binding)!
      assert.equal(fixed.carrier?.weight,1)
      assert.equal(fixed.carrier.focus,1)
      assert.equal(fixed.carrier.binding,binding)
      for(const exit of binding?[true,false]:[false]){
        let visible=0
        for(let step=60;step>=0;step--){
          const sample=shot(step/60,exit)
          if(!sample?.carrier?.weight)continue
          const {pose,carrier,wall}=sample
          visible++
          assert.equal(wall?.site,sideWall)
          assert.equal(wall.weight,1)
          assert.ok(pose.span>0&&Number.isFinite(pose.span))
          const center=new Vector3().setFromMatrixPosition(carrier.world).applyMatrix4(wall.site.local)
          assert.ok(center.distanceTo(apex.center)<1e-5)
          frameCamera(camera,pose,aspect,4)
          const cell=local.align(camera,wall.site,motion)
          const molecule=atomic.align(camera,carrier,motion)
          const world=carrier.marker.clone().applyMatrix4(carrier.world)
          const p=motion.point(world).project(camera)
          const position=world.clone().applyMatrix4(wall.site.local)
          const actual=[position.clone().project(cell.camera),cell.bend(position).project(cell.camera),
            carrier.marker.clone().project(molecule.camera),molecule.bend(carrier.marker.clone()).project(molecule.camera)]
          for(const q of actual){
            const error=Math.hypot(aspect*(p.x-q.x),p.y-q.y)*600
            assert.ok(error<.25,network.body+' / '+effect+' / '+step+' / '+error+' px')
          }
        }
        assert.ok(visible>=5)
      }
    }
  }
}

function separation(s:Renal['sides'][number]){
  const branch=(kind:'inlet'|'outlet'|'tubule')=>{
    const mesh=new Mesh(conduit(s,kind),new MeshBasicMaterial())
    const data=meshData(mesh.geometry)
    const loops=rings(data)
    assert.equal(loops.length,2)
    const edge=s.openings[kind]
    const ids=loops.find(r=>r.length===edge.length)!
    assert.ok(ids)
    const displacement=mesh.geometry.attributes.radial
    for(const id of ids) {
      assert.equal(new Vector3().fromBufferAttribute(displacement,id).lengthSq(),0)
      const p=data.points[id].clone().applyMatrix4(s.local)
      assert.ok(edge.some(q=>q.distanceTo(p)<.019))
    }
    const faces=triangles(mesh,vertices(mesh))
    mesh.geometry.dispose()
    mesh.material.dispose()
    return faces
  }
  const lumen=branch('tubule')
  const returnWall=branch('outlet')
  const tube=surface(lumen),vein=surface(returnWall)
  assert.ok(!returnWall.some(tube.intersects),'Capillary enters the renal tubule')
  assert.ok(!returnWall.some(vein.intersects),'Fold in the renal return')
  assert.ok(!lumen.some(tube.intersects),'Fold in tubular wall')
  assert.ok(!branch('inlet').some(f=>tube.intersects(f)||vein.intersects(f)),'Afferent vessel crosses the tubule or return')
  const q=new Vector3(),n=new Vector3()
  for(const frame of Object.values(s.wall)){
    const anchor=frame.center
    const blood=frame.blood[24].clone().applyMatrix4(frame.world)
    assert.ok(Math.abs(blood.distanceTo(anchor)-35e-6)<1e-10)
    for(const p of frame.blood){
      const site=p.clone().applyMatrix4(frame.world)
      assert.ok(tube.nearest(site,q,n,.00002)>7.1e-6)
      assert.ok(vein.nearest(site,q,n,.00002)>4.8e-6)
    }
  }
}

function checkBed(s:Renal['sides'][number],kidney:Mesh,cortex:Mesh) {
  const tree=(mesh:Mesh)=>surface(triangles(mesh,vertices(mesh).map(p=>p.multiplyScalar(.001))))
  const v=new Vector3(),q=new Vector3(),normal=new Vector3()
  const outer=tree(kidney),tissue=tree(cortex)
  assert.ok(tissue.inside(s.tuft)&&tissue.nearest(s.tuft,q,normal)>.001)
  for(let i=0;i<=240;i++){
    const radius=s.bed.sample(i/240,v)
    assert.ok(outer.inside(v)&&outer.nearest(v,q,normal)>radius)
  }
  for(const curve of [s.inlet,s.outlet,s.tubule]){
    for(const p of curve.getSpacedPoints(240)){
      assert.ok(outer.inside(p)&&outer.nearest(p,q,normal)>.00003,'Renal branch left the kidney at '+p.toArray())
    }
  }
  const here=(p:Vector3)=>p.clone().applyMatrix4(s.local)
  assert.ok(here(s.inlet.getPointAt(1)).distanceTo(supplyTip)<1e-7)
  assert.ok(here(s.outlet.getPointAt(0)).distanceTo(returnTip)<1e-7)
  assert.ok(here(s.tubule.getPointAt(0)).distanceTo(proximal.getPointAt(1))<1e-7)
}

const load=(id:string)=>Uint8Array.from(gunzipSync(readFileSync('assets/'+id+'.bin.gz'))).buffer

test('the kidney volume keeps a central glomerular label and independent 3D intensity values',()=>{
  const buffer=load('kidney')
  const texture=volume(buffer)
  const {width,height,depth,data}=texture.image
  assert.deepEqual([width,height,depth],[160,160,160])
  assert.ok(data instanceof Uint8Array)
  const center=80+width*(80+height*80)
  assert.equal(data[2*center+1],255)
  const component=new Set([center]),centroid=new Vector3()
  const density=new Set()
  for(const i of component){
    const x=i%width,y=Math.floor(i/width)%height,z=Math.floor(i/(width*height))
    assert.ok(Math.max(Math.abs(x-80),Math.abs(y-80),Math.abs(z-80))<16)
    centroid.add(new Vector3(x,y,z))
    density.add(data[2*i])
    for(const d of [1,-1,width,-width,width*height,-width*height]){
      if(data[2*(i+d)+1])component.add(i+d)
    }
  }
  assert.equal(component.size,8976)
  assert.ok(centroid.multiplyScalar(1/component.size).distanceTo(new Vector3(79.5,79.5,79.5))<.64)
  assert.equal(density.size,16)
  texture.dispose()
  assert.throws(()=>volume(buffer.slice(0,-1)),/incomplete/i)
  new Uint8Array(buffer)[1024]=32
  assert.throws(()=>volume(buffer),/invalid/i)
})

function drainagePath(route:Renal['sides'][number]){
  const p=new Vector3(),q=new Vector3()
  for(const t of [papillaryExit,pelvicExit]){
    const a=collect(route,t-1e-9,p)
    const b=collect(route,t+1e-9,q)
    assert.notEqual(a.region,b.region)
    assert.ok(p.distanceTo(q)<1e-8)
  }
  function frame(time:number) {
    const rows:number[][]=[]
    const stages=new Set()
    urinaryMarkers(route,p,time,.47,(stage,i,d,w)=>{
      assert.ok(i===rows.length&&d>0&&w>=0&&w<=1)
      assert.ok(p.length()>0)
      stages.add(stage)
      rows.push([...p.toArray(),d,w])
    })
    assert.equal(rows.length,116)
    assert.equal(stages.size,3)
    return rows
  }
  const original=frame(.231)
  assert.notDeepEqual(frame(.5),original)
  assert.deepEqual(frame(.231),original)
}

for(const sex of ['female','male']){
  test(sex+' collecting systems join the registered beds and bladder at both resolutions',async()=>{
    for(const resolution of ['anatomy','overview']){
      const id=resolution+'-'+sex,body=await prepare(load(id),id)
      const r=await decodeRenal(load('renal-'+sex),body.parts,body.vessels!)
      assert.equal(r.map.size,sex==='female'?86:77)
      assert.equal(r.map.has('fundus_of_urinary_bladder_lining'),sex==='female')
      const material=new MeshBasicMaterial({side:DoubleSide})
      const walls=Array.from(r.map).filter(([n])=>n.startsWith('fundus_of_urinary_bladder'))
        .map(([,mesh])=>new Mesh(mesh.geometry,material))
      const ray=new Raycaster()
      let hits=0
      for(let i=0;i<155;i++){
        const d=new Vector3().setFromSphericalCoords(1,Math.acos(2*scatter(i*3)-1),Math.PI*2*scatter(i*3+1))
        ray.set(r.reservoir,d)
        const hit=ray.intersectObjects(walls,false)[0]
        if(hit)assert.ok(d.multiplyScalar(.81*hit.distance*Math.cbrt(scatter(i*3+2))).distanceTo(r.fluid[hits++])<1e-10)
      }
      assert.equal(r.fluid.length,hits)
      assert.equal(hits,sex==='female'?155:153)
      material.dispose()
      for(const s of r.sides){
        drainagePath(s)
        assert.ok(s.inlet.getPoint(0).distanceTo(s.pole)<1e-7)
        assert.ok(s.outlet.getPoint(1).distanceTo(s.venous)<1e-7)
        assert.ok(s.tuft.distanceTo(s.tubule.getPoint(0))<.0004)
        assert.ok(s.tubule.getPoint(1).distanceTo(s.pelvis.getPoint(0))<1e-7)
        assert.ok(s.pelvis.getPoint(1).distanceTo(s.canal.getPoint(0))<1e-7)
        assert.ok(s.course.at(-1)!.distanceTo(s.opening)<.0002)
        checkBed(s,body.parts.get('kidney_'+s.side)!,r.map.get('outer_cortex_of_kidney_'+s.code)!)
        renalProjection(s,body.vessels!)
        renalSample(body,r,s)
        wallProjection(s,body.vessels!)
        carrierProjection(s,body.vessels!)
        if(resolution==='anatomy')separation(s)
        if(resolution==='anatomy')await checkLinks(s)
        assert.ok(body.bounds.get('bladder')!.containsPoint(s.canal.getPoint(1)))
        const pelvis=r.map.get('renal_pelvis_'+s.code)!
        const gap=new Box3().setFromObject(pelvis).distanceToPoint(s.canal.getPoint(0))
        assert.ok(gap<.00055)
        const inlet=rim(pelvis,s.course[0].clone().multiplyScalar(1000))
        const outlet=rim(r.map.get('ureteral_orifice_'+s.code)!,s.opening.clone().multiplyScalar(1000))
        const part=body.parts.get('ureter_'+s.side)!
        const points=vertices(part),faces=triangles(part,points)
        const tube=surface(faces)
        assert.equal(faces.some(t=>tube.intersects(t)),false)
        for(const p of [...inlet.ring,...outlet.ring])assert.ok(points.some(v=>v.distanceTo(p)<.002),id+' '+s.side+' rim')
        const line=s.canal.curves[0]
        const q=new Vector3(),normal=new Vector3()
        for(const [j,p] of line.getSpacedPoints(520).entries()){
          p.multiplyScalar(1000)
          assert.ok(tube.nearest(p,q,normal,1)>.34)
          if(j>=6 && j<=514)assert.ok(tube.inside(p),id+' '+s.side+' '+j)
        }
        const v=new Vector3()
        for(let i=0;i<2;i++){
          const port=i?s.connected.drain:s.connected.supply
          assert.equal(s.connected.unit.joins[i?'outlet':'inlet'].edge.length,10)
          assert.equal(Math.floor(s.bed.stationAt(port.t)),Math.floor(s.bed.stationAt([.26,.72][i])))
          s.bed.sample(port.t,v)
          assert.ok(v.distanceTo(i?s.venous:s.pole)<1e-7)
        }
      }
      r.dispose()
      body.dispose()
    }
  })
}

test('drainage remains in transit through a void and stops when filtration is disabled',()=>{
  const config=input(),flow=oral(config)
  for(const t of [1,10,180,359.99,360,361,480]){
    const b=flow.at(t)
    const {renal}=flow.field(t)
    const delta=(x:number,y:number)=>assert.ok(Math.abs(x-y)<1e-10)
    delta(renal[0].tubule.parent+renal[1].tubule.parent,b.tubules)
    delta(renal[0].pelvis.product+renal[1].pelvis.product,b.pelvisProduct)
    delta(renal[0].ureter.parent+renal[1].ureter.parent,b.ureterParent)
    assert.ok(b.pelvisParent>0 && b.ureterParent>0)
  }
  const stopped=oral({...config,solute:{...config.solute,filtrationMlMin:0}})
  const b=stopped.at(480)
  assert.ok(b.kidneys>0 && b.converted>0)
  assert.equal(b.filtered+b.returned+b.tubules+b.bladder+b.outside,0)
  for(const side of stopped.field(480).renal)
    for(const pair of [side.tubule,side.pelvis,side.ureter]) assert.equal(amount(pair,11,220).weight,0)
})

test('the glomerular reference has distinct arterioles, surface exchange sites and fifteen podocytes',async()=>{
  const g=await glomerulus(load('glomerulus'))
  try {
    assert.equal(g.podocytes,15)
    assert.ok(g.sites.length>=180 && g.sites.every(p=>p.length()>15 && p.length()<28))
    assert.equal(g.vessels.length,2)
    assert.equal(g.vessels.filter(v=>v.incoming).length,1)
    for(const {course} of g.vessels) {
      assert.ok(course.opening>200)
      assert.ok(course.lumen.getPoints(140).every(p=>p.toArray().every(Number.isFinite)))
    }
    const start=renalWindow({view:'liver',progress:1,inspecting:false})
    assert.deepEqual(start,renalWindow({view:'end',progress:0,inspecting:false}))
    assert.equal(start?.weight,1)
  } finally {g.dispose()}
})

test('the continuous capsule and tubule surround the filtrate and clear both arterioles',async()=>{
  const g=await glomerulus(load('glomerulus'))
  try {
    const {wall,branches,fitted}=g.layer
    const {stride,rings,divisions,join,geometry}=fitted
    const vertexCount=geometry.attributes.position.count
    assert.equal(vertexCount,2*rings*divisions)
    const faces=(m:Mesh)=>triangles(m,vertices(m).map(v=>v.divideScalar(1000)))
    const shell=faces(wall)
    const skin=surface(shell)
    const edges=new Set<number>()
    const index=geometry.index!.array
    for(let i=0;i<index.length;i+=3)for(let j=0;j<3;j++){
      const a=index[i+j],b=index[i+(j+1)%3]
      const id=a*vertexCount+b
      assert.ok(!edges.has(id))
      edges.add(id)
    }
    let unpaired=0
    for(const id of edges){
      const a=Math.floor(id/vertexCount),b=id%vertexCount
      if(edges.has(b*vertexCount+a))continue
      assert.ok(a%stride>=stride-divisions&&b%stride>=stride-divisions)
      assert.equal(Math.floor(a/stride),Math.floor(b/stride))
      unpaired++
    }
    assert.equal(unpaired,2*divisions)
    for(const base of [0,stride])for(let i=0;i<divisions;i++){
      const at=base+join*divisions+i
      for(const step of [-divisions,divisions])assert.ok(edges.has(at*vertexCount+at+step))
    }
    assert.ok(shell.every(face=>face.getArea()>1e-7&&!skin.intersects(face)))
    for(const m of [...g.cells,...g.vessels.map(v=>v.mesh),branches]){
      assert.ok(faces(m).every(face=>!skin.intersects(face)))
    }
    const {openings,filtration}=g.model
    const p=new Vector3(),q=new Vector3(),n=new Vector3()
    for(let i=0;i<openings.length;i++){
      for(let j=0;j<=60;j++){
        filtration(i,.18+.302*j/60,p)
        assert.ok(skin.nearest(p,q,n,.25)>.24)
      }
    }
    for(let j=0;j<301;j++){
      filtration(0,.475+.525*j/300,p)
      assert.ok(skin.nearest(p,q,n,3.51)>3.46)
    }
  } finally {g.dispose()}
})

test('blood follows the fitted lumen from the afferent vessel to the peritubular return',async()=>{
  const {GLTFLoader}=await import('three/examples/jsm/loaders/GLTFLoader.js')
  const {at,field}=await import('../../scripts/renal/field.ts')
  const g=await glomerulus(load('glomerulus'))
  const {scene}=await new GLTFLoader().parseAsync(load('glomerulus'),'')
  try{
    const bed=(scene.getObjectByName('capillaries') as Mesh).geometry
    const d=field(bed.scale(1000,1000,1000))
    const {loops,returns,paths,openings,drain,exchanges}=g.model
    assert.equal(loops.length,14)
    assert.equal(returns.length,2)
    assert.equal(openings.length,182)
    for(const branch of [loops,returns,paths]){
      assert.ok(branch.every(row=>row.share>0))
      assert.ok(Math.abs(branch.reduce((s,a)=>s+a.share,0)-1)<1e-12)
    }
    const p=new Vector3(),q=new Vector3()
    for(const path of paths) {
      const {blood,start,endLoop,endEff,endStem,reunion,length}=path
      for(const edge of [start,endLoop,endEff,endStem,reunion]){
        assert.ok(blood(edge-1e-8,p).distanceTo(blood(edge+1e-8,q))<1e-5)
      }
      for(let j=0;j<=800;j++){
        blood(start+(endLoop-start)*j/800,p)
        assert.ok(d[at(p)]>1.5)
      }
      assert.ok(blood(0,p).distanceTo(g.model.aff.getPointAt(1))<1e-8)
      assert.ok(blood(length,p).distanceTo(g.model.vein.getPointAt(1))<1e-8)
    }
    for(const {inner,location} of openings)for(let i=0;i<=45;i++)
      assert.ok(d[at(p.lerpVectors(inner,location,i/50))]>0)
    for(const [i,row] of exchanges.entries()){
      const {start,sample}=row
      for(const t of [.102,.18,.223,.407,.475,start,start+.106,start+.106+(1-start-.106)*.69]){
        sample(i,t-1e-9,p)
        sample(i,t+1e-9,q)
        assert.ok(p.distanceTo(q)<.00001)
      }
      sample(i,1,p)
      assert.ok(p.distanceTo(g.model.vein.getPointAt(1))<1e-8)
      sample(i,start,q)
      assert.ok(q.distanceTo(drain.getPointAt(row.t))<1e-7)
      assert.ok(row.a.distanceTo(row.b)>9.2)
    }
    const axis=drain.getSpacedPoints(430)
    for(const leg of returns)for(const r of leg.curve.getSpacedPoints(420)){
      for(const t of axis)assert.ok(r.distanceTo(t)>9.45)
    }
    for(let j=0;j<660;j++){
      const angle=drain.getTangentAt(j/660).angleTo(drain.getTangentAt((j+1)/660))
      assert.ok(drain.getLength()/660/angle>8.6)
    }
  }finally{
    scene.traverse(m=>{if(m instanceof Mesh){m.geometry.dispose();m.material.dispose()}})
    g.dispose()
  }
})

test('the return and drainage shares follow calculated parent outflow, including a stopped filter',async()=>{
  const {returnShare}=await import('../../src/viewer/renal/passage.ts')
  const config=input()
  for(const renalShare of [0,.015,.032])for(const filtrationMlMin of [0,80]){
    const run=oral({...config,solute:{...config.solute,renalShare,filtrationMlMin}})
    for(const t of [0,4,60,167.42,360.01,471]){
      const f=run.at(t)
      const processed=run.field(t).renal.reduce((total,r)=>total+2*r.tubule.parent,0)
      const k=returnShare(f)
      assert.ok(k>=0&&k<=1)
      assert.ok(Math.abs(processed*k-f.returned)<1e-9)
      assert.ok(Math.abs(processed*(1-k)-f.drainage)<1e-9)
      if(!filtrationMlMin||!processed)assert.equal(k,0)
    }
  }
})

test('inspection, replay and return preserve a renal checkpoint',async()=>{
  const {session}=await import('#player')
  const {resolve}=await import('#events')
  const {planFor, execute}=await import('#assistant')
  for(const body of ['male','female'] as const){
    const p=session(resolve('coffee'),planFor({ event: 'coffee' }, body))
    p.seek(p.cut.seek(188))
    const mark=p.current()
    assert.match(execute(p, { op: 'inspect', target: 'tubule' }, 0),/returns to blood/)
    assert.equal(p.current().view,'tubule')
    assert.deepEqual(p.current().values,mark.values)
    p.restore()
    assert.match(execute(p, { op: 'replay', target: 'reabsorption', rate: .5 }, 0),/replay/i)
    assert.equal(p.current().clip?.chapter,'reabsorption')
    p.restore()
    assert.deepEqual(p.current(),mark)
  }
})
