import assert from 'node:assert/strict'
import { checkExchange,checkDescent,checkTransit } from './capillaries.ts'
import { joined } from './rims.ts'
import { checkFeed, checkTree } from './pial.ts'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { cellularDepth,corticalSite,pocketDepth,sectionExit } from '../../src/player/transit.ts'
import { DoubleSide, OrthographicCamera, Raycaster, Vector3 } from 'three'
import { prepare } from '../../src/viewer/atlas/assets.ts'
import { corticalSample,neuronCamera } from '../../src/viewer/micro/barrier.ts'
import { frameCamera } from '../../src/viewer/atlas/journey.ts'
import { sectionSpan,sectionZoom,pocketSpan } from '../../src/viewer/molecular/scale.ts'
import { territory } from '../../src/viewer/flow/pial.ts'
import { capillaryMarkers } from '../../src/viewer/flow/markers.ts'
import { cerebral } from '../../src/viewer/flow/cerebral.ts'
import { capillary, cellSurface } from '../../src/viewer/flow/cortex.ts'
import { bend, cellCenter, count, lanes, lumenCamera, span } from '../../src/viewer/flow/lumen.ts'
import { closeup } from '../../src/viewer/flow/windows.ts'

function load(id:string) {
  return prepare(Uint8Array.from(gunzipSync(readFileSync('assets/'+id+'.bin.gz'))).buffer,id)
}

test('the H01 crossing begins within the selected vessel and ends on the neuronal membrane',async()=>{
  const tissue=await load('cortical')
  try {
    const {path,x,y,site,stations}=tissue.capillary!
    assert.equal(stations.length,81)
    assert.ok(site.distanceTo(path.getPoint(.5))<1e-8)
    const m=tissue.parts.get('capillaries')!,neuron=tissue.parts.get('neuron')!
    m.material.side=neuron.material.side=DoubleSide
    for(const {radius} of stations) assert.ok(radius>1 && radius<4)
    for(let i=0;i<=160;i++) {
      const v=path.getPoint(i/160)
      const dir=i%2?x:y
      const hits=new Raycaster(v,dir,0,7).intersectObject(m)
      assert.ok(hits[0]?.face && hits[0].face.normal.dot(dir)>0,'segment '+i)
    }
    const direction=cellSurface.clone().sub(capillary).normalize()
    const ray=new Raycaster(capillary.clone().addScaledVector(direction,-.35),direction,0,20)
    const hits=ray.intersectObjects([m,neuron])
    assert.equal(hits[0].object,m)
    assert.ok(hits[0].point.distanceTo(capillary)<1e-4)
    const first=hits.find(h=>h.object===neuron)!
    assert.ok(first.point.distanceTo(cellSurface)<1e-4)
  } finally {tissue.dispose()}
})

