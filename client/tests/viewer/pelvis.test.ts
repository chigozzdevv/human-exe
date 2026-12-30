import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {region,space,mm} from '../../scripts/pelvis/space.ts'
import {outerShell,surface,triangles} from '../../scripts/alignment/surface.ts'
import {regionalParts} from '../../src/viewer/pelvis/fit.ts'
import { drinkModel } from '../../src/simulation/drink/model.ts'
import {models} from '../../src/simulation/circulation.ts'
import vascular from '../../../data/parameters/viscera.json' with {type:'json'}

const { drink } = drinkModel('caffeine')

for(const body of ['female','male'] as const){
  const organ=body==='female'?'uterus':'prostate'
  test(body+' pelvic supply, return and paired urinary ducts clear the surrounding anatomy',async()=>{
    const {high,low,geometry,dispose}=await region(body)
    try{
      const rigid=space(['pelvis','spine_lumbar','bowel','nerves'].flatMap(n=>geometry.get(n)!))
      const blood=space(geometry.get('vessels')!)
      const skin=space(outerShell(triangles(high.parts.get('skin')!)))
      for(const a of [high,low]){
        const t=(name:string)=>triangles(a.parts.get(name)!)
        const wet=space([...t('ureter_l'),...t('ureter_r')])
        for(const k of [...regionalParts,'ureter_l','ureter_r']){
          if(!a.parts.has(k))continue
          const faces=t(k),id=a.id+' '+k
          assert.ok(!faces.some(rigid.intersects),id+' overlaps a structure')
          assert.ok(!faces.some(skin.intersects),id+' crosses skin')
          assert.ok(skin.inside(faces[0].a),id+' outside')
          if(k!==organ&&k!=='bladder'&&!/^(ovary|testis)_/.test(k))assert.ok(!faces.some(blood.intersects),id+' crosses a vessel')
          if(k!=='bladder'&&!k.startsWith('ureter_'))assert.ok(!faces.some(wet.intersects),id+' cuts through ureter')
        }
        const joins=body==='female'?[['uterus','cervix'],['uterus','fallopian_tubes'],['vagina','cervix']]:
          [['prostate','seminal'],['prostate','urethra']]
        if(body==='male')for(const side of ['r','l']){
          assert.ok(!t('deferent_'+side).some(surface(t('testis_'+side)).intersects))
          joins.push(['testis_'+side,'epididymis_'+side],['epididymis_'+side,'deferent_'+side],['deferent_'+side,'seminal'])
        }
        for(const [x,y]of [...joins,['bladder','urethra'],['bladder','ureter_l'],['bladder','ureter_r']])
          assert.ok(t(x).some(surface(t(y)).intersects),a.id+' detached '+x+' and '+y)
        const tissue=surface(t(organ))
        const q=new Vector3()
        for(const b of a.vessels!.branches){
          assert.ok(Math.abs(b.volumeMl-vascular.volumes[body][b.index])<.005)
          const name=b.from.endsWith('Pelvic')?organ:b.from.endsWith('Vesical')?'bladder':
            b.from.endsWith('Gonad')?(body==='female'?'ovary_':'testis_')+b.from[0]:null
          if(!name)continue
          assert.equal(b.flow,name===organ?22:name==='bladder'?2:1)
          const target=name===organ?tissue:surface(t(name))
          for(let i=0;i<=140;i++){
            b.sample(i/140,q)
            assert.ok(target.inside(mm(q)),a.id+' misses '+name)
          }
        }
      }
    }finally{dispose()}
  })
  test(body+' routes parent and primary metabolite through both internal iliac beds',()=>{
    const run=drink()
    for(const side of ['l','r']){
      const branches=models[body].filter(b=>[side+'VesicalSupply',side+'Pelvic',side+'Plexus'].includes(b.from)&&!b.to.endsWith('Vesical'))
      assert.equal(branches.length,3)
      const source=models[body].find(b=>b.to===side+'Gonad')!
      const join=models[body].find(b=>b.to===side+'GonadReturn'&&b.pool==='vein'&&!b.from.endsWith('GonadVein'))!
      assert.equal(source.from,side+'GonadSupply')
      assert.equal(join.from,side==='l'?'lHilum':'iliacReturn')
      const local=models[body].filter(b=>b.to===side+'Vesical'||b.to===side+'Gonad'||[side+'Vesical',side+'Gonad',side+'VesicalVein',side+'GonadVein'].includes(b.from))
      assert.equal(local.length,6)
      for(const {index} of [...branches,...local]){
        assert.equal(run.field(0).levels[index],0)
        assert.ok(run.field(10).levels[index]>0)
        assert.equal(run.field(0).primary[index],0)
        assert.ok(run.field(10).primary[index]>0)
        assert.ok(run.field(480).primary[index]>0)
      }
    }
    const tissue=run.field(25).tissue
    assert.ok(Math.abs(tissue.lVesical.amount+tissue.rVesical.amount-run.at(25).bladderWall)<1e-12)
    assert.ok(Math.abs(tissue.lGonad.amount+tissue.rGonad.amount-run.at(25).gonadal)<1e-12)
    assert.ok(Math.abs(tissue.lPelvic.amount+tissue.rPelvic.amount-run.at(25).pelvic)<1e-12)
  })
}

for(const body of ['female','male']as const){
  test(body+' regional tissue perfusion conserves every bifurcation, transit time and parent volume',async()=>{
    const {bedNames,resolveBed}=await import('../../src/viewer/pelvis/exchange.ts')
    const names=bedNames(body)
    const {territory}=await import('../../src/viewer/flow/streams.ts')
    const {high,low,vessels,dispose}=await region(body)
    try{
      for(const group of Object.values(territory)){
        const channels=vessels.branches.filter(e=>group.has(e.index))
        for(const e of channels) {
          assert.ok(channels.some(other=>other.to===e.from),e.from+' supply')
          assert.ok(channels.some(other=>other.from===e.to),e.to+' return')
        }
      }
      assert.deepEqual(new Set(names),new Set(vessels.branches.filter(b=>/(?:Vesical|Gonad|Pelvic)$/.test(b.from)).map(b=>b.from)))
      for(const source of names){
        const {links,ml,positions,branch,meanTransit,organ}=resolveBed(body,source)
        const bed=vessels.branches[branch.index]
        assert.ok(positions[0].equals(bed.stations[0].p))
        assert.ok(positions[1].equals(bed.stations.at(-1)!.p))
        assert.ok(links.length>=48&&links.length>positions.length)
        assert.ok(Math.abs(meanTransit-1)<1e-9)
        const balance=new Float64Array(positions.length)
        let volume=0
        for(const link of links){
          const q=link.flow*branch.flow
          balance[link.a]-=q
          balance[link.b]+=q
          volume+=ml*link.share
        }
        assert.ok(Math.abs(ml-volume)<1e-10)
        balance[0]+=branch.flow
        balance[1]-=branch.flow
        assert.ok(balance.every(n=>Math.abs(n)<1e-9))
        for(const a of [high,low]){
          const wall=space(triangles(a.parts.get(organ)!))
          for(const link of links){
            const steps=Math.ceil(link.length/(1.48*link.radius))
            const points=link.path.getPoints(Math.max(steps,10)).map(mm)
            for(const [i,p]of points.entries()){
              const cover=link.radius*1000+(i===0?0:p.distanceTo(points[i-1])*.51)
              assert.ok(wall.gap(p,cover)>=cover,a.id+' outside '+organ)
            }
          }
        }
      }
    }finally{dispose()}
  })
}
