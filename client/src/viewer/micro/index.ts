
import type { WebGLRenderer,WebGLRenderTarget } from 'three'
import type { Frame } from '#player'
import { compartmentView } from './compartments.ts'
import type { SampleSite } from '../molecular/sampling.ts'
import type { VascularModel } from '../flow/routes.ts'
import { hepaticSite } from '../../player/transit.ts'
import type { Transport } from '../../simulation/transport.ts'
import type { Prepare } from '../atlas/prime.ts'
import type { BindingSite } from '../../simulation/sites.ts'
import type { Renal } from '../renal/fit.ts'
import type { Segment } from './sheet.ts'
import type { TissueFrame } from './window.ts'
import type { Observation } from '../../simulation/activity.ts'
import type { Vitals } from '../../simulation/vitals.ts'
import type { Anatomy } from '../atlas/assets.ts'
import { ease } from '../atlas/journey.ts'
import type { Hepatocyte } from '../liver/reticulum.ts'
import { demethylationView } from './reaction.ts'
import { signals,tissueSignal } from '../flow/exchange.ts'
import { barrier } from './barrier.ts'
import { closeup } from '../flow/windows.ts'
import { villusScene } from '../gut/villus.ts'
import { filtrationFlow,productFlow } from '../renal/drainage.ts'
import { renalWindow,type glomerulus } from '../renal/tuft.ts'
import { detail } from '../medicine/camera.ts'
import type { Mount } from './registration.ts'
import { sinusoid } from '../liver/sinusoid.ts'
import { junction } from './junction.ts'
import { channel } from './channel.ts'
import { arteriole } from '../muscle/arteriole.ts'
import { transmembrane } from './transmembrane.ts'
import { artery } from './artery.ts'
import { pocket } from '../molecular/index.ts'
import { cerebralBed,plasmaAxis,plasmaPort } from '../medicine/circuit.ts'
import { plasma } from './plasma.ts'
import { lipoprotein } from './lipoprotein.ts'
import { anchor } from '../pelvis/axis.ts'
import { steroidView } from './steroid.ts'
import { adipose } from './adipose.ts'
import { protonPump } from '../gland/pump.ts'
import { gastric } from '../gland/index.ts'
import { cotransporter } from '../renal/cotransporter.ts'
import { epithelium } from './epithelium.ts'

type Tuft=Awaited<ReturnType<typeof glomerulus>>
type Render=(out:WebGLRenderTarget|null)=>void

function renalSegment(reading:Observation) {
  if(reading.binding?.membrane?.source==='P31639')return 'glucose'
  const effect=reading.medicine?.effect
  if(effect==='glucose'||effect==='diuresis'||effect==='conversion')return effect
  if(reading.filtration?.reabsorption!=null)return 'recovery'
  if(reading.exposure?.spec.areas.includes('tubule'))return 'proximal'
}

