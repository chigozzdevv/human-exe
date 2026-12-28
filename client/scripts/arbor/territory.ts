import { models } from '../../src/simulation/circulation.ts'

const branches=new Map(models.female.map(e=>[e.from+'>'+e.to,e.index]))
function group(paths:string) {
  return paths.split(' ').map(path=>{
    const n=branches.get(path)
    if(n===undefined)throw Error('Unknown branch '+path)
    return n
  })
}

export type Territory={label:string,key:string,vein:boolean,hepatic:boolean}

export const posterior=/superior cerebellar|anterior inferior cerebellar|pontine artery|posterior cerebral|thalamoperforating|thalamogeniculate/i

const right={
  head:group('rCarotid>rBrain basilar>rBrain rSub>basilar brachio>rCarotid'),
  arm:group('rSub>rHand brachio>rSub arch>brachio'),
  shoulder:group('rPalm>rConfluence rConfluence>svc'),
  leg:group('rIliac>rFoot iliac>rIliac'),
  return:group('rAnkle>rCava rCava>iliacReturn'),
  renal:group('renal>rKidney'),
  hilum:group('rHilum>renalReturn'),
  iliac:group('iliac>rIliac rIliac>rVesicalSupply rIliac>rFoot rVesicalSupply>rPelvic rVesicalSupply>rVesical'),
  pelvis:group('rCava>iliacReturn rAnkle>rCava rVesicalReturn>rCava rPlexus>rVesicalReturn rVesicalVein>rVesicalReturn'),
  thorax:group('brachio>rSub rSub>rHand arch>brachio'),
  neck:group('rDrain>rConfluence rConfluence>svc'),
  lung:group('trunk>rLung'),
  pulmonary:group('rAlveoli>la'),
}
const left={
  head:group('lCarotid>lBrain basilar>lBrain lSub>basilar archL>lCarotid'),
  arm:group('lSub>lHand distal>lSub'),
  shoulder:group('lPalm>lConfluence lConfluence>svc'),
  leg:group('lIliac>lFoot iliac>lIliac'),
  return:group('lAnkle>lCava lCava>iliacReturn'),
  renal:group('renal>lKidney'),
  hilum:group('lHilum>lGonadReturn lGonadReturn>renalReturn'),
  iliac:group('iliac>lIliac lIliac>lVesicalSupply lIliac>lFoot lVesicalSupply>lPelvic lVesicalSupply>lVesical'),
  pelvis:group('lCava>iliacReturn lAnkle>lCava lVesicalReturn>lCava lPlexus>lVesicalReturn lVesicalVein>lVesicalReturn'),
  thorax:group('distal>lSub lSub>lHand'),
  neck:group('lDrain>lConfluence lConfluence>svc'),
  lung:group('trunk>lLung'),
  pulmonary:group('lAlveoli>la'),
}
type Area=keyof typeof left

