import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { Mesh,Vector3 } from 'three'
import { components } from '../../scripts/walls/regions.ts'
import { facets } from '../../scripts/walls/restore.ts'
import { outerShell,surface,triangles,vertices } from '../../scripts/alignment/surface.ts'
import { prepare } from '../../src/viewer/atlas/assets.ts'
import { smallerAirways } from '../../src/viewer/chest/branches.ts'
import type { PulmonaryRoutes } from '../../src/viewer/flow/lobes.ts'
import { decodeChest } from '../../src/viewer/chest/fit.ts'
import { cardiacPoint } from '../../src/viewer/heart/motion.ts'

const load=(id:string)=>Uint8Array.from(gunzipSync(readFileSync('assets/'+id+'.bin.gz'))).buffer

function territories(bed:PulmonaryRoutes,tissue:ReturnType<typeof surface>,ends:Vector3[]){
  const {nodes,territories,sample,distribute}=bed
  const count=territories.length
  assert.ok(count>=100)
  const parents=new Float64Array(nodes.length)
  parents[0]=parents[1]=bed.share
  assert.equal(bed.share,1/(count+1))
  const point=new Vector3(),visit=new Set<number>()
  for(let i=0;i<=32*count;i++)visit.add(distribute(i))
  assert.equal(visit.size,count+1)
  for(const [i,{airway,limbs}] of territories.entries()){
    assert.ok(airway>=0&&airway<ends.length)
    assert.equal(limbs[0],nodes[0])
    assert.equal(limbs.at(-1),nodes[1])
    for(const [j,v]of limbs.entries()){
      parents[v.id]+=bed.share
      if(j)assert.ok(limbs[j-1].time<v.time)
      assert.ok(sample(i,v.time,point)>0)
      assert.ok(point.distanceTo(v.p)<1e-9)
      if(v.root===0&&limbs[j+1].root===1){
        assert.ok(ends[airway].distanceTo(v.p)<.00565)
        for(const site of [v,limbs[j+1]])assert.ok(tissue.inside(site.p.clone().multiplyScalar(1000)))
      }
    }
  }
  for(const v of nodes){
    assert.ok(Math.abs(v.flow-parents[v.id])<1e-11)
    if(v.parent>=0)assert.ok(v.flow>0&&v.degree>=2)
  }
  for(const r of [0,1])assert.ok(Math.abs(nodes[r].flow-1)<1e-10)
}

function verify(mesh:Mesh,expected:number){
  const count=mesh.geometry.attributes.position.count
  const edges=new Set<number>()
  const parents=Array.from({length:count},(_,i)=>i)
  const ancestor=(i:number):number=>parents[i]===i?i:parents[i]=ancestor(parents[i])
  const index=mesh.geometry.index!.array
  for(let i=0;i<index.length;i++){
    const a=index[i],b=index[i%3===2?i-2:i+1]
    assert.notEqual(a,b)
    assert.ok(!edges.has(a*count+b))
    edges.add(a*count+b)
    parents[ancestor(a)]=ancestor(b)
  }
  for(const key of edges)assert.ok(edges.has((key%count)*count+Math.floor(key/count)))
  assert.equal(new Set(parents.map(ancestor)).size,expected)
  assert.equal(count-index.length/6,expected*2)
  const faces=triangles(mesh)
  assert.equal(faces.findIndex(surface(faces).intersects),-1)
}

function sternocostal(parts:Map<string,Mesh>,cartilage:Mesh){
  const points=vertices(cartilage)
  const faces=cartilage.geometry.index!.array
  const ribs=['ribs_l','ribs_r'].map(id=>surface(triangles(parts.get(id)!)))
  const sternum=surface(triangles(parts.get('sternum')!))
  for(const group of components(points,faces)){
    const piece=facets({points,faces:group})
    assert.equal(ribs.filter(r=>piece.some(r.intersects)).length,1,'attachment to one side of the rib cage')
    assert.ok(piece.some(sternum.intersects),'attachment to sternum')
  }
}

