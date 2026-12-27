import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { gunzipSync } from 'node:zlib'
import { Box3, Mesh, Vector3, type Triangle } from 'three'
import { outerShell, surface, triangles, vertices } from '../../scripts/alignment/surface.ts'
import { prepare } from '../../src/viewer/atlas/assets.ts'
import { decodeMuscle } from '../../src/viewer/muscle/fit.ts'
import { fascicles } from '../../src/viewer/neural/paths.ts'
import { posePoint, posture, type Posture } from '../../src/viewer/muscle/joints.ts'

const bytes=(name:string)=>Uint8Array.from(gunzipSync(readFileSync('assets/'+name+'.bin.gz'))).buffer

function geometry(mesh:Mesh,pose:Posture,name=mesh.name) {
  const points=vertices(mesh).map(p=>posePoint(p.multiplyScalar(.001),pose,name,p).multiplyScalar(1000))
  return triangles(mesh,points)
}

function barrier(faces:Triangle[]){
  const hull=surface(faces)
  const box=new Box3()
  for(const {a,b,c} of faces)box.expandByPoint(a).expandByPoint(b).expandByPoint(c)
  return {
    touched:(t:Triangle)=>box.intersectsTriangle(t)&&hull.intersects(t),
    inside:(p:Vector3)=>box.containsPoint(p)&&hull.inside(p),
    gap:(t:Triangle[])=>{
      const p=new Vector3(),n=new Vector3()
      return t.reduce((d,face)=>Math.min(d,hull.nearest(face.a,p,n,d)),6)
    },
  }
}

for(const body of ['female','male'] as const) {
  test(body+' both knees keep the flexing bone, vascular lumen and tendon surfaces registered',async()=>{
    const high=await prepare(bytes('anatomy-'+body),'anatomy-'+body)
    const low=await prepare(bytes('overview-'+body),'overview-'+body)
    const nerves=new Mesh(fascicles(body))
    try{
      for(const a of [high,low]) {
        const muscle=await decodeMuscle(bytes('muscle-'+body),a)
        const pelvis=barrier(triangles(a.parts.get('pelvis')!))
        const skin=(body==='male'?high:a).parts.get('skin')!
        const joint=muscle.legs.map(leg=>leg.details.filter(part=>['meniscus','cartilage','ligament'].includes(part.material)).map(part=>({mesh:new Mesh(part.geometry),key:part.key,material:part.material})))
        const supports=muscle.legs.map(leg=>leg.walls.slice(1,3).map(g=>new Mesh(g)))
        try {
          for(const portion of [0,.14,.25,.34,.5,.625,.756,.92,1]){
            const move={hip:-portion*(.281-.066*Math.sqrt(1-portion)),knee:.617*portion,activation:.72}
            const stance=posture(body,{l:move,r:move,effort:portion,phase:0})
            const wall=geometry(a.vessels!.fluid,stance,'vessels').filter(t=>t.a.y<950)
            const neural=geometry(nerves,stance,'nerve').filter(t=>t.a.y<920)
            const shell=portion===1?surface(outerShell(geometry(skin,stance))):undefined
            for(const [i,side]of (['l','r'] as const).entries()){
              const label=[a.id,side,portion].join(' ')
              const at=(k:string)=>geometry(a.parts.get(k+'_'+side)!,stance)
              const [upper,cap,lower,foot]=['femur','patella','lower_leg','foot'].map(at)
              const thigh=barrier(upper),shin=barrier(lower),knee=barrier(cap)
              assert.ok(!upper.some(pelvis.touched),label+' hip')
              assert.ok(!lower.some(thigh.touched),label+' tibia')
              assert.ok(!cap.some(thigh.touched)&&!cap.some(shin.touched),label+' patella')
              assert.ok(!foot.some(shin.touched),label+' ankle')
              const [tendon,ligament]=supports[i].map((g,j)=>geometry(g,stance,j?'ligament':'tendon'))
              assert.ok(knee.gap(tendon)<1.15&&knee.gap(ligament)<1.15,label+' patellar insertion')
              assert.ok(shin.gap(ligament)<1.15,label+' tibial insertion')
              if(a===high){
                assert.equal(joint[i].length,6)
                for(const {mesh,key,material}of joint[i]){
                  const surface=geometry(mesh,stance,key)
                  if(material!=='cartilage')assert.ok(shin.gap(surface)<.93,label+' tibial contact '+key)
                  if(material!=='meniscus')assert.ok(thigh.gap(surface)<.93,label+' femoral contact '+key)
                  assert.ok(surface.every(t=>!shin.inside(t.a)&&!thigh.inside(t.a)),label+' soft tissue '+key)
                }
              }
              const vessels=[...at('veins_leg'),...at('arteries_leg')]
              const cables=neural.filter(t=>t.a.x*(i===0?1:-1)>0)
              const flow=wall.filter(t=>t.a.x*(i===0?1:-1)>0)
              for(const [k,part]of [thigh,shin,knee,barrier(foot)].entries()){
                assert.ok(!vessels.some(part.touched),label+' branch '+k)
                assert.ok(!cables.some(part.touched)&&!cables.some(t=>part.inside(t.a)),label+' nerve '+k)
                assert.ok(!flow.some(part.touched)&&!flow.some(t=>part.inside(t.a)),label+' lumen '+k)
              }
              if(shell)assert.ok([...vessels,...flow,...cables].every(t=>shell.inside(t.a)&&!shell.intersects(t)),label+' skin')
            }
          }
        }finally{
          for(const m of [...supports.flat(),...joint.flat().map(x=>x.mesh)])for(const mat of [m.material].flat())mat.dispose()
          muscle.dispose()
        }
      }
    }finally{
      for(const m of [nerves.material].flat())m.dispose()
      nerves.geometry.dispose()
      high.dispose()
      low.dispose()
    }
  })
}
