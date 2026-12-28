import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { Box3,Ray,Triangle,Vector3 } from 'three'
import { surface,triangles,vertices } from '../../scripts/alignment/surface.ts'
import { topology } from '../../scripts/walls/decimate.ts'
import { vitals } from '../../src/simulation/vitals.ts'
import { bedPackets,type Bed } from '../../src/viewer/arbor/bed.ts'
import { prepare,type Anatomy } from '../../src/viewer/atlas/assets.ts'
import { meshData,rings } from '../../src/viewer/flow/collar.ts'
import { perfusedBeds } from '../../src/viewer/flow/markers.ts'
import { probe } from '../../src/viewer/flow/pick.ts'
import { unpack } from '../../src/viewer/gut/format.ts'

const bytes=(id:string)=>Uint8Array.from(gunzipSync(readFileSync('assets/'+id+'.bin.gz'))).buffer
const tract=unpack(bytes('tract'))

function continuity(b:Bed){
  const {points,index}=meshData(b.mesh.geometry)
  const {chi,pinch,reverse,boundary}=topology({points,faces:index})
  assert.equal(pinch+reverse,0)
  assert.equal(chi,2*(b.nodes.length-b.edges.length)-1-b.returns.length)
  assert.equal(boundary,10*(1+b.returns.length))
  const balance=new Float64Array(b.nodes.length)
  for(const {a,b:end,flow} of b.edges){
    assert.ok(flow>0&&b.pressure[a]>b.pressure[end])
    balance[a]+=flow
    balance[end]-=flow
  }
  const drains=b.returns.map(r=>r.node)
  for(const [i,flux]of balance.entries()){
    if(drains.includes(i))assert.ok(flux<0)
    else assert.ok(Math.abs(flux-Number(i===b.inlet))<1e-8)
  }
  assert.ok(Math.abs(1+drains.reduce((sum,i)=>sum+balance[i],0))<1e-8)
  const covered=new Set<number>()
  for(const {path}of b.paths){
    let node=b.inlet
    for(const i of path){
      assert.equal(node,b.edges[i].a)
      covered.add(i)
      node=b.edges[i].b
    }
    assert.ok(drains.includes(node))
  }
  assert.equal(covered.size,b.edges.length)
  const rims=rings({points,index})
  assert.equal(rims.length,1+b.returns.length)
  return rims
}

function collision(a:Anatomy,b:Bed){
  const net=a.vessels!
  const area=new Box3().setFromPoints(b.current).expandByScalar(82)
  const local=(t:Triangle)=>area.intersectsTriangle(t)
  const keys=['skin','abdominal_muscles','ribs_l','ribs_r','diaphragm','liver','gallbladder','spleen','pancreas','esophagus','colon','small_intestine']
  const tissues=keys.flatMap(key=>triangles(a.parts.get(key)!).filter(local))
  const rest=surface([...tissues,...triangles(net.fluid).filter(local),...net.arbor!.grafts.flatMap(g=>triangles(g).filter(local))])
  const input=surface(triangles(a.parts.get('arteries_abdomen')!))
  const output=surface(triangles(a.parts.get('veins_abdomen')!))
  const storage=a.digestive!.storage
  return (faces:Triangle[],label:string)=>{
    assert.ok(!faces.some(rest.intersects),label+' meets another structure')
    assert.ok(!faces.some(surface(faces).intersects),label+' folds over itself')
    for(const [wall,sites] of [[input,[b.supply]],[output,b.returns.map(r=>r.site)]] as const){
      const through=faces.filter(wall.intersects)
      for(const site of sites){
        assert.ok(wall.inside(site.center),label+' misplaced end')
        assert.ok(through.some(t=>t.a.distanceTo(site.center)<4),label+' disconnected end')
      }
      assert.ok(through.every(t=>sites.some(s=>t.a.distanceTo(s.center)<5.5)),label+' extra junction')
    }
    const line=storage.moved.map(p=>p.clone().multiplyScalar(1000))
    const hull:Triangle[]=[]
    for(let i=0;i<storage.index.length;i+=3){
      const [x,y,z]=storage.index.slice(i,i+3)
      hull.push(new Triangle(line[x],line[y],line[z]))
    }
    const lumen=surface(hull)
    assert.ok(!faces.some(lumen.intersects)&&!lumen.inside(b.supply.center),label+' enters stomach lumen')
  }
}

