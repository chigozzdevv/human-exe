import assert from 'node:assert/strict'
import test from 'node:test'
import { Vector3,Mesh } from 'three'
import { bedWall,channelWall } from '../../src/viewer/muscle/lumen.ts'
import { circulation } from '../../src/viewer/muscle/bed.ts'
import { profile } from '../../src/viewer/flow/cells.ts'
import { rings } from '../../src/viewer/flow/collar.ts'
import { surface,triangles } from '../../scripts/alignment/surface.ts'

const nearly=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-8,a+' differs from '+b)

test('each muscle capillary connects both headers with balanced flow and no blind branches',()=>{
  const {links,nodes,pressure,routes,dwell}=circulation()
  assert.equal(routes.length,39)
  const balance=new Float64Array(nodes.length)
  for(const link of links) {
    const {a,b,flow}=link
    assert.ok(pressure[a]>pressure[b]&&flow>0)
    const total=routes.reduce((s,r)=>s+(r.branches.includes(link)?r.fraction:0),0)
    nearly(total,flow)
    balance[a]+=flow
    balance[b]-=flow
  }
  for(let i=0;i<balance.length;i++)nearly(balance[i],i<2?1-2*i:0)
  nearly(dwell,links.reduce((s,l)=>s+l.length*l.radius**2,0))
  for(const route of routes){
    const p=new Vector3(),tangent=new Vector3()
    let elapsed=0
    for(const section of route.branches){
      route.sample(elapsed/route.duration,p,tangent)
      nearly(p.distanceTo(nodes[section.a]),0)
      elapsed+=section.length*section.radius**2/section.flow
    }
    route.sample(1,p,tangent)
    nearly(p.distanceTo(nodes[1]),0)
  }
})

test('the detailed capillary wall and its low resolution copy share both openings and all loops',()=>{
  const high=bedWall(),low=bedWall(true)
  const locations=(s:typeof high)=>s.rims.map(r=>r.map(i=>s.points[i]))
  assert.deepEqual(locations(low),locations(high))
  for(const s of [low,high]){
    assert.deepEqual(rings(s).map(l=>l.length),[12,12])
    const edges=(s.index.length+24)/2
    assert.equal(s.points.length-edges+s.index.length/3,-76)
    const mesh=new Mesh(channelWall(s===low))
    const faces=triangles(mesh,s.points)
    const boundary=surface(faces.slice())
    assert.ok(faces.every(t=>t.getArea()>0&&!boundary.intersects(t)))
    const p=new Vector3(),q=new Vector3(),normal=new Vector3()
    for(const line of circulation().links){
      const {path,length,radius}=line
      const r=(s===high?.89:.56)*radius
      const check=(a:number,b:number):void=>{
        const mid=(a+b)*.5
        path.getPointAt(mid,p)
        const d=boundary.nearest(p,q,normal)
        assert.ok(d>r,'Cell crossing muscle wall at '+p.toArray().join(','))
        if(d-r>.56*(b-a)*length)return
        check(a,mid)
        check(mid,b)
      }
      check(0,1)
    }
    mesh.geometry.dispose()
    for(const material of [mesh.material].flat())material.dispose()
  }
})

test('the deforming red cell keeps its volume and stays within the measured lumen margin',()=>{
  for(let i=0;i<=200;i++){
    const radius=3.32+i*.006
    const {x:w,y:growth,z:bend}=profile(radius)
    nearly(w*w*(.46+growth/5),3.8**2*.46)
    for(let k=0;k<=100;k++){
      const angle=k*Math.PI/100,s=Math.sin(angle),c=Math.cos(angle)
      const y=-c*(.46+2.3*s*s+growth*c*c)+bend*c*c
      assert.ok(Math.hypot(s*w,y)+Math.max(0,.88*radius-3.8)<=.89*radius+1e-10)
    }
  }
})