export function territory({key,vein,label,hepatic}:Territory) {
  const name=label.toLowerCase()
  const side=key.endsWith('_l')?'left':key.endsWith('_r')?'right':name.match(/\b(left|right)\b/)?.[0]
  const take=(area:Area)=>side==='left'?left[area]:side==='right'?right[area]:[...left[area],...right[area]]
  if(key==='pulmonary_vessels')return vein?take('pulmonary'):name==='pulmonary trunk'?group('rv>trunk'):take('lung')
  if(key==='coronary_arteries'||/interventricular|ventricle/.test(name)||key==='veins_thorax'&&/marginal vein/.test(name))return vein?group('sinus>ra'):group('root>coronary')
  if(key==='arteries_head'){
    if(/(anterior choroidal|posterior communicating) artery$/.test(name))
      return group(side==='left'?'archL>lCarotid':side==='right'?'brachio>rCarotid':'archL>lCarotid brachio>rCarotid')
    if(name==='basilar artery'||posterior.test(name))return group('rSub>basilar lSub>basilar')
    if(/(anterior|middle) cerebral artery|(anterior|posterior) parietal artery/.test(name)&&side)
      return group(side==='left'?'lCarotid>lBrain archL>lCarotid':'rCarotid>rBrain brachio>rCarotid')
    if(/(lateral|medial) occipital artery$/.test(name)&&side)
      return group(side==='left'?'basilar>lBrain':'basilar>rBrain')
    if(/vertebral/.test(name))return side==='right'?group('rSub>basilar'):group('lSub>basilar')
    return take('head')
  }
  if(key==='carotid_l')return group('archL>lCarotid')
  if(key==='carotid_r')return group('brachio>rCarotid')
  if(key.includes('_arm_'))return take(vein?'shoulder':'arm')
  if(key.includes('_leg_')||/calcaneal|femoral/.test(name))return take(vein?'return':'leg')
  if(key==='vena_cava_superior')return group('svc>ra')
  if(key==='vena_cava_inferior')return group('iliacReturn>rGonadReturn renalReturn>ivc ivc>ra rGonadReturn>renalReturn')
  if(key==='aorta')return /arch of aorta.*descending/.test(name)?group('lv>root root>arch arch>archL archL>distal distal>abdomen abdomen>renal renal>rGonadSupply rGonadSupply>lGonadSupply lGonadSupply>iliac'):group('distal>abdomen archL>distal')
  if(/inferior phrenic artery$/.test(name))return group('distal>abdomen abdomen>renal')
  if(name==='inferior phrenic vein')return group('lGonadReturn>renalReturn')
  if(name==='azygos vein'||name==='hemiazygos vein')return group('svc>ra')
  if(/superior epigastric/.test(name))return take(vein?'shoulder':'arm')
  if(/epigastric/.test(name))return take(vein?'pelvis':'iliac')
  if(/mesenteric|ileal|ileocolic|colic|appendicular|cecal|sigmoid|superior rectal/.test(name))return vein?group('gut>portal splenic>portal portal>liver'):group('abdomen>bowel')
  if(key.endsWith('_pelvis'))return take(vein?'pelvis':'iliac')
  if(key==='veins_thorax'){
    if(/internal jugular/.test(name))return take('neck')
    if(/brachiocephalic/.test(name))return side==='right'?group('rConfluence>svc'):group('lConfluence>svc')
    if(!name||/azygos|phrenic|intercostal/.test(name))return group('svc>ra lConfluence>svc rConfluence>svc ivc>ra')
    return take('shoulder')
  }
  if(key==='arteries_thorax'){
    if(/brachiocephalic/.test(name))return group('arch>brachio')
    if(/bronchial|oesophageal|esophageal/.test(name))return group('distal>abdomen archL>distal')
    if(/intercostal|phrenic/.test(name))return [...group('distal>abdomen archL>distal abdomen>renal'),...take('thorax')]
    return take('thorax')
  }
  if(/\brenal\b/.test(name))return take(vein?'hilum':'renal')
  if(key==='arteries_abdomen'){
    if(/(subcostal|middle suprarenal) artery$/.test(name))return group('distal>abdomen abdomen>renal')
    if(/celiac artery|left gastric artery/.test(name))return group('abdomen>liver abdomen>spleen')
    if(/splenic|gastric|pancreatic|gastro|celiac/.test(name))return group('abdomen>spleen abdomen>liver abdomen>bowel')
    if(hepatic||/hepatic/.test(name))return group('abdomen>liver')
    if(/lumbar|subcostal/.test(name))return group('distal>abdomen abdomen>renal renal>rGonadSupply rGonadSupply>lGonadSupply lGonadSupply>iliac')
    if(/suprarenal|phrenic/.test(name))return [...group('distal>abdomen abdomen>renal abdomen>spleen'),...take('renal')]
    return group('distal>abdomen abdomen>liver abdomen>spleen abdomen>bowel abdomen>renal renal>rGonadSupply rGonadSupply>lGonadSupply lGonadSupply>iliac renal>rKidney renal>lKidney')
  }
  if(key==='veins_abdomen'){
    if(/^(left|right) ascending lumbar vein$/.test(name))return group(side==='left'?'lCava>iliacReturn':'rCava>iliacReturn')
    if(/right gastroepiploic/.test(name))return group('gut>portal')
    if(/left gastroepiploic/.test(name))return group('splenic>portal')
    if(/superior phrenic/.test(name))return group('svc>ra rConfluence>svc lConfluence>svc')
    if(/musculophrenic/.test(name))return take('shoulder')
    if(/hepatovenous segment/.test(name))throw Error('Liver tissue assigned to a vein')
    if(/hepatic vein/.test(name))return group('hepatic>ivc')
    if(/portal/.test(name))return group('portal>liver')
    if(/splenic|gastric|pancreatic|gastro/.test(name))return group('portal>liver splenic>portal gut>portal')
    if(/lumbar|subcostal|azygos/.test(name))return group('iliacReturn>rGonadReturn renalReturn>ivc ivc>ra rGonadReturn>renalReturn svc>ra rCava>iliacReturn lCava>iliacReturn')
    return [...group('iliacReturn>rGonadReturn renalReturn>ivc ivc>ra rGonadReturn>renalReturn'),...take('hilum')]
  }
  throw Error('Missing vascular territory for '+key)
}