test('cerebral magnification shares the supply, exchange site and venous return of both bodies',async()=>{
  const brain=await load('brain'),cells=await load('cortical')
  try {
    for(const id of ['overview-female','anatomy-female','overview-male','anatomy-male']) {
      const body=await load(id)
      const model=cerebral(body,brain,cells.capillary)
      try {
        const {bed,transform,world,paths,projection,capillary,tissueSite}=model.route
        assert.equal(bed.from,'lBrain')
        assert.equal(bed.to,'lDrain')
        assert.equal(model.network,body.vessels)
        const necks=model.trees.flatMap(t=>t.ends.map(geometry=>({geometry,open:8,rims:1})))
        const hull=joined(model.macro.geometry,[{geometry:model.micro.geometry,open:0,rims:2},...necks])
        const signal=model.macro.geometry.attributes.address
        for(let i=0;i<signal.count;i++){
          assert.ok(signal.getX(i)>=model.network.branches.length && signal.getX(i)<model.network.signal.count)
          assert.ok(Number.isInteger(signal.getY(i)))
        }
        const route=paths[0], p=new Vector3()
        for(const [t,k] of [[.1,0],[.62,route.length-1]]) {
          bed.sample(t,p)
          assert.ok(transform.toBody(route[k].v.clone().applyMatrix4(world)).distanceTo(p)<1e-9)
        }
        assert.ok(brain.bounds.get('cortex')!.containsPoint(tissueSite))
        const marks=capillaryMarkers(model.route)
        checkExchange(model.micro.geometry,world,marks)
        checkTransit(model,hull)
        checkDescent(model)
        let length=0
        for(const [i,node] of route.entries()) {
          if(i)length+=node.v.distanceTo(route[i-1].v)
          assert.ok(Math.abs(marks.sample(length)-node.r*1e-6)<1e-12)
          assert.ok(marks.p.distanceTo(node.v.clone().applyMatrix4(world))<1e-10)
        }
        let arteries=0,veins=0
        for(const side of [true,false]){
          const local=territory(model.network,brain.parts.get('cortex')!,model.route,side)
          checkFeed(local,hull,model.trees[side?0:1].ends)
          if(id==='overview-female')checkTree(local)
          arteries+=new Set(local.supply.roots).size
          veins+=new Set(local.drain.roots).size
          for(const tree of [local.supply,local.drain]){
            const {nodes,size}=tree
            const outgoing=new Array<number>(nodes.length).fill(0)
            for(const i of tree.tips)outgoing[i]++
            for(const [i,node] of nodes.entries()){
              assert.ok(node.duration>0&&node.prev<i)
              if(node.prev>=0)outgoing[node.prev]+=node.count
              else assert.equal(node.count,size)
              const start=node.prev>=0?nodes[node.prev].p:tree.port
              assert.ok(tree.curves[i].getPoint(0).distanceTo(start)<1e-9)
              assert.ok(tree.curves[i].getPoint(1).distanceTo(node.p)<1e-9)
            }
            assert.deepEqual(outgoing,nodes.map(n=>n.count))
          }
          const mean=local.volumes.reduce((s,v)=>s+v/local.links.length,0)
          assert.ok(Math.abs(mean-local.bed.ml*.52)<1e-9)
          for(const [k,link] of local.links.entries()){
            assert.ok(link.duration>0)
            for(const t of [0,.32,.65,1]) {
              assert.ok(local.sample(k,t,p)>0&&Number.isFinite(p.length()))
              if(t===0)assert.ok(p.distanceTo(local.supply.port)<1e-8)
              if(t===1)assert.ok(p.distanceTo(local.drain.port)<1e-8)
            }
          }
        }
        assert.equal(arteries,129)
        assert.equal(veins,121)
        const visited=new Set<Vector3>()
        for(const path of paths) {
          if(visited.size) {
            assert.ok(visited.has(path[0].v))
            assert.ok(visited.has(path.at(-1)!.v))
          }
          for(const {v,r} of path) {
            visited.add(v)
            assert.ok(Number.isFinite(v.length())&&r>0)
          }
        }
        for(const [i,ring] of cells.capillary!.stations.entries()) {
          const q=ring.center.clone().applyMatrix4(projection!)
          assert.ok(q.distanceTo(capillary[i].v)<1e-9 && visited.has(capillary[i].v))
          if(i===40) assert.ok(q.applyMatrix4(world).distanceTo(tissueSite)<1e-9)
        }
      } finally {model.dispose();body.dispose()}
    }
  } finally {brain.dispose();cells.dispose()}
})

test('the arteriole keeps red cells inside and opens the near wall before the lens crosses it',()=>{
  const p=new Vector3(),target=new Vector3()
  for(let i=0;i<30;i++) {
    for(let j=0;j<lanes.length;j++) for(let k=0;k<count;k++) {
      cellCenter(p,j,k,16*i+.314)
      assert.ok(Math.abs(p.x)+3.8<span/2)
      assert.ok(Math.hypot(p.y-bend(p.x),p.z)+3.8<35.5)
    }
  }
  for(const aspect of [.42,1,1.6,2.4]) for(let i=0;i<=220;i++) {
    const depth=2+.01*i
    const pose=lumenCamera(depth,aspect,p,target)
    const r=Math.hypot(p.y-bend(p.x),p.z)
    if(r>=35 && r<=50) assert.ok(pose.closure<.25)
    if(depth>=3) assert.ok(r<18 && pose.closure===1)
  }
})

test('both directions cross the barrier with continuous phase and weight',()=>{
  for(const [start,end] of [['brain','cell'],['back','wide']] as const) {
    const a=closeup({view:start,progress:1,inspecting:false})!
    const b=closeup({view:end,progress:0,inspecting:false})!
    assert.equal(a.tissue,'barrier')
    assert.ok(Math.abs(a.phase-b.phase)<1e-8)
    assert.equal(a.weight,b.weight)
  }
})

test('the sectioned lining follows the original cortical surface all the way to the exchange point',async()=>{
  const tissue=await load('cortical')
  try{
    const {conduit,bridgeCamera}=await import('../../src/viewer/micro/barrier.ts')
    const sample=tissue.capillary!
    const {section,edge,length}=conduit(sample)
    assert.ok(edge.distanceTo(capillary)<1e-6)
    const cap=tissue.parts.get('capillaries')!
    cap.material.side=DoubleSide
    for(let i=0;i<=length;i+=4){
      const origin=sample.stations[i].center
      for(let j=0;j<=6;j++){
        const p=section(i,j*Math.PI/6)
        const ray=new Raycaster(origin,p.clone().sub(origin).normalize(),0,12)
        const hit=ray.intersectObject(cap)[0]
        assert.ok(hit && hit.point.distanceTo(p)<1e-4,'surface '+i+','+j)
      }
    }
    for(const r of [.45,1.6]){
      const pose=bridgeCamera(sample,r,1)
      assert.ok(pose.center.distanceTo(edge)<1e-6)
    }
  }finally{tissue.dispose()}
})

