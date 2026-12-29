import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { Triangle,Vector3 } from 'three'
import { surface } from '../../scripts/alignment/surface.ts'
import { topology } from '../../scripts/walls/decimate.ts'
import { prepare } from '../../src/viewer/atlas/assets.ts'
import { alveolarDuct } from '../../src/viewer/chest/acini.ts'
import { airSites,suspendedDroplet } from '../../src/viewer/chest/aerosol.ts'
import { decodeChest } from '../../src/viewer/chest/fit.ts'
import { airPoint } from '../../src/viewer/chest/motion.ts'
import { redCells,microscopicWall } from '../../src/viewer/chest/passage.ts'
import { plexus } from '../../src/viewer/chest/plexus.ts'
import { meshData,rings,type Surface } from '../../src/viewer/flow/collar.ts'
import { cardiacOrigin } from '../../src/viewer/heart/motion.ts'

const bytes=(id:string)=>Uint8Array.from(gunzipSync(readFileSync('assets/'+id+'.bin.gz'))).buffer

function faces({points,index}:Surface){
  const list:Triangle[]=[]
  for(let i=0;i<index.length;i+=3)list.push(new Triangle(points[index[i]],points[index[i+1]],points[index[i+2]]))
  return list
}

function manifold(input:Surface,chi:number,boundary:number) {
  const result=topology({points:input.points,faces:input.index})
  assert.equal(result.chi,chi)
  assert.equal(result.boundary,boundary)
  assert.equal(result.pinch+result.reverse,0)
  const tris=faces(input),tree=surface(tris.slice())
  assert.equal(tris.findIndex(tree.intersects),-1)
  return tree
}

test('suspended droplets stay in the airspace and weaken as the local concentration falls',()=>{
  const lining=surface(faces(alveolarDuct()))
  const p=new Vector3(),q=new Vector3(),v=new Vector3()
  let visible=0
  for(const [i,site] of airSites.entries()){
    for(const volume of [0,176,500,1294]){
      const drop=suspendedDroplet(site,i,volume,1,p)
      assert.ok(lining.inside(p))
      assert.ok(lining.nearest(p,q,v)>drop.diameter*.5)
      assert.ok(drop.opacity>=0&&drop.opacity<=1)
      if(drop.opacity>0)visible++
      assert.ok(suspendedDroplet(site,i,volume,.05,p).opacity<=drop.opacity)
      assert.equal(suspendedDroplet(site,i,volume,0,p).opacity,0)
    }
  }
  assert.ok(visible>airSites.length)
})

test('the open acinar duct has one rim and its lining clears the perfused capillary sleeve',()=>{
  const air=alveolarDuct()
  const bed=plexus()
  assert.deepEqual(rings(air).map(r=>r.length),[air.inlet.length])
  manifold(air,1,air.inlet.length)
  const {joints,edges}=bed.bed
  const tree=manifold(bed,2*(joints.length-edges.length)-2,bed.cuffs[0].length*2)
  assert.equal(faces(air).findIndex(tree.intersects),-1)
  const p=new Vector3(),q=new Vector3(),v=new Vector3()
  for(const {a,b}of edges){
    p.lerpVectors(joints[a],joints[b],.5)
    assert.ok(tree.inside(p))
    assert.ok(tree.nearest(p,q,v)>2.5)
  }
  for(let k=0;k<24;k++){
    const path=bed.bed.route(k)
    for(let j=0;j<=20;j++){
      const progress=path.advect(j/20,p,q)
      assert.ok(progress>=0&&progress<=1)
      assert.ok(Math.abs(q.length()-1)<1e-7)
      assert.ok(tree.inside(p))
    }
  }
})

