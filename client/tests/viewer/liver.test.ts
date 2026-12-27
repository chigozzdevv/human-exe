import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {Mesh,OrthographicCamera,Triangle,Vector3} from 'three'
import {surface,triangles,vertices} from '../../scripts/alignment/surface.ts'
import {prepare,type Anatomy} from '../../src/viewer/atlas/assets.ts'
import {frameCamera} from '../../src/viewer/atlas/journey.ts'
import {meshData,rings} from '../../src/viewer/flow/collar.ts'
import {respiratoryPose} from '../../src/viewer/heart/motion.ts'
import {liverUnit,micron,type Lobule} from '../../src/viewer/liver/lobule.ts'
import {crossing} from '../../src/viewer/liver/perfusion.ts'
import {conduit} from '../../src/viewer/liver/tributaries.ts'
import {localCamera} from '../../src/viewer/micro/registration.ts'

type Graft=ReturnType<typeof conduit>

function walls(a:Anatomy,unit:Lobule){
  const result=new Map<string,Triangle[]>()
  const point=unit.origin.clone().multiplyScalar(1000)
  for(const name of ['arteries_abdomen','veins_abdomen']){
    const mesh=a.parts.get(name)!
    const pts=vertices(mesh)
    const ix=mesh.geometry.index!.array
    let offset=0
    for(const part of mesh.geometry.userData.regions){
      for(let j=offset;j<offset+part.length;j+=3){
        const face=new Triangle(pts[ix[j]],pts[ix[j+1]],pts[ix[j+2]])
        if(face.closestPointToPoint(point,new Vector3()).distanceTo(point)>5)continue
        if(!result.has(part.id))result.set(part.id,[])
        result.get(part.id)!.push(face)
      }
      offset+=part.length
    }
  }
  return result
}

function registrations(a:Anatomy,unit:Lobule,graft:Graft){
  const pose=respiratoryPose()
  const device=localCamera(micron)
  const eye=new OrthographicCamera()
  const p=new Vector3()
  for(const breath of [0,.36,1]){
    pose.update(a.vessels,breath)
    for(const ratio of [.47,1.64]){
      for(const span of [7600,2400,60,.625]){
        const center=unit.origin.clone()
        frameCamera(eye,{center:pose.point(center),span:span*micron,yaw:unit.yaw,pitch:.11,shift:0},ratio,4)
        const local=device.align(eye,unit,pose)
        const points=graft.passages.flatMap(c=>[c.start,c.end])
        points.push(new Vector3(),new Vector3(span*.08,span*.13,span*.36))
        for(const target of points){
          const screen=pose.point(p.copy(target).applyMatrix4(unit.world)).project(eye)
          if(Math.max(Math.abs(screen.x),Math.abs(screen.y))>1)continue
          const site=local.bend(p.copy(target)).project(local.camera)
          const shift=600*Math.hypot((screen.x-site.x)*ratio,screen.y-site.y)
          assert.ok(shift<1,'The liver sample moved '+shift+' px during breathing')
        }
      }
    }
  }
}

function connections(a:Anatomy,unit:Lobule,graft:Graft){
  const nearby=walls(a,unit)
  const data=meshData(graft.surface)
  const holes=rings(data)
  const liver=surface(triangles(a.parts.get('liver')!))
  const p=new Vector3(),q=new Vector3(),n=new Vector3()
  const key=(p:Vector3)=>p.toArray().join(',')
  const within=(g:typeof data,ring:number[])=>ring.map(k=>key(g.points[k])).sort()
  assert.equal(holes.length,3)
  const samples=graft.passages.map(({wall,record,link,rim,entering,sample},i)=>{
    assert.equal(entering,i!==2)
    assert.equal(link.route,a.vessels!.arbor!.assigned.get(record)!.route)
    assert.equal(record.id,['FJ3126','FJ3091','FJ2415'][i])
    const ring=rim.map(key).sort().join()
    const source=meshData(wall)
    assert.ok(rings(source).some(h=>within(source,h).join()===ring))
    assert.ok(holes.some(h=>within(data,h).join()===ring))
    const owner=surface(nearby.get(record.id)!)
    const others=surface([...nearby.entries()].filter(([k])=>k!==record.id).flatMap(([,v])=>v))
    return Array.from({length:129},(_,j)=>{
      const radius=sample(j/128,p)
      const local=p.clone()
      p.applyMatrix4(unit.world).multiplyScalar(1000)
      if(j===(entering?0:128))assert.ok(owner.nearest(p,q,n)<.00001)
      assert.ok(liver.inside(p))
      assert.ok(liver.nearest(p,q,n)>radius*.001+.4)
      assert.ok(others.nearest(p,q,n)>radius*.001+.05)
      return {local,radius}
    })
  })
  for(const [i,row]of samples.entries())for(const other of samples.slice(i+1)){
    for(const a of row)for(const b of other)assert.ok(a.local.distanceTo(b.local)>a.radius+b.radius+25)
  }
}

function journeys(unit:Lobule,graft:Graft){
  const mesh=new Mesh(graft.surface)
  const faces=triangles(mesh,meshData(graft.surface).points)
  const lumen=surface(faces)
  const p=new Vector3(),q=new Vector3()
  for(let inlet=0;inlet<2;inlet++)for(let lane=0;lane<unit.rows.length;lane++){
    const {travel,offsetAt,first,entry,exit,last,duration}=crossing(unit,graft,inlet,lane)
    travel(0,p)
    travel(duration,q)
    assert.ok(p.distanceTo(graft.passages[inlet].end)<1e-7)
    assert.ok(q.distanceTo(graft.passages[2].end)<1e-7)
    for(const t of [first,entry,exit,last]){
      const r=travel(t-1e-7,p)
      const s=travel(t+1e-7,q)
      assert.ok(p.distanceTo(q)<.001)
      assert.ok(Math.min(r,s)>3.8)
      offsetAt(t-1e-7,p,.27,1,.91)
      offsetAt(t+1e-7,q,.27,1,.91)
      assert.ok(p.distanceTo(q)<.001,'A turn shifted a marker across the vessel')
    }
    for(let j=2;j<=198;j++){
      const r=travel(duration*j/200,p)
      assert.ok(lumen.nearest(p,q,new Vector3(),r)>.69*r)
      for(const radius of [3.87,.91]){
        offsetAt(duration*j/200,p,j*1.76+lane,1,radius)
        assert.ok(lumen.nearest(p,q,new Vector3(),radius+.1)>=radius)
      }
    }
  }
  for(const material of [mesh.material].flat())material.dispose()
}

for(const scale of ['overview','anatomy'])for(const body of ['female','male']){
  const id=scale+'-'+body
  test(id+' hepatic transfer and camera stay registered through all three vessel openings',async()=>{
    const file=Uint8Array.from(gunzipSync(readFileSync('assets/'+id+'.bin.gz'))).buffer
    const a=await prepare(file,id)
    try{
      const lobule=liverUnit(a.vessels!)
      const graft=conduit(lobule,a.vessels!)
      registrations(a,lobule,graft)
      connections(a,lobule,graft)
      journeys(lobule,graft)
      for(const branch of graft.passages)branch.wall.dispose()
      graft.surface.dispose()
    }finally{a.dispose()}
  })
}
