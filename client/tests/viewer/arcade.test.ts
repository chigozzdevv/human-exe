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
import { perfuse } from '../../src/viewer/flow/streams.ts'
import { attenuation } from '../../src/viewer/flow/particles.ts'
import { unpack } from '../../src/viewer/gut/format.ts'

const bytes=(id:string)=>Uint8Array.from(gunzipSync(readFileSync('assets/'+id+'.bin.gz'))).buffer
const tract=unpack(bytes('tract'))

function continuity(b:Bed){
  const {points,index}=meshData(b.mesh.geometry)
  const {chi,pinch,reverse,boundary}=topology({points,faces:index})
  assert.equal(pinch+reverse,0)
  const ports=b.feeds.length+b.returns.length
  assert.equal(chi,2*(b.nodes.length-b.edges.length)-ports)
  assert.equal(boundary,10*ports)
  const balance=new Float64Array(b.nodes.length)
  for(const {a,b:end,flow} of b.edges){
    assert.ok(flow>0&&b.pressure[a]>b.pressure[end])
    balance[a]+=flow
    balance[end]-=flow
  }
  const drains=b.returns.map(r=>r.node)
  const inlets=b.feeds.map(f=>f.node)
  for(const [i,flux]of balance.entries()){
    if(drains.includes(i))assert.ok(flux<0)
    else if(inlets.includes(i))assert.ok(flux>0)
    else assert.ok(Math.abs(flux)<1e-8)
  }
  assert.ok(Math.abs(1-inlets.reduce((sum,i)=>sum+balance[i],0))<1e-8)
  assert.ok(Math.abs(1+drains.reduce((sum,i)=>sum+balance[i],0))<1e-8)
  const covered=new Float64Array(b.edges.length)
  for(const {path,entry,total,weight}of b.paths){
    let node=inlets[entry]
    for(const i of path){
      assert.equal(node,b.edges[i].a)
      covered[i]+=weight/(bedPackets*total)
      node=b.edges[i].b
    }
    assert.ok(drains.includes(node))
  }
  for(const [i,flow]of covered.entries())assert.ok(flow>0&&Math.abs(flow-b.edges[i].flow)<1e-8)
  const rims=rings({points,index})
  assert.equal(rims.length,ports)
  for(const {site}of [...b.feeds,...b.returns]){
    assert.ok(rims.some(rim=>rim.every(i=>points[i].clone().multiplyScalar(1000).distanceTo(site.center)<site.radius+.0002)))
  }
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

function collateral(a:Anatomy,b:Bed,side:string){
  const net=a.vessels!,tree=net.arbor!
  const rims=continuity(b)
  assert.equal(b.feeds.length,3)
  assert.equal(b.returns.length,1)
  const points=vertices(b.mesh),faces=triangles(b.mesh,points)
  assert.ok(!faces.some(surface(faces).intersects))
  const area=new Box3().setFromPoints(b.current).expandByScalar(25)
  const near=(t:Triangle)=>area.containsPoint(t.a)||area.containsPoint(t.b)||area.containsPoint(t.c)
  const other=['liver','stomach','small_intestine','colon','skin'].flatMap(key=>triangles(a.parts.get(key)!).filter(near))
  other.push(...triangles(net.fluid).filter(near))
  for(const otherBed of tree.beds)if(otherBed!==b)other.push(...triangles(otherBed.mesh))
  assert.ok(!faces.some(surface(other).intersects))
  const boundaries=new Map<string,Vector3[]>()
  for(const {site}of [...b.feeds,...b.returns]){
    const name=tree.byId[site.patch].record.label!
    assert.ok(name.startsWith(side+' '))
    const k=name.includes('vein')?'veins_pelvis':name.includes('superior')?'arteries_abdomen':'arteries_pelvis'
    if(!boundaries.has(k))boundaries.set(k,[])
    boundaries.get(k)!.push(site.center)
  }
  for(const [key,ends]of boundaries){
    const wall=surface(triangles(a.parts.get(key)!))
    const crossings=faces.filter(wall.intersects)
    for(const end of ends){
      assert.ok(rims.some(rim=>rim.every(i=>points[i].distanceTo(end)<1&&wall.inside(points[i]))))
      assert.ok(crossings.some(t=>t.a.distanceTo(end)<2))
    }
    assert.ok(crossings.every(t=>ends.some(p=>p.distanceTo(t.a)<2)))
  }
  for(const rim of rims)for(let j=1;j<rim.length-1;j++)
    faces.push(new Triangle(points[rim[0]],points[rim[j]],points[rim[j+1]]))
  const lumen=surface(faces),p=new Vector3()
  for(let k=0;k<24;k++)for(let j=0;j<b.paths.length;j++){
    b.sample(j,k*.3734,p)
    assert.ok(lumen.inside(p.multiplyScalar(1000)))
  }
  const levels=new Float32Array(net.branches.length),products=levels.slice()
  const [upper,,lower]=b.feeds
  assert.notEqual(upper.site.route,lower.site.route)
  levels[upper.site.route]=.17
  products[lower.site.route]=.64
  perfuse(net,3,null,{levels,products})
  const [{site,node}]=b.returns
  const {record}=tree.byId[site.patch]
  const address=tree.surfaces.get(record)!.attributes.tracerInlet.getX(record.first)
  const part=b.edges.filter(e=>e.a===lower.node).reduce((sum,e)=>sum+e.flow,0)
  const total=.64*part+.17*(1-part)
  assert.ok(Math.abs(net.tracer.getZ(address)-attenuation(total))<1e-6)
  assert.ok(Math.abs(net.tracer.getW(address)-.64*part/total)<1e-6)
  assert.equal(b.blend[node].feeds.length,3)
  const channel=b.mesh.geometry.attributes.tracerInlet.getY(0)
  let packets=0
  perfusedBeds(net,{levels},vitals(3),1,(_,__,weight,product,_index,_t,id,key)=>{
    if(key!==channel)return
    assert.notEqual(b.paths[id].entry,2)
    assert.ok(weight>0&&product===0)
    packets++
  })
  assert.ok(packets>0)
  perfuse(net,3,null)
  assert.equal(net.tracer.getZ(address),0)
  assert.equal(net.tracer.getW(address),0)
}

for(const body of ['female','male'])for(const tier of ['overview','anatomy']){
  const id=tier+'-'+body
  test(id+' mixes both epigastric supplies through each side of the rectus wall',async()=>{
    const a=await prepare(bytes(id),id,tract)
    try{
      const [,left,right]=a.vessels!.arbor!.beds
      collateral(a,left,'Left')
      collateral(a,right,'Right')
    }finally{a.dispose()}
  })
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
