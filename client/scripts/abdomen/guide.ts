import { createHash } from 'node:crypto'
import { readFileSync,writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { CatmullRomCurve3, Vector3 } from 'three'

type Triple=[number,number,number]
interface Fit {
  model:string
  version:string
  sha256:string
  count:number
  center:Triple
  scale:Triple
  duodenum:number
  passage:number
  target:Triple
  extent:Triple
  start:Triple
  portal:Triple
  valve:Triple
}
const female:Fit={
  model:'HuBMAPVHF_3D_00080',version:'1.6',count:1976,
  sha256:'56c06c5ae9868d3f00225448d1df6a8272a9b4a8a4ee0c269a69152122c67821',
  center:[-2,848,48],scale:[.76,.779,.6],duodenum:242,passage:1184,
  target:[41,1025,32],extent:[36,45,31],
  start:[14.686609,1033.254415,16.212467],portal:[-34.94,994.74,41.58],
  valve:[-45.532713,957.790095,-3.127267],
}
const male:Fit={
  model:'HuBMAPVHM_3D_00070',version:'1.5',count:2684,
  sha256:'d05d7734b6d2492c7abd0c782f45aec354b4281e10e1f0a29c45feb426252801',
  center:[-16,826,-5],scale:[.682,.69,.596],duodenum:246,passage:1433,
  target:[54,1050,33],extent:[39,47,40],
  start:[13,1055,34],portal:[-37.94,1013.93,48.9],
  valve:[-55.430721,976.245326,10.375788],
}

function guide(directory:string,fit:Fit) {
  const {model,duodenum,passage,center,scale,extent}=fit
  const bytes=readFileSync(join(directory,model,'Paths','small_intestine_path.jsn'))
  if(createHash('sha256').update(bytes).digest('hex')!==fit.sha256)throw Error('Unexpected atlas path for '+model)
  const {points}=JSON.parse(bytes.toString()) as {points:Triple[]}
  if(points.length!==fit.count)throw Error('Incomplete intestinal path for '+model)
  const reference=points.reverse().map(p=>new Vector3(...p))
  const arcMm=reference.reduce((s,p,i)=>i?s+p.distanceTo(reference[i-1]):s,0)
  const offset=new Vector3(...center)
  const zoom=new Vector3(scale[0],scale[1],-scale[2])
  const origin=reference.slice(duodenum).map(({x,y,z})=>new Vector3(x,z,y).multiply(zoom).add(offset))
  const knots=[0,passage-duodenum,origin.length-1]
  const goals=[fit.target,fit.portal,fit.valve].map(p=>new Vector3(...p))
  const raw=knots.map(i=>origin[i])
  const delta=goals.map((p,i)=>p.clone().sub(raw[i]))
  // Weight by both spatial and path distance so adjacent loops keep separate anchors.
  const warped=origin.map((v,index)=>{
    const p=v.clone()
    for(let j=0;j<3;j++){
      const ratio=Math.hypot(v.distanceTo(raw[j])/extent[j],(index-knots[j])/[188,255,105][j])
      p.addScaledVector(delta[j],Math.exp(-.5*ratio*ratio))
    }
    return p
  })
  const paths=[0,1].map(i=>new CatmullRomCurve3(warped.slice(knots[i],knots[i+1]+1)))
  for(const path of paths)path.arcLengthDivisions=path.points.length
  const rows=Array.from({length:241},(_,i)=>{
    if(i<23)return new Vector3(...fit.start).lerp(goals[0],(i-17)/6)
    if(i<111)return paths[0].getPointAt((i-23)/88)
    return paths[1].getPointAt((i-111)/129)
  })
  for(const [j,k]of [23,111,240].entries()) {
    const d=goals[j].clone().sub(rows[k])
    for(let i=18;i<241;i++)rows[i].addScaledVector(d,Math.exp(-.5*((i-k)/5)**2))
  }
  const stations=rows.slice(18,235).map(v=>v.toArray().map(x=>Number(x.toFixed(5))))
  return {model,version:fit.version,sha256:fit.sha256,arcMm:Number(arcMm.toFixed(3)),points:stations}
}

const root=process.argv[2]
if(!root)throw Error('Provide the GCA-Models directory')
const data={
  title:'Small intestine centrelines',
  source:'https://github.com/Comparative-Pathology/GCA-Models',
  citation:'Burger et al., BMC Medical Informatics and Decision Making 23:36, 2023, doi:10.1186/s12911-023-02111-9',
  credit:'Edinburgh Gut Cell Atlas Project, adapted from the HuBMAP Visible Human female and male models',
  license:'CC BY 4.0',
  changes:'Paths reversed, registered and resampled in millimetres for stations 18 through 234, between the duodenum and the ileocaecal valve. The portal attachment and terminal join are constrained separately.',
  female:guide(root,female),male:guide(root,male),
}
writeFileSync('../data/parameters/intestine.json',JSON.stringify(data,null,2).replace(/\[\s+([\d.-]+),\s+([\d.-]+),\s+([\d.-]+)\s+\]/g,'[$1, $2, $3]')+'\n')