function signals(a:Anatomy,b:Bed){
  const net=a.vessels!,levels=new Float32Array(net.branches.length)
  for(const {site}of b.returns){
    levels[site.route]=1
    const tree=net.arbor!
    const {record}=tree.byId[site.patch]
    const inlet=tree.surfaces.get(record)!.attributes.tracerInlet
    assert.equal(inlet.getX(record.first),b.supply.address)
    assert.equal(inlet.getY(record.first),-1)
  }
  perfusedBeds(net,{levels},vitals(1),1,()=>assert.fail('Unexpected retrograde delivery'))
  levels[b.supply.route]=10
  function run(t:number,product:boolean){
    const source=product?{levels:new Float32Array(levels.length),products:levels}:{levels}
    const samples:number[][]=[]
    perfusedBeds(net,source,vitals(t),1,(p,r,w,f,index,_t,_id,channel)=>{
      assert.equal(f,Number(product))
      assert.equal(channel,b.mesh.geometry.attributes.tracerInlet.getY(0))
      assert.ok(channel!>=net.branches.length)
      assert.ok(r>0&&w>0&&(index===b.supply.route||b.returns.some(r=>r.site.route===index)))
      samples.push(p.toArray())
    })
    assert.equal(samples.length,bedPackets)
    return samples
  }
  const initial=run(3,false)
  assert.notDeepEqual(run(3.1,false),initial)
  assert.deepEqual(run(3,true),initial)
}

for(const body of ['female','male'])for(const tier of ['overview','anatomy']){
  const id=tier+'-'+body
  test(id+' perfuses the moving gastric wall from the registered artery to both draining veins',async()=>{
    const a=await prepare(bytes(id),id,tract)
    try{
      const net=a.vessels!,pool=a.digestive!.storage
      const [b]=net.arbor!.beds
      assert.equal(b.mesh.parent,net.fluid)
      assert.equal(b.lining.geometry,b.mesh.geometry)
      assert.equal(b.lining.parent,a.parts.get('arteries_abdomen'))
      const rims=continuity(b)
      const check=collision(a,b)
      signals(a,b)
      const initial=b.mesh.geometry.attributes.position.array.slice()
      const p=new Vector3()
      for(let i=0;i<=32;i++){
        const {distention}=pool.fill(i*1050/32,i*37,i%3*.5)
        b.update(distention,pool.offset.version)
        const label=id+' fill '+i+'/32'
        const points=vertices(b.mesh)
        const faces=triangles(b.mesh,points)
        check(faces,label)
        for(const rim of rims)for(let j=1;j<rim.length-1;j++)
          faces.push(new Triangle(points[rim[0]],points[rim[j]],points[rim[j+1]]))
        const hull=surface(faces)
        for(let k=0;k<8;k++)for(let j=0;j<bedPackets;j++){
          b.sample(j,k*.99147+i*.074,p)
          assert.ok(hull.inside(p.multiplyScalar(1000)),label+' lost parcel '+j+' at '+k)
        }
        if(i%16===0){
          const ray=new Ray(b.current[5].clone().multiplyScalar(.001),new Vector3(0,0,1))
          assert.equal(probe(ray,net,a.parts,0,undefined,0)?.route,b.supply.route)
        }
      }
      b.update(0,pool.offset.version)
      assert.deepEqual(b.mesh.geometry.attributes.position.array,initial)
    }finally{a.dispose()}
  })
}