for(const body of ['female','male'])test(body+' shares airway rims, blood channels and tissue positions across magnification',async()=>{
  const p=new Vector3(),q=new Vector3(),v=new Vector3()
  const overview=new Map<string,ReturnType<typeof microscopicWall>>()
  for(const level of ['overview','anatomy']){
    const id=level+'-'+body
    const a=await prepare(bytes(id),id)
    const chest=await decodeChest(bytes('chest-'+body),a)
    try{
      const wall=meshData(chest.surfaces.find(s=>s.key==='bronchi')!.geometry)
      const ports=rings(wall).map(row=>new Set(row.map(i=>wall.points[i].toArray().join('/'))))
      const net=a.vessels!,origin=cardiacOrigin(net)
      for(const unit of chest.sides){
        const {region,duct,frame,site}=unit
        const input=meshData(duct.physical),open=rings(input)
        assert.equal(open.length,1)
        const cut=open[0].map(i=>input.points[i].toArray().join('/'))
        assert.equal(ports.filter(row=>row.size===cut.length&&cut.every(k=>row.has(k))).length,1)
        const local=microscopicWall(unit)
        const count=local.attributes.position.count
        assert.equal(unit.bloodWall,net.fluid.geometry)
        assert.ok(local.index!.array.every(i=>i<count))
        for(const attr of Object.values(local.attributes))assert.equal(attr.count,count)
        if(level==='overview')overview.set(unit.side,local)
        else{
          const coarse=overview.get(unit.side)!
          assert.deepEqual(local.index!.array,coarse.index!.array)
          for(const key of ['position','normal','station'])
            assert.deepEqual(local.attributes[key].array,coarse.attributes[key].array)
        }
        const blood=meshData(local)
        local.dispose()
        assert.deepEqual(rings(blood).map(r=>r.length),[4,4])
        const capillary=surface(faces(blood))
        assert.equal(faces(meshData(duct.local)).findIndex(capillary.intersects),-1)
        for(const i of [region.capillaries,region.initial-1,region.last-1]){
          const positions=net.fluid.geometry.attributes
          assert.ok(net.airSites[positions.respiratory.getX(i)-1].equals(site))
          for(const [breath,scale]of [[-.9,.89],[0,1],[1,1.057],[2.85,1.33]]){
            airPoint(p.fromBufferAttribute(positions.position,i),site,origin,breath,scale,q)
            const ref=v.copy(blood.points[i-region.capillaries]).applyMatrix4(frame)
            airPoint(ref,site,origin,breath,scale,ref)
            assert.ok(ref.distanceTo(q)<1.2e-7)
          }
        }
        for(const {time}of region.tap.ports){
          unit.bed.sample(time,p)
          assert.ok(region.transit(time,2,q)!>0)
          assert.ok(p.distanceTo(q)<1e-10)
        }
        const inverse=frame.clone().invert()
        for(let i=0;i<128;i++){
          const t=.417+.166*i/127
          assert.ok(region.transit(t,31,p)!>0)
          const point=p.clone().applyMatrix4(inverse)
          assert.ok(capillary.inside(point))
        }
        assert.equal(region.transit(.27,12,q),undefined)
        assert.equal(region.transit(.74,12,q),undefined)
        const traffic=redCells(unit)
        const first=traffic.track(0)
        for(let i=0;i<=32;i++){
          const cell=traffic.track(i/32)
          assert.equal(cell.index,first.index,id)
          assert.equal(traffic.advance(cell.index,cell.clock,p,q),cell.saturation)
          assert.ok(cell.position.distanceTo(p)<1e-7&&cell.axis.distanceTo(q)<1e-7,id)
          assert.ok(capillary.nearest(p,q,v)>=3.8*cell.width,id)
          assert.ok(cell.saturation>=first.saturation,id)
          for(let j=0;j<traffic.count;j++){
            if(j===cell.index)continue
            traffic.advance(j,cell.clock,p,q)
            assert.ok(p.distanceTo(cell.position)>3.8*(traffic.width(p)+cell.width),id+' cell overlap')
          }
          for(const other of traffic.neighbors(cell.clock,cell.position,8)){
            assert.equal(traffic.advance(other.i,cell.clock,p,q),other.saturation)
            assert.ok(p.equals(other.position)&&q.equals(other.axis))
          }
        }
        assert.ok(traffic.track(1).position.distanceTo(first.position)>1,id)
        assert.deepEqual(traffic.track(0),first)
        const sample=(time:number)=>{
          let sum=0
          for(let j=0;j<traffic.count;j+=13){
            const saturation=traffic.advance(j,time,p,q)
            assert.ok(Number.isFinite(saturation)&&saturation>=0&&saturation<=1)
            assert.ok(Math.abs(q.length()-1)<1e-6)
            const clearance=capillary.nearest(p,q,v)
            assert.ok(clearance>=3.8*traffic.width(p),id+' '+unit.side+' '+p.toArray()+' gap '+clearance)
            sum+=p.x+p.y-p.z
          }
          return sum
        }
        const baseline=sample(.46)
        assert.notEqual(sample(1.71),baseline)
        assert.equal(sample(.46),baseline)
      }
    }finally{chest.dispose();a.dispose()}
  }
})