for(const body of ['female','male'] as const) test(body+' lobes are closed and clear the thorax, heart and diaphragm at both resolutions',async()=>{
  const saved=new Map<string,ArrayLike<number>>()
  let costal:ArrayLike<number>|undefined
  for(const tier of ['anatomy','overview']){
    const id=tier+'-'+body
    const a=await prepare(load(id),id)
    const chest=await decodeChest(load('chest-'+body),a)
    try{
      const cartilage=a.parts.get('costal_cartilage')!
      const position=cartilage.geometry.attributes.position.array
      if(costal)assert.deepEqual(position,costal)
      else{
        verify(cartilage,13)
        costal=position
      }
      sternocostal(a.parts,cartilage)
      const rigid=['ribs_l','ribs_r','sternum','costal_cartilage','scapula_l','scapula_r','clavicle_l','clavicle_r','spine_thoracic','diaphragm','liver','spleen']
      const heart=a.parts.get('heart')!,center=a.bounds.get('heart')!.getCenter(new Vector3())
      const points=vertices(heart)
      const beats=[0,.5,1].flatMap(t=>triangles(heart,points.map(v=>
        cardiacPoint(v.clone().multiplyScalar(.001),center,t,new Vector3()).multiplyScalar(1000))))
      const surrounding=surface([...rigid.flatMap(n=>triangles(a.parts.get(n)!)),...beats])
      const skin=surface(outerShell(triangles(a.parts.get('skin')!)))
      for(const {key,geometry}of chest.surfaces){
        if(key==='diaphragm')continue
        const part=new Mesh(geometry)
        try{
          const faces=triangles(part)
          const label=id+' '+key
          assert.equal(faces.findIndex(surrounding.intersects),-1,label+' inside the chest')
          assert.equal(faces.findIndex(skin.intersects),-1,label+' inside the skin')
          if(!key.startsWith('lung'))continue
          const position=geometry.attributes.position.array
          if(saved.has(key))assert.deepEqual(position,saved.get(key))
          else {
            verify(part,key.endsWith('l')?2:3)
            saved.set(key,position)
          }
          assert.deepEqual(position,a.parts.get(key)!.geometry.attributes.position.array)
        }finally{for(const m of [part.material].flat())m.dispose()}
      }
      assert.equal(saved.size,2)
      if(tier==='anatomy'){
        const {fluid,branches,labels}=a.vessels!
        const blood=surface(triangles(fluid).filter((_,i)=>{
          const b=branches[labels[i]]
          return b.pool==='pulmonary'||b.to==='la'
        }))
        assert.equal(a.vessels!.beds.size,2)
        for(const {side,branches,bed,duct} of chest.sides){
          const tissue=surface(triangles(a.parts.get('lung_'+side[0])!))
          territories(a.vessels!.beds.get(bed.index)!,tissue,branches.filter(b=>b.terminal).map(b=>b.b))
          const sampled=surface(triangles(new Mesh(duct.physical)))
          for(const b of branches)assert.ok(tissue.inside(b.b.clone().multiplyScalar(1000)))
          for(const coarse of [true,false]){
            const tube=new Mesh(smallerAirways(branches,coarse))
            try{
              const faces=triangles(tube)
              assert.equal(faces.findIndex(tissue.intersects),-1,side+' bronchioles outside a lobe')
              assert.equal(faces.findIndex(blood.intersects),-1,side+' airway crossing pulmonary blood')
              assert.equal(faces.findIndex(sampled.intersects),-1,side+' airway crossing respiratory duct')
              assert.equal(faces.findIndex(surface(faces).intersects),-1,side+' folded bronchiole')
            }finally{
              tube.geometry.dispose()
              for(const m of [tube.material].flat())m.dispose()
            }
          }
        }
      }
    }finally{chest.dispose();a.dispose()}
  }
})
