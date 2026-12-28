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

function drainage(a:Anatomy){
  const {branches,arbor}=a.vessels!
  const {byId}=arbor!
  const veins=new Set<string>()
  for(const {record,link}of byId){
    const label=record.label?.toLowerCase()??''
    assert.notEqual(record.id,'FJ1858')
    const drain=label.match(/(left|middle|right) hepatic vein$/)?.[0]
    const supply=/segmental hepatic artery/.test(label)
    if(!drain&&!supply)continue
    const parents:string[]=[]
    let i=link.parent
    while(i>=0){
      assert.ok(parents.length<byId.length)
      parents.push(byId[i].record.label?.toLowerCase()??'')
      i=byId[i].link.parent
    }
    const route=branches[link.route]
    if(drain){
      veins.add(drain)
      assert.equal(route.from,'hepatic')
      assert.equal(route.to,'ivc')
      if(label!==drain)assert.ok(parents.includes(drain),label+' missed '+drain)
      if(drain==='right hepatic vein')assert.ok(parents.every(p=>p.endsWith(drain)))
      else assert.ok(!parents.some(p=>p.endsWith('right hepatic vein')))
    }else{
      assert.equal(route.to,'liver')
      const wrong=/^(anterior|posterior)/.test(label)?'left hepatic artery':'right hepatic artery'
      assert.ok(!parents.some(p=>p.includes(wrong)),label+' via '+wrong)
    }
  }
  assert.equal(veins.size,3)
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

function handoff(unit:Lobule,graft:Graft){
  const shell=[graft.surface,...graft.passages.map(b=>b.wall)]
  const lumen=surface(shell.flatMap(geometry=>triangles(new Mesh(geometry),meshData(geometry).points)))
  const p=new Vector3(),q=new Vector3(),n=new Vector3()
  for(let inlet=0;inlet<2;inlet++)for(let lane=0;lane<unit.rows.length;lane++){
    const {travel,offsetAt,lead,trail,duration,cycle}=crossing(unit,graft,inlet,lane)
    assert.ok(lead>0&&trail>0&&Math.abs(cycle-lead-trail-duration)<1e-9)
    for(const t of [0,duration]){
      for(const delta of [0,Math.PI*.5,Math.PI,Math.PI*1.5]){
        offsetAt(t-1e-8,p,delta,1,3.87)
        offsetAt(t+1e-8,q,delta,1,3.87)
        assert.ok(p.distanceTo(q)<.002,'The marker jumped at a liver branch')
      }
    }
    for(const exit of [false,true]){
      const path=graft.passages[exit?2:inlet]
      const span=exit?trail:lead
      const portal=exit?duration:0
      travel(exit?duration+trail:-lead,p)
      const node=new Vector3().fromArray(path.link.atPatch).multiplyScalar(.001).applyMatrix4(unit.local)
      assert.ok(p.distanceTo(node)<610,'The flow missed its parent junction')
      for(let j=0;j<=360;j++){
        const t=portal+(exit?1:-1)*span*(j/360)**1.3
        for(const size of [3.87,.91]){
          offsetAt(t,p,lane*2+j*.87,1,size)
          const gap=lumen.nearest(p,q,n,size+.2)
          assert.ok(gap>=size,path.record.id+' marker clearance '+gap+' µm at '+t)
        }
      }
    }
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
      drainage(a)
      registrations(a,lobule,graft)
      connections(a,lobule,graft)
      journeys(lobule,graft)
      handoff(lobule,graft)
      for(const branch of graft.passages)branch.wall.dispose()
      graft.surface.dispose()
    }finally{a.dispose()}
  })
}