test('red cells deform inside each registered section and rewind deterministically',async()=>{
  const {slide}=await import('../../src/viewer/micro/slide.ts')
  const {corpuscles}=await import('../../src/viewer/micro/corpuscle.ts')
  const tissue=await load('cortical')
  const s=slide(0)
  try{
    const sample=tissue.capillary!
    const {stations,site,x,y}=sample
    const {positions,axis,update}=corpuscles(s,sample)
    const first=positions.array.slice()
    const p=new Vector3(),q=p.clone(),w=p.clone(),e=p.clone(),c=p.clone()
    const seen=new Set<number>()
    let widest=0,narrowest=Infinity
    for(let k=0;k<85;k++){
      update(k*.064)
      for(let j=0;j<positions.count;j++){
        p.fromBufferAttribute(positions,j)
        const t=q.subVectors(p,site).dot(axis)*2+40
        if(t<0||t>80)continue
        const i=Math.min(79,Math.floor(t))
        const a=stations[i],b=stations[i+1]
        c.lerpVectors(a.center,b.center,t-i)
        const d=q.subVectors(p,c).length()
        const r=a.radius+(b.radius-a.radius)*(t-i)
        assert.ok(d<r)
        if(d/r>.885){
          widest=Math.max(d,widest)
          narrowest=Math.min(d,narrowest)
        }
        if(j%13)continue
        const theta=Math.atan2(q.dot(y),q.dot(x))
        sample.surface(i,theta,w).lerp(sample.surface(i+1,theta,e),t-i)
        assert.ok(d<c.distanceTo(w))
        seen.add(Math.round(t))
      }
    }
    assert.equal(seen.size,81)
    assert.ok(widest>2*narrowest)
    assert.notDeepEqual(positions.array,first)
    update(0)
    assert.deepEqual(positions.array,first)
  }finally{tissue.dispose();s.dispose()}
})

test('the vessel, contact and neuron share micrometre coordinates through all resolutions',async t=>{
  const {specimen}=await import('../../src/viewer/micro/specimen.ts')
  const {Mesh,MeshBasicMaterial}=await import('three')
  const block=Uint8Array.from(gunzipSync(readFileSync('assets/neuropil.bin.gz'))).buffer
  const fetch = t.mock.method(globalThis,'fetch',async (url:string)=>{
    assert.match(url,/^\.\/models\/(neuron|detail)\.[a-f0-9]{64}\.bin$/)
    return new Response(readFileSync('dist/'+url))
  })
  const cell=await specimen(block)
  assert.equal(fetch.mock.callCount(),2)
  const m=new MeshBasicMaterial({side:DoubleSide})
  try {
    const direction=cellSurface.clone().sub(capillary).normalize()
    const ray=new Raycaster(capillary.clone(),direction,0,20)
    for(const g of [cell.full,cell.fine]){
      const [hit]=ray.intersectObject(new Mesh(g,m))
      assert.ok(hit.point.distanceTo(cellSurface)<.018)
      for(const aspect of [.47,1.6]){
        const base={center:cellSurface,span:12/Math.min(1,aspect),shift:0,pitch:.53,yaw:2.25}
        const target=corticalSample(base,aspect,1)
        const axis=target.center.clone().sub(hit.point)
        assert.ok(axis.length()>.13&&axis.length()<.17)
        assert.ok(axis.normalize().dot(direction)<-.999)
        let span=base.span
        for(let i=0;i<=64;i++){
          const view=corticalSample(base,aspect,i/64)
          assert.ok(view.span>0&&view.span<=span+1e-10)
          span=view.span
        }
      }
    }
    assert.ok(Math.abs(cell.pre.distanceTo(cell.post)-.088)<1e-7)
    for(const aspect of [.47,1.6]){
      const start={center:capillary,span:27,yaw:2.635,pitch:.429,shift:0}
      let last=Infinity
      for(let tick=400;tick<=500;tick++){
        const phase=cellularDepth({view:'cell',progress:tick/500,inspecting:false})
        const view=neuronCamera(start,cell,aspect,{target:'neuron',phase})
        assert.ok(view.center.distanceTo(cell.images.neuron.center)<1e-8)
        assert.ok(view.span<last&&(tick===400||view.span>.97*last))
        last=view.span
      }
      assert.ok(Math.abs(last*1e4*Math.min(1,aspect**.62)-sectionSpan)<1e-8)
    }
    for(const [type,id,kind,pre,post] of [
      ['inhibitory','50564751',1,'bouton','postsynaptic'],
      ['excitatory','171524737',2,'excitatoryBouton','excitatoryTarget'],
    ] as const){
      const pair=cell.junctions[type]
      assert.equal(pair.id,id)
      assert.equal(cell.contacts.find(c=>c.id===id)?.kind,kind)
      for(const [layer,point] of [[post,pair.post],[pre,pair.pre]] as const){
        ray.ray.origin.copy(pair.contact)
        ray.ray.direction.subVectors(point,pair.contact).normalize()
        const [hit]=ray.intersectObject(new Mesh(cell.layers.get(layer)!,m))
        assert.ok(hit&&hit.distance<.078,layer)
      }
    }
    for(const type of ['inhibitory','excitatory','neuron'] as const){
      const {center,width,texture}=cell.images[type]
      const offset=center.clone().sub(type==='neuron'?cellSurface:cell.junctions[type].contact)
      assert.ok(Math.abs(offset.x)<.0041&&Math.abs(offset.y)<.0041&&Math.abs(offset.z)<.0166,type)
      const {width:n,data}=texture.image
      assert.ok(data instanceof Uint8Array)
      assert.equal(n,640)
      assert.equal(width/n,.004)
      const first={center:capillary,span:27,yaw:2.6,pitch:.4,shift:0}
      const eye=new OrthographicCamera()
      const view=neuronCamera(first,cell,1,{target:type,phase:1})
      frameCamera(eye,view,1,120)
      assert.ok(view.center.distanceTo(center)<1e-9)
      assert.ok(Math.abs(view.span*10000-sectionSpan)<1e-7)
      const sample=new Vector3()
      let postBelow=0,postAbove=0
      for(let y=-48;y<48;y+=2)for(let x=-48;x<48;x+=2){
        if(x*x+y*y>48**2)continue
        if(!data[4*((y+n/2)*n+x+n/2)+2])continue
        sample.set((x+.5)*width/n,(y+.5)*width/n,0).add(center).project(eye)
        if(sample.y<0)postBelow++
        else postAbove++
      }
      assert.ok(postBelow>postAbove*8,type)
      let pre=0,post=0
      const gray=new Set<number>()
      for(let i=0;i<data.length;i+=4){
        gray.add(data[i])
        if(data[i+1])pre++
        if(data[i+2])post++
      }
      assert.ok(gray.size>220&&post>1200&&pre>=(type==='neuron'?0:1200),type)
    }
  } finally {cell.dispose();m.dispose()}
})

