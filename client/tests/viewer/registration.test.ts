import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { Box3, Mesh, Triangle, Vector3 } from 'three'
import { fascicles } from '../../src/viewer/neural/paths.ts'
import { catalog } from '../../src/viewer/atlas/catalog.ts'
import { prepare } from '../../src/viewer/atlas/assets.ts'
import { unpack } from '../../src/viewer/gut/format.ts'
import { peristalsis } from '../../src/viewer/gut/swallow.ts'
import { decodeChest,installChest } from '../../src/viewer/chest/fit.ts'
import { profile,swallow } from '../../src/simulation/oral.ts'
import { serving } from '../../src/simulation/food/composition.ts'
import { outerShell,surface,triangles,vertices } from '../../scripts/alignment/surface.ts'
import { checkBladder } from '../../scripts/pelvis/space.ts'

const load=(id:string)=>Uint8Array.from(gunzipSync(readFileSync('assets/'+id+'.bin.gz'))).buffer
const scaffold=unpack(load('tract'))

for(const body of ['female','male'] as const) {
  test(body+' swallowing walls keep their volume between the spine, airway and major vessels',async()=>{
    const id='anatomy-'+body
    const a=await prepare(load(id),id,scaffold)
    const chest=await decodeChest(load('chest-'+body),a)
    const wall=peristalsis(a.digestive!)
    const nerves=new Mesh(fascicles(body))
    try {
      const bones=['spine_cervical','spine_thoracic','spine_lumbar']
      const back=bones.flatMap(k=>triangles(a.parts.get(k)!))
      const skin=surface(outerShell(triangles(a.parts.get('skin')!)))
      for(const t of back)assert.ok(skin.inside(t.a)&&!skin.intersects(t))
      const passages=[...triangles(a.parts.get('diaphragm')!),...triangles(a.vessels!.fluid),...triangles(nerves)]
        .filter(t=>t.a.y>1030&&Math.abs(t.a.x)<88)
      const indices=a.digestive!.groups[4]
      const moved:Vector3[]=[]
      const vertex=(i:number)=>moved[i]??=new Vector3()
      const outside:Triangle[]=[]
      for(let i=0;i<indices.length;i+=3)outside.push(new Triangle(vertex(indices[i]),vertex(indices[i+1]),vertex(indices[i+2])))
      const vertices=Array.from(new Set(indices))
      for(const high of [false,true]){
        if(high)installChest(a,chest)
        const organs=['aorta','heart','lung_l','lung_r','larynx','trachea','bronchi']
        const neighbors=surface([...back,...passages,...organs.flatMap(k=>triangles(a.parts.get(k)!))])
        for(const input of [profile.serving,serving]){
          for(let i=0;i<=5*(input.transitSeconds+1);i++){
            const {boluses}=swallow(input,i/5)
            const measured=wall.update(boluses)
            for(const [j,ml] of measured.entries())assert.ok(Math.abs(ml-boluses[j].volume)<.022)
            for(const j of vertices)moved[j].copy(wall.vertices[j].p).multiplyScalar(1000)
            const contact=outside.find(neighbors.intersects)
            assert.ok(!contact,`Overlap after ${i/5} s at ${contact?.a.toArray()} mm`)
          }
        }
      }
    } finally {
      for(const m of [nerves.material].flat())m.dispose()
      nerves.geometry.dispose()
      wall.slug.dispose()
      chest.dispose()
      a.dispose()
    }
  })
}

function checkReservoir(a:Awaited<ReturnType<typeof prepare>>) {
  const vessel=a.vessels!,tract=a.digestive!,{storage}=tract
  const bounds=new Box3(),frames:Triangle[][]=[]
  for(let j=0;j<=32;j++){
    storage.fill(1050*j/32,j*1.64,j%2)
    const shell:Triangle[]=[]
    const points=storage.moved.map(p=>p.clone().multiplyScalar(1000))
    for(const p of points)bounds.expandByPoint(p)
    const ix=storage.index
    for(let i=0;i<ix.length;i+=3)shell.push(new Triangle(points[ix[i]],points[ix[i+1]],points[ix[i+2]]))
    frames.push(shell)
  }
  const pieces=[...a.parts.values()].filter(m=>m.geometry.userData.regions)
  const local:Triangle[]=[],roots:Vector3[]=[]
  const box=new Box3()
  for(const m of [...pieces,...vessel.arbor!.grafts,vessel.fluid]){
    const g=m.geometry
    g.computeBoundingBox()
    box.copy(g.boundingBox!).applyMatrix4(m.matrixWorld)
    box.min.multiplyScalar(1000)
    box.max.multiplyScalar(1000)
    if(!bounds.intersectsBox(box))continue
    const points=vertices(m)
    const regions=g.userData.regions as {first:number}[]|undefined
    for(const {first} of regions??[])if(bounds.containsPoint(points[first]))roots.push(points[first])
    for(const {a,b,c}of triangles(m,points))
      if(bounds.intersectsBox(box.makeEmpty().expandByPoint(a).expandByPoint(b).expandByPoint(c)))local.push(new Triangle(a,b,c))
  }
  assert.ok(local.length)
  const wall=surface(local)
  for(const [i,faces]of frames.entries()){
    const id=vessel.id+' gastric volume '+i+'/32'
    assert.ok(!faces.some(wall.intersects),id+' crossed by a vessel')
    assert.ok(!roots.some(surface(faces).inside),id+' contains a vessel')
  }
}

for(const body of ['female','male'])test(body+' flow clears bone and hollow organs on both atlas tiers',async()=>{
  for(const tier of ['anatomy','overview']){
    const id=tier+'-'+body
    const a=await prepare(load(id),id,scaffold)
    const chest=await decodeChest(load('chest-'+body),a)
    try {
      checkReservoir(a)
      const {fluid,labels,branches}=a.vessels!
      const faces=triangles(fluid)
      const systemic=surface(faces.filter((_,i)=>branches[labels[i]].pool!=='pulmonary'&&branches[labels[i]].to!=='la'))
      const blood=surface(faces)
      const contact=(mesh:Mesh,lung=false)=>triangles(mesh).find((lung?systemic:blood).intersects)
      for(const [name,m]of a.parts){
        const region=catalog.get(name)?.system
        if(name==='bladder')checkBladder(a.vessels!.body,m,faces,labels,branches)
        if(region==='skeleton'||['bronchi','trachea','diaphragm','gallbladder','esophagus','stomach','colon'].includes(name))
          assert.equal(contact(m),undefined,id+' crossing at '+name)
        if(name==='lung_l'||name==='lung_r')assert.equal(contact(m,true),undefined,id+' systemic vessel in '+name)
      }
      const port=a.digestive!.villus.returnSite
      const center=port.p.clone().multiplyScalar(1000)
      const gut=surface(triangles(a.parts.get('small_intestine')!))
      for(const face of faces)if(gut.intersects(face))
        assert.ok(face.closestPointToPoint(center,new Vector3()).distanceTo(center)<=port.radius*1000+.001,id+' crossing outside the villus attachment')
      for(const {key,geometry} of chest.surfaces) {
        const m=new Mesh(geometry)
        try{assert.equal(contact(m,key.startsWith('lung')),undefined,id+' detailed '+key)}
        finally{for(const mat of [m.material].flat())mat.dispose()}
      }
    } finally {chest.dispose();a.dispose()}
  }
})