export function microscope(renderer:WebGLRenderer) {
  let fold:ReturnType<typeof villusScene>|undefined
  let complex:ReturnType<typeof pocket>|undefined
  let pump:ReturnType<typeof protonPump>|undefined
  let stomach:ReturnType<typeof gastric>|undefined
  let wall:ReturnType<typeof epithelium>|undefined
  let section:ReturnType<typeof barrier>|undefined
  let motor:ReturnType<typeof junction>|undefined
  let receptor:ReturnType<typeof channel>|undefined
  let slice:Hepatocyte|undefined
  let reaction:ReturnType<typeof demethylationView>|undefined
  let liver:ReturnType<typeof sinusoid>|undefined
  let vein:ReturnType<typeof plasma>|undefined
  let localSample:ReturnType<typeof compartmentView>|undefined
  let lipid:ReturnType<typeof lipoprotein>|undefined
  let fat:ReturnType<typeof adipose>|undefined
  let gland:ReturnType<typeof steroidView>|undefined
  let branch:ReturnType<typeof arteriole>|undefined
  let salt:ReturnType<typeof cotransporter>|undefined
  let embedded:ReturnType<typeof transmembrane>|undefined
  let elastic:ReturnType<typeof artery>|undefined

  function release() {
    localSample?.dispose()
    localSample=undefined
    fold?.dispose()
    fold=undefined
    liver?.dispose()
    liver=undefined
    stomach?.dispose()
    stomach=undefined
    pump?.dispose()
    pump=undefined
    branch?.dispose()
    branch=undefined
    embedded?.dispose()
    embedded=undefined
    salt?.dispose()
    salt=undefined
    if(wall?.field){wall.dispose();wall=undefined}
  }
  function corpus(a:Anatomy){
    if(!a.digestive||!a.vessels)throw RangeError('Missing perfused stomach')
    if(stomach?.tract!==a.digestive||stomach.net!==a.vessels){
      stomach?.dispose()
      stomach=gastric(a.digestive,a.vessels)
    }
    return stomach
  }
  function villus(a:Anatomy) {
    if(!a.digestive)throw RangeError('No tissue anchor')
    if(fold?.tract!==a.digestive||fold.tap.vessels!==a.vessels) {
      fold?.dispose()
      fold=villusScene(a.digestive,a.vessels!)
    }
    return fold
  }
  function install(plane:Hepatocyte) {
    slice=plane
    liver?.attach(plane)
  }
  function product(){
    return reaction??=demethylationView()
  }
  function hepatic(a:Anatomy) {
    if(!a.vessels)throw RangeError('No perfusion')
    if(liver?.vessels!==a.vessels){
      liver?.dispose()
      liver=sinusoid(a.vessels)
      if(slice)liver.attach(slice)
    }
    return liver
  }
  function cerebral(a:Anatomy){
    if(!a.capillary)throw RangeError('No capillary bed')
    if(section?.sample!==a.capillary) {
      section?.dispose()
      section=barrier(a.capillary,a)
    }
    return section
  }
  function lining(kind:Segment,site?:TissueFrame){
    if(wall?.kind!==kind||site&&wall.field!==site){
      wall?.dispose()
      wall=epithelium(kind,site)
    }
    return wall
  }
  function molecule(binding:BindingSite){
    if(embedded?.site!==binding){embedded?.dispose();embedded=transmembrane(binding)}
    return embedded
  }
  function ligand(binding:BindingSite){
    if(complex?.site!==binding){complex?.dispose();complex=pocket(binding)}
    return complex
  }
  function stages(a:Anatomy,reading:Observation,renal?:Renal,cortex?:Anatomy) {
    const m=reading.medicine
    const exposure=reading.exposure
    const areas=exposure?.spec.areas
    const binding=m?.binding??reading.binding
    const plan:Prepare[]=[]
    const stage=(build:Prepare[1])=>plan.push(['linear',build])
    if(a.digestive&&(m?.route==='oral'||areas?.includes('absorption')||reading.gut?.absorption!=null||reading.gut?.serving))
      stage(()=>villus(a))
    if(m?.route==='oral'||m?.microscope||areas?.includes('sinusoid'))stage(()=>hepatic(a))
    if(cortex?.capillary&&(areas?.includes('barrier')||m?.targets?.includes('barrier')))stage(()=>cerebral(cortex))
    if(areas?.some(name=>name==='plasma'||name==='leukocyte'||name==='infusion'))stage(()=>vein??=plasma())
    if(m?.effect==='gastric'||areas?.includes('gland')){
      stage(()=>corpus(a))
      stage(()=>lining('gastric',corpus(a).site))
      if(m)stage(()=>pump??=protonPump())
    }
    if(m?.effect==='pressure'||m?.targets?.includes('pressure'))stage(()=>branch??=arteriole())
    if(m?.effect==='block'||m?.targets?.includes('junction'))stage(()=>motor??=junction())
    if(m?.effect==='block')stage(()=>receptor??=channel())
    if(renal){
      const segment=renalSegment(reading)
      const region=renal.sides[1].wall
      if(segment)stage(()=>lining(segment,segment==='diuresis'?region.ascending:region.proximal))
      if(segment==='diuresis')stage(()=>salt??=cotransporter())
    }
    if(binding)stage(()=>binding.membrane?molecule(binding):ligand(binding))
    return plan
  }
  function focus(frame:Frame,a:Anatomy,clock:number,tuft?:Tuft,sample?:Transport,reading?:Observation,cortical?:Anatomy,mount?:Mount,advance?:number):{weight:number,render:Render,under?:Render,structure?:string}|undefined {
    const select=(weight:number,render:Render,under?:Render,structure?:string)=>({weight,render,under,structure})
    const m=reading?.medicine
    const micro=detail(m??reading?.visit)
    const filtration=filtrationFlow(reading)??m
    const products=reading?.exposure?.products
    const conjugates=products&&reading?.colorant?productFlow('l',reading.colorant,products.elimination):undefined
    if(m&&reading&&mount?.resistance){
      const vessel=mount.resistance
      if(!vessel.weight)return
      branch??=arteriole()
      const blood:Render=out=>branch!.draw(renderer,out,mount,vessel,m,reading.vital)
      const target=vessel.molecular
      if(target?.weight&&m.binding){
        const embedded=molecule(m.binding)
        return select(target.weight,out=>embedded.draw(renderer,out,mount,target),blood,m.binding.id)
      }
      return select(vessel.weight,blood)
    }
    if(reading&&mount?.wall){
      const {weight,phase}=mount.wall
      if(mount.gastric!=null){
        const region=corpus(a)
        const level=m?.strength.arterial??0
        const lower:Render=out=>region.draw(renderer,out,clock,level,mount)
        if(!weight)return select(mount.gastric,lower)
        const wall=lining('gastric',mount.wall.site)
        const ph=reading.exposure?.at.ph
        const values=m??(ph==null?undefined:{acid:Math.min(1,10**((1-ph)/2))})
        const membrane:Render=out=>wall.draw(renderer,out,frame,values,phase,clock,mount)
        const target=mount.pump
        if(target?.weight&&m){
          const active=m.at.active/(m.at.active+m.at.inactive)
          pump??=protonPump()
          return select(target.weight,out=>pump!.draw(renderer,out,clock,active,mount,target),membrane)
        }
        return select(weight,membrane,lower)
      }
      const recovery=reading.filtration?.reabsorption
      const kind=renalSegment(reading)
      if(kind){
        const values=kind==='recovery'?{production:reading.filtration!.production/1.11,reabsorption:recovery!/640}:conjugates??m
        const wall=lining(kind,mount.wall.site)
        const render:Render=out=>wall.draw(renderer,out,frame,values,phase,clock,mount)
        const carrier=mount.carrier
        if(carrier?.weight){
          if(carrier.binding){
            const embedded=molecule(carrier.binding)
            return select(carrier.weight,out=>embedded.draw(renderer,out,mount,carrier),render,carrier.binding.id)
          }
          salt??=cotransporter()
          return select(carrier.weight,out=>salt!.draw(renderer,out,mount,carrier,clock),render)
        }
        if(micro?.site==='binding'&&m?.binding&&!m.binding.membrane){
          const complex=ligand(m.binding)
          return select(micro.weight,out=>complex.draw(renderer,out,frame,reading.molecular?.nativePhase??micro.phase,advance),weight===1?render:undefined,m.binding.id)
        }
        return select(weight,render)
      }
    }
    const priorTuft:Render|undefined=tuft&&filtration&&micro?.under==='glomerulus'?
      out=>tuft.draw(renderer,out,frame,filtration,.904,clock):undefined
    if(reading&&micro&&(micro.weight||micro.under)) {
      const {site,weight,phase}=micro
      const binding=m?.binding??reading.binding
      const d=reading.exposure
      let previous:Render|undefined
      if(m&&micro.under==='barrier'&&cortical?.capillary){
        const blood=cerebralBed.read(m)
        const signal={strength:blood.parent,product:blood.product,tissue:0,net:null}
        previous=out=>cerebral(cortical).draw(renderer,out,frame,signal,.65,clock,reading.cortical)
      }
      if(reading.axis){
        const axis=reading.axis
        if(site==='steroid' && axis.matched){
          const kind=axis.kind==='daytime'?'leydig':axis.luteal?'luteal':'follicle'
          if(gland?.kind!==kind){gland?.dispose();gland=steroidView(kind,anchor(frame.body))}
          return select(weight,out=>gland!.draw(renderer,out,frame,phase,reading.vital,axis))
        }
      }
      const source=d??(reading.axis&&{strength:{plasma:reading.axis.level},release:null})
      if(source&&(site==='plasma'||site==='leukocyte'||site==='infusion')){
        vein??=plasma()
        const port=plasmaPort(site,reading.axis)
        const blood=reading.colorant&&port.read(reading.colorant)
        const roll=mount?plasmaAxis(a.vessels!,mount.camera,mount.motion,port):0
        return select(weight,out=>vein!.draw(renderer,out,frame,source,reading.vital,site,phase,blood,roll,reading.molecular))
      }
      if(d){
        if(micro.under&&micro.under!=='islet'){
          const prior=focus(frame,a,clock,tuft,sample,{...reading,visit:{...reading.visit!,locked:true,site:micro.under,
            from:'body',next:site,phase:.887}},cortical,micro.under==='plasma'?mount:undefined)
          previous=prior?.render
        }
        const v=d.strength
        if(site==='lipoprotein'){
          lipid??=lipoprotein()
          return select(weight,out=>lipid!.draw(renderer,out,frame,phase),previous)
        }
        if(site==='adipose'){
          fat??=adipose()
          return select(weight,out=>fat!.draw(renderer,out,frame,d,phase,clock))
        }
        if(site==='sinusoid'&&reading.colorant){
          const field={...reading.colorant,formation:d.formation??0,microscope:!!reading.molecular}
          return select(weight,out=>hepatic(a).draw(renderer,out,frame,field,phase,clock,mount))
        }
        if(site==='gland'){
          const wall=lining('gastric')
          const measure=d.at.ph==null?undefined:{acid:Math.min(1,10**((1-d.at.ph)/2))}
          return select(weight,out=>wall.draw(renderer,out,frame,measure,phase,clock))
        }
        if(site==='tubule'){
          const wall=lining('proximal')
          return select(weight,out=>wall.draw(renderer,out,frame,conjugates,phase,clock))
        }
        if(site==='barrier'&&cortical?.capillary) {
          const blood=reading.colorant&&cerebralBed.read(reading.colorant)
          const signal=tissueSignal(d,blood)
          return select(weight,out=>cerebral(cortical).draw(renderer,out,frame,signal,phase,clock,reading.cortical))
        }
      }
      if(site==='lacteal'&&a.digestive&&reading.gut){
        const field={strength:{absorption:0,lipid:reading.gut.serving?.fat.relative??reading.gut.absorption??0}}
        return select(weight,out=>villus(a).draw(renderer,out,frame,field,phase,clock,mount,reading.gut?.water??0))
      }
      if(site==='absorption'&&a.digestive&&(reading.gut?.absorption!=null||d?.spec.route==='study')){
        const field={strength:{absorption:reading.gut?.absorption??0}}
        return select(weight,out=>villus(a).draw(renderer,out,frame,field,phase,clock,mount,reading.gut?.water??0))
      }
      if(site==='glomerulus'&&tuft&&filtration){
        return select(weight,out=>tuft.draw(renderer,out,frame,filtration,phase,clock))
      }
      if(site==='tubule'&&reading.filtration?.reabsorption!=null){
        const wall=lining('recovery')
        const flow={production:reading.filtration.production/1.11,reabsorption:reading.filtration.reabsorption/640}
        return select(weight,out=>wall.draw(renderer,out,frame,flow,phase,clock),priorTuft)
      }
      if(binding&&site==='binding') {
        const complex=ligand(binding)
        return select(weight,out=>complex.draw(renderer,out,frame,reading.molecular?.nativePhase??phase,advance),previous,binding.id)
      }
      if(site==='pressure'&&reading.colorant&&reading.physiology) {
        const {systolic,diastolic}=reading.physiology.at
        if(systolic!=null&&diastolic!=null) {
          elastic??=artery()
          const field={...reading.colorant,at:{systolic,diastolic}}
          return select(weight,out=>elastic!.draw(renderer,out,frame,field,phase,reading.vital))
        }
      }
    }
    if(m&&reading&&micro&&(micro.weight||priorTuft)) {
      const {site,weight,phase}=micro
      const {effect}=m
      if(site==='sinusoid')return select(weight,out=>hepatic(a).draw(renderer,out,frame,m,phase,clock,mount))
      if(site==='barrier'&&cortical?.capillary){
        const blood=cerebralBed.read(m)
        const signal={strength:blood.parent,product:blood.product,tissue:0,net:null}
        return select(weight,out=>cerebral(cortical).draw(renderer,out,frame,signal,phase,clock,reading.cortical))
      }
      if(site==='junction'){
        motor??=junction()
        return select(weight,out=>motor!.draw(renderer,out,frame,m,phase,clock))
      }
      if(site==='channel'){
        receptor??=channel()
        return select(weight,out=>receptor!.draw(renderer,out,frame,phase))
      }
      if(site==='pressure'){
        elastic??=artery()
        return select(weight,out=>elastic!.draw(renderer,out,frame,m,phase,reading.vital))
      }
      if((site==='tubule'||site==='gland')&&
        (effect==='gastric'||effect==='diuresis'||effect==='glucose'||effect==='conversion')) {
        const wall=lining(effect)
        return select(weight,out=>wall.draw(renderer,out,frame,m,phase,clock),priorTuft)
      }
      if(site==='absorption'&&a.digestive)return select(weight,out=>villus(a).draw(renderer,out,frame,m,phase,clock,mount,reading.gut?.water??0))
    }
    if(!sample)return
    const filter=renalWindow(frame)
    if(filter?.weight&&tuft&&sample.field) return select(filter.weight,out=>tuft.draw(renderer,out,frame,sample,filter.phase,clock))
    const lens=closeup(frame)
    if(!lens?.weight)return
    if(lens.tissue==='liver') {
      const incoming=frame.inspecting&&frame.view==='cyp'&&advance!=null
      const p=incoming ? .409+(lens.phase-.409)*ease(advance,.16,.95):lens.phase
      const blood:Render=out=>hepatic(a).draw(renderer,out,frame,sample,p,clock,mount)
      const active=frame.inspecting||(sample.balance?.formation??sample.rate)>0
      const structure=active&&hepaticSite(p)==='cyp'?sample.enzyme:undefined
      if(!active||sample.reaction!=='N3-demethylation'||p<=.516||p>=.709)return select(lens.weight,blood,undefined,structure)
      const molecule:Render=out=>product().draw(renderer,out,frame,p)
      return select(ease(p,.516,.565)*(1-ease(p,.652,.709)),molecule,blood,structure)
    }
    if(lens.tissue==='gut'&&a.digestive)
      return select(lens.weight,out=>villus(a).draw(renderer,out,frame,sample,lens.phase,clock,mount))
    if(lens.tissue==='barrier'&&cortical?.capillary){
      return select(lens.weight,out=>cerebral(cortical).draw(renderer,out,frame,signals(sample),lens.phase,clock))
    }
  }
  function dispose() {
    release()
    slice?.dispose()
    reaction?.dispose()
    section?.dispose()
    wall?.dispose()
    complex?.dispose()
    vein?.dispose()
    lipid?.dispose()
    gland?.dispose()
    fat?.dispose()
    elastic?.dispose()
    receptor?.dispose()
    motor?.dispose()
  }
  function sampleVolume(out:WebGLRenderTarget|null,frame:Frame,vital:Vitals,angle:number,weight:number,site:SampleSite,net:VascularModel,wall?:TissueFrame){
    if(!frame.volume)throw Error('A sample requires a volume')
    const side=Math.cbrt(frame.volume.fl)
    const span=Math.max(.045,Math.min(2.5,side*1.4))
    if(!site.blood&&site.medium!=='leukocyte'){
      if(site.medium==='cortical'||site.medium==='muscle')throw Error('The registered specimen is already inside the atlas')
      if(localSample?.medium!==site.medium||localSample.net!==net||localSample.wall!==wall){
        localSample?.dispose()
        localSample=compartmentView(site.medium,net,wall)
      }
      return localSample.draw(renderer,out,frame,vital.seconds,weight,span)
    }
    vein??=plasma()
    vein.draw(renderer,out,frame,{strength:{},release:null},vital,site.blood?'plasma':'leukocyte',.46,undefined,angle,undefined,{span,weight})
  }

  return {focus,stages,villus,hepatic,corpus,install,product,cerebral,sampleVolume,release,dispose}
}