test('the membrane approach moves at the same scale in both directions',()=>{
  let last=sectionSpan
  for(let i=0;i<=500;i++){
    const span=sectionSpan*sectionZoom(i/1000)
    assert.ok(span<=last&&span>last*.97)
    if(i>0&&i/1000<=sectionExit)assert.ok(span<last)
    assert.ok(Math.abs(span-sectionSpan*sectionZoom(1-i/1000))<1e-8)
    last=span
  }
  assert.equal(last,pocketSpan)
})

test('the tissue section and receptor share the same replay and inspection boundary',()=>{
  for(const forward of [true,false]){
    let last=-1
    for(const [fraction,site] of [[0,'micrograph'],[.45,'micrograph'],[.55,'surface'],[.99,'surface'],[1,'receptor']] as const){
      const t=fraction*sectionExit
      const frame={view:'receptor',progress:forward?t:1-t,inspecting:false}
      const weight=pocketDepth(frame)
      assert.ok(weight>last)
      assert.equal(corticalSite(frame),site)
      assert.equal(corticalSite({...frame,inspecting:true}),undefined)
      last=weight
    }
    assert.equal(last,1)
  }
})

test('the H01 cortical field registers vessel labels at all 81 microscope stations',async()=>{
  const {scan,coordinates}=await import('../../src/viewer/flow/scan.ts')
  const bytes=Uint8Array.from(gunzipSync(readFileSync('assets/cortex.bin.gz')))
  const field=scan(bytes.buffer)
  const geometry=await load('cortical')
  try{
    const {width,height,depth,data}=field.image
    assert.ok(data instanceof Uint8Array)
    assert.deepEqual([width,height,depth],[240,240,80])
    const dimensions=new Vector3(width,height,depth)
    const colors=new Set<number>()
    let somata=0
    for(let i=0;i<data.length;i+=4){
      colors.add(data[i])
      if(data[i+1]>0)somata++
    }
    assert.equal(colors.size,16)
    assert.equal(somata,505560)
    for(const {center}of geometry.capillary!.stations){
      const {x,y,z}=coordinates(center).multiply(dimensions).floor()
      assert.ok(data[(x+width*(y+height*z))*4+2]>0,'Missing vessel at '+center.toArray())
    }
    assert.throws(()=>scan(new ArrayBuffer(64)),/Incomplete/)
  }finally{
    geometry.dispose()
    field.dispose()
  }
})
