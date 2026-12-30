import { Vector3, type WebGLRenderer, type WebGLRenderTarget } from 'three'
import type { Body, Frame, Player } from '#player'
import { connection } from '../../config.ts'
import type { Transport } from '../../simulation/transport.ts'
import type { Observation } from '../../simulation/activity.ts'
import { liverSection } from '../liver/reticulum.ts'
import type { CellFrame } from '../molecular/compartment.ts'
import { corticalSample } from '../micro/barrier.ts'
import { crossingFocus,crossingPose,landing,samplePose,tissuePose,type Crossing,type RouteFrame } from './relocate.ts'
import { captureLigand,type Projection } from '../molecular/isolation.ts'
import type { Snapshot } from '../molecular/inspection.ts'
import { transitions } from './rejoin.ts'
import { specimenFocus } from '../molecular/solution.ts'
import type { molecularView } from '../molecular/index.ts'
import type { microscope } from '../micro/index.ts'
import { cranial, detail as magnification, medicinePose, neuralPose, weights } from '../medicine/camera.ts'
import { resistanceVisit } from '../muscle/resistance.ts'
import { circuitLight,circuitPose,plasmaAxis,plasmaPose } from '../medicine/circuit.ts'
import { clearanceAt, intestinalPhase,transitAt,plasmaInlet,cellularDepth,pocketDepth } from '../../player/transit.ts'
import { passageLight,organLight,renalLight } from '../flow/course.ts'
import { endocrine,endocrinePose,closeup } from '../endocrine/index.ts'
import { locate } from '../endocrine/fit.ts'
import { cutaneous } from '../skin/index.ts'
import { adiposePose,adiposeView } from '../skin/adipose.ts'
import { surfaceFit,skinPose,windowAtSkin } from '../skin/fit.ts'
import { neuralView,peripheral } from '../neural/index.ts'
import { posture } from '../muscle/joints.ts'
import type { locomotion } from '../muscle/index.ts'
import { muscleSample, muscleWindow, approachMuscle } from '../muscle/lens.ts'
import { aerosolSample } from '../chest/aerosol.ts'
import { breathing, chestPose, airWindow,cellAngle } from '../chest/index.ts'
import { decodeChest, installChest, pulmonaryFrame, pulmonaryPart } from '../chest/fit.ts'
import { alveolus } from '../chest/alveolus.ts'
import { receptorPose } from '../../simulation/sites.ts'
import { receptor } from '../flow/receptor.ts'
import { tracerField } from '../flow/tracer.ts'
import { gestures, type Point } from '../gestures.ts'
import { arteriole } from '../flow/arteriole.ts'
import { ventricles } from '../flow/ventricles.ts'
import { cerebral, cerebralStages, cortexLayer } from '../flow/cerebral.ts'
import { streams } from '../flow/streams.ts'
import { vitals } from '../../simulation/vitals.ts'
import { digestiveScene, reveal } from '../gut/index.ts'
import type { lymphatic } from '../lymph/index.ts'
import { windowAt } from '../pelvis/axis.ts'
import { localPerfusion } from '../pelvis/vessels.ts'
import { localView } from '../pelvis/fit.ts'
import { drainage, filtrationFlow, renalView, urinaryPart } from '../renal/drainage.ts'
import { renalVisit } from '../renal/visit.ts'
import type { glomerulus } from '../renal/tuft.ts'
import { renalWindow } from '../renal/lens.ts'
import { onAtlas,renalSite,sampleSite } from '../molecular/sampling.ts'
import { decodeRenal } from '../renal/fit.ts'
import { cardiacOrigin,respiratoryPose } from '../heart/motion.ts'
import { cardiacScene } from '../heart/index.ts'
import { decodeHeart, epicardium, type Heart } from '../heart/surface.ts'
import { type Anatomy, installMuscles, loadAtlas, packBuffer, transferSize } from './assets.ts'
import { stream } from './stream.ts'
import { orbit, type Navigation } from './camera.ts'
import { resolution } from './resolution.ts'
import { afterFrame, warmup, yieldTask } from './prime.ts'
import { compositor } from './render.ts'
import { cranialExposure, showMuscles } from './layers.ts'
import { cranialExit, tourDepth, depthOf, ease, journey, registerHead, stops, visibleStop } from './journey.ts'
import { withdrawal } from '../flow/descent.ts'
import { guided, passage } from './passage.ts'
import { home, retreat, selectSystem, setView, toDepth, useAtlas, view, type View } from './state.ts'

type ScaleIndex = 0 | 1 | 5
type Preview = Snapshot & { player: Player }
const warming = (id: string) => /^(opening|flow|playback|tour)-/.test(id)
export function createAtlas(renderer: WebGLRenderer, onExplore: () => void) {
  const canvas = renderer.domElement
  const render = compositor(renderer)
  const crossing = passage(renderer)
  const flight = journey()
  let pocket:ReturnType<typeof receptor>|undefined
  const breathingMotion=respiratoryPose()
  const field=tracerField(renderer)
  const blood = streams(render.inner)
  let slides: ReturnType<typeof microscope>
  let molecules: ReturnType<typeof molecularView>
  const travel=transitions()
  function syncReturn(){
    if(view().rejoining!==travel.holding)setView({rejoining:travel.holding})
  }
  const captures=new WeakMap<Snapshot,{width:number,height:number,source?:Projection}>()
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const cache = new Map<string,Anatomy>()
  const required=new Set<string>()
  let reference=new AbortController()
  const pending = new Set<string>(), failed = new Set<string>(), deferred = new Set<string>()
  let active = false, disposed = false
  let body: Body = 'female'
  let elapsed = 0, last = 0, raf = 0, dismiss = 0
  const display=resolution()
  let returnTimer = 0
  function cancelReturn() {
    clearTimeout(returnTimer)
    returnTimer = 0
  }
  let plexus:ReturnType<typeof localPerfusion>|undefined
  let hormonal:ReturnType<typeof endocrine>|undefined
  let cuticle:ReturnType<typeof cutaneous>|undefined
  let locomotor:ReturnType<typeof locomotion>|undefined
  let nerves:ReturnType<typeof peripheral>|undefined
  let respiration:ReturnType<typeof breathing>|undefined
  let sac:ReturnType<typeof alveolus>|undefined
  let observation:Observation|undefined
  let fluid:ReturnType<typeof ventricles>|undefined
  let cortex:ReturnType<typeof cortexLayer>|undefined
  let head:ReturnType<typeof cerebral>|undefined
  let detail: ReturnType<typeof arteriole> | undefined
  let alimentary: ReturnType<typeof digestiveScene> | undefined
  let hepatocyte=false
  let tuft:Awaited<ReturnType<typeof glomerulus>>|undefined
  let lymph:ReturnType<typeof lymphatic>|undefined
  let urine:Awaited<ReturnType<typeof drainage>>|undefined
  let chambers: Heart | undefined
  let pump: ReturnType<typeof cardiacScene> | undefined
  let tracer: Transport | undefined
  let primed:Anatomy|undefined
  let opened:Anatomy|undefined
  let circulated:Anatomy|undefined
  let staged:{atlas:Anatomy,run:Frame['run']}|undefined
  let film: Frame | undefined
  let forecast:Preview|undefined
  let player:Player|undefined
  let openingSpeed: number | undefined
  let activePlace:string|undefined
  let returning = false
  const portraits = new Map<ScaleIndex,View>()
  const initialized = new Map<ScaleIndex,string>()

  function schedule() {
    if (active && !raf && !disposed && !document.hidden) raf = requestAnimationFrame(draw)
  }
  function get(n: ScaleIndex) {
    if (n === 0) return cache.get('anatomy-'+body) ?? cache.get('overview-'+body)
    return cache.get(stops[n])
  }
  function buffering() {
    for(const id of required)if(pending.has(id))return true
    return false
  }
  function needed(id: string) {
    if (required.has(id)) return true
    if (id==='chambers') return view().focus==='heart' || film?.view==='blood'
    return id === 'overview-'+body || id==='brain' && Math.max(flight.position,flight.goal)>=1 ||
      id==='cortical' && Math.max(flight.position,flight.goal)>=5
  }
  function cerebralBed(a:Anatomy,brain:Anatomy,cortex?:Anatomy){
    if(!head||head.network!==a.vessels||head.sampled!==cortex?.capillary){
      head?.dispose()
      head=cerebral(a,brain,cortex?.capillary,cortex?.cortex?.volume)
    }
    return head
  }
  async function request(id: string,guess?:Snapshot,needs=required) {
    const scene=guess?.frame??film
    const reading=guess?guess.observation:observation
    if (deferred.has(id) && (guess || !needed(id))) return
    if(warming(id)&&(!scene||!get(0)||Array.from(needs).some(key=>pending.has(key)||failed.has(key))))return
    if(id.startsWith('opening-') && opened===get(0))return
    if(id.startsWith('flow-') && (!chambers || !respiration || circulated===get(0)))return
    if(id.startsWith('playback-')&&(!reading||staged?.run===scene?.run&&staged?.atlas===get(0)))return
    if(id.startsWith('tour-')&&(!get(1)||!get(5)||!cache.has('anatomy-'+body)||primed===get(0)))return
    if(id.startsWith('anatomy-')&&!get(0))return
    if (id === 'optics' && slides) return
    if(id==='hepatocyte'&&(hepatocyte || !slides))return
    if(id==='glomerulus' && tuft) return
    if(id.startsWith('layers-') && cache.get(id.slice(7))?.muscles !== false)return
    if(id.startsWith('muscle-') && (locomotor || !get(0)?.muscles))return
    if(id.startsWith('chest-') && (respiration || !get(0))) return
    if(id.startsWith('lymph-') && (lymph || !get(0)?.digestive))return
    if(id.startsWith('renal-') && (urine || !get(0))) return
    if (cache.has(id) || pending.has(id) || failed.has(id) || (id==='chambers' && chambers)) return
    pending.add(id)
    const owner=id.includes('-')?reference.signal:undefined
    const stale=()=>disposed||!!owner?.aborted
    const background = () => !!film?.playing && !buffering() && !needed(id)
    const pause = () => background() ? afterFrame() : yieldTask()
    try {
      if (id === 'optics') {
        const [tissue, chemistry] = await Promise.all([import('../micro/index.ts'), import('../molecular/index.ts')])
        if (stale()) return
        slides = tissue.microscope(renderer)
        molecules = chemistry.molecularView()
        return
      }
      if (id.startsWith('opening-')) {
        const a = get(0)!
        const valid = () => !stale() && active && (film ?? forecast?.frame)?.run === scene!.run && get(0) === a
        if (await warmup(renderer,cameras[0].camera,valid,[
          ['both',()=>slides.villus(a)],
          ['display',()=>digest(a)],
          ['display',()=>({scene:digest(a).surface})],
          ['linear',()=>slides.hepatic(a).prepare((guess?.tracer??tracer)?.enzyme)],
          ['linear',slides.product],
          ['linear',()=>tuft],
          ['linear',()=>({scene:render.panel})],
          ['display',crossing.prepare],
        ])) opened = a
        return
      }
      if (id.startsWith('flow-')) {
        const a = get(0)!
        const valid = () => !stale() && active && (film ?? forecast?.frame)?.run === scene!.run && get(0) === a
        if (await warmup(renderer,cameras[0].camera,valid,[
          ['both',()=>respiration],
          ['display',()=>respiration&&{scene:respiration.detail()}],
          ['display',()=>heart(a)],
          ['linear',()=>pump?.wall&&{scene:pump.wall}],
          ['linear',()=>a.vessels?.fluid.material===blood.material?{scene:a.vessels.fluid}:undefined],
        ],background)) circulated = a
        return
      }
      if (id.startsWith('layers-')) {
        const atlas = cache.get(id.slice(7))!
        const bytes = await packBuffer(id, owner, atlas)
        if (!stale()) await installMuscles(atlas, bytes, owner)
        return
      }
      if(id.startsWith('playback-')&&reading){
        const a=get(0)!,run=scene!.run
        const valid=()=>!stale()&&active&&(film??forecast?.frame)?.run===run&&get(0)===a
        const urinary=needs.has('renal-'+body),filter=needs.has('glomerulus')
        const brain=reading.exposure?.spec.areas.includes('brain')||reading.medicine?.targets?.includes('barrier')?get(1):undefined
        const gut=reading.gut||reading.medicine?.route==='oral'
        const air=airWindow(reading)||reading.medicine?.effect==='aerosol'||reading.exposure?.spec.areas.includes('alveolus')
        const complete=await warmup(renderer,cameras[0].camera,valid,[
          ['both',()=>brain&&{scene:cerebralBed(a,brain,get(5)).scene,camera:cameras[1].camera}],
          ['display',()=>respiration],
          ['display',()=>respiration&&{scene:respiration.detail()}],
          ['display',()=>reading.mode==='effort'?locomotor:undefined],
          ['display',()=>reading.mode==='effort'?locomotor?.detail():undefined],
          ['display',()=>urinary?urine:undefined],
          ['display',()=>urinary?(plexus??=localPerfusion(body,render.inner)):undefined],
          ['both',()=>filter?tuft:undefined],
          ['display',()=>{
            if(!air||!respiration)return
            sac??=alveolus()
            sac.attach(respiration.chest.sides[1])
            return sac
          }],
          ['display',()=>chambers&&(reading.medicine||reading.visit)?heart(a):undefined],
          ['linear',()=>pump?.wall&&{scene:pump.wall}],
          ['display',()=>gut&&a.digestive?digest(a):undefined],
          ['display',()=>gut&&alimentary?{scene:alimentary.surface}:undefined],
          ['linear',()=>{
            const thigh=reading.surface?.kind==='injection'||reading.exposure?.spec.areas.includes('adipose')
            if(thigh||reading.surface)return skinLayer(a,!!thigh)
          }],
          ...slides.stages(a,reading,urine?.renal,get(5)),
          ...molecules.stages(reading.molecular),
          ['linear',()=>({scene:render.panel})],
          ['display',crossing.prepare],
        ])
        if(complete)staged={atlas:a,run}
        return
      }
      if(id.startsWith('tour-')) {
        const a=get(0)!,brain=get(1)!,cortex=get(5)!
        const valid=()=>!stale()&&active&&(film??forecast?.frame)?.run===scene!.run&&get(0)===a
        const stages = cerebralStages(a, brain, cortex.capillary, cortex.cortex?.volume)
        while (head?.network !== a.vessels || head?.sampled !== cortex.capillary) {
          if (!valid()) return
          const step = stages.next()
          if (step.done) {
            head?.dispose()
            head = step.value
            break
          }
          await pause()
        }
        const complete=await warmup(renderer,cameras[0].camera,valid,[
          ['linear',()=>slides.cerebral(cortex)],
          ['linear',()=>pocket??=receptor(renderer)],
          ['both',()=>{
            const bed=cerebralBed(a,brain,cortex)
            detail?.mount(bed,cortex.cortex)
            return {scene:bed.scene,camera:cameras[1].camera}
          }],
          ['both',()=>detail],
          ['both',()=>detail?.optics.prepare(renderer)],
        ],background)
        if(complete)primed=a
        return
      }
      if(id.startsWith('muscle-')) {
        const [buffer, { decodeMuscle, locomotion }] = await Promise.all([packBuffer(id,owner), import('../muscle/index.ts')])
        if(stale() || !get(0))return
        const model=await decodeMuscle(buffer,get(0)!)
        if(stale())return model.dispose()
        locomotor=locomotion(model)
        return
      }
      if(id.startsWith('chest-')) {
        const buffer=await packBuffer(id,owner)
        if(stale() || !get(0)) return
        const a=get(0)!
        const model=await decodeChest(buffer,a)
        if(stale()) return model.dispose()
        for(const atlas of cache.values()) if(atlas.scale==='body') installChest(atlas,model)
        respiration=breathing(model,a)
        return
      }
      if(id==='hepatocyte') {
        const model=await liverSection(await packBuffer(id))
        if(disposed)return model.dispose()
        slides.install(model)
        hepatocyte=true
        return
      }
      if(id==='glomerulus') {
        const [buffer, { glomerulus }] = await Promise.all([packBuffer(id), import('../renal/tuft.ts')])
        if (disposed) return
        const model=await glomerulus(buffer)
        if(disposed) return model.dispose()
        tuft=model
        urine?.fit(model)
        return
      }
      if(id.startsWith('lymph-')) {
        const [buffer, { decodeNode, lymphatic }] = await Promise.all([packBuffer(id,owner), import('../lymph/index.ts')])
        if(stale()||!get(0)?.digestive)return
        const model=await decodeNode(buffer,get(0)!)
        if(stale())return model.dispose()
        lymph=lymphatic(model,breathingMotion)
        return
      }
      if(id.startsWith('renal-')) {
        const a=get(0)!
        const [buffer,scan]=await Promise.all([packBuffer(id,owner),packBuffer('kidney')])
        if(stale()) return
        const model=await decodeRenal(buffer,a.parts,a.vessels!,pause)
        if (background()) await afterFrame()
        if(stale()) return model.dispose()
        const drainageModel = await drainage(model,breathingMotion,scan,pause)
        if (tuft && background()) await afterFrame()
        if (stale()) return drainageModel.dispose()
        if (tuft) drainageModel.fit(tuft)
        urine = drainageModel
        return
      }
      if(id==='chambers') {
        const [source,wall]=await Promise.all([
          packBuffer(id),
          packBuffer('myocardium').then(epicardium).catch(e=>{console.warn('Detailed muscle wall unavailable',e);return undefined}),
        ])
        const decoded=await decodeHeart(source,wall,pause)
        if(disposed) return decoded.dispose()
        chambers=decoded
        return
      }
      const found = await loadAtlas(id,id.startsWith('anatomy-')?get(0):undefined,owner)
      if(stale())return found.dispose()
      cache.set(id,found)
      if(found.scale==='body') {
        if(respiration) installChest(found,respiration.chest)
      }
      if (active && id==='overview-'+body) setView({ loading:false, error:'' })
    } catch (error) {
      if(stale())return
      if (!needed(id)) {
        deferred.add(id)
        if (guess && forecast === guess) forecast = undefined
        return
      }
      failed.add(id)
      if (active && needed(id)) setView({loading:false,error:'Could not load this anatomy. Retry'})
      console.warn('Anatomy unavailable',id,error)
    } finally {
      if(!stale())pending.delete(id)
      if(active&&!stale()){
        if(film)prepare(observation?0:5)
        else {
          prepare(depthOf(view()))
          if(forecast)prepare(0,forecast)
        }
      }
      schedule()
    }
  }
  function heart(a:Anatomy){
    if(pump&&pump.network!==a.vessels){pump.dispose();pump=undefined}
    return pump??=cardiacScene(chambers!,a.vessels!)
  }
  function digest(a:Anatomy){
    if(alimentary?.tract!==a.digestive){
      alimentary?.dispose()
      alimentary=digestiveScene(a.digestive!,breathingMotion,a.vessels!)
    }
    return alimentary!
  }
  function skinLayer(a:Anatomy,thigh:boolean){
    if(cuticle?.site.id!==a.id||cuticle.site.thigh!==thigh){
      cuticle?.dispose()
      cuticle=cutaneous(surfaceFit(a,thigh))
    }
    return cuticle
  }
  function ready(n: number) {
    if (!get(0)) return false
    if (n===1) return !!get(1)
    if (n===5) return !!get(5) && !!slides
    return true
  }
  function anticipate(shot?:Preview){
    forecast=active&&!film&&shot?.frame.body===body?shot:undefined
    if(forecast)prepare(0,forecast)
  }
  function prepare(target: number,guess?:Preview) {
    const needs=guess?new Set<string>():required
    const subject=guess?.frame??film
    const reading=guess?guess.observation:observation
    needs.clear()
    function include(id:string){
      if(needs.has(id))return
      needs.add(id)
      void request(id,guess,needs)
    }
    include('overview-'+body)
    if (subject || target >= 2) include('optics')
    const atlas = get(0)
    if (!subject && atlas && !atlas.muscles && showMuscles(atlas, view())) include('layers-' + atlas.id)
    const m=reading?.medicine
    const areas=reading?.exposure?.spec.areas
    const guided=subject&&!reading
    const inspecting = !subject && (view().focus || view().system === 'nerves' || view().head)
    if(target>0||inspecting||guided||m||areas||reading?.mode==='effort'||reading?.gut||reading?.axis)include('anatomy-'+body)
    if(!subject && view().focus==='heart')include('chambers')
    if(!subject && pulmonaryPart(view().focus))include('chest-'+body)
    if(!subject && (target>0||view().focus==='pituitary'))include('brain')
    if(!subject && target>=2)include('cortical')
    const field=subject&&(subject.volume??subject.via)
    const site=field&&sampleSite({frame:subject!,observation:reading},field.key)
    const current = guess?.player ?? player
    let ahead: string[] = []
    if (subject && current) {
      const network = connection()
      if (!guess && subject.playing && subject.film === 0) {
        openingSpeed ??= network.bytesPerSecond
        network.bytesPerSecond = openingSpeed
      }
      const plan = stream(current, subject, reading, network, transferSize, !!guess)
      plan.now.forEach(include)
      plan.prepare.forEach(include)
      ahead = plan.ahead
      if ((guided && tourDepth(subject) > 0) || cranial(reading) > 0) {
        include('brain')
        if (plan.candidates.has('cortical')) include('cortical')
      }
      if (site && !site.blood && site.medium === 'cortical') { include('brain'); include('cortical') }
      if (site && !site.blood && site.medium === 'hepatic') include('hepatocyte')
      if ((site && !site.blood && site.medium === 'muscle') || muscleWindow(reading)?.weight) include('muscle-' + body)
    }
    if (site?.organ.startsWith('kidney_') || urinaryPart(view().focus) || m?.site === 'kidney' || m?.site === 'bladder') include('renal-' + body)
    if (atlas && !atlas.muscles && needs.has('muscle-' + body) &&
        (!needs.has('anatomy-' + body) || atlas.id === 'anatomy-' + body)) include('layers-' + atlas.id)
    if ((guided || target>=2 && (target<5 || !flight.direct)) && !detail) detail = arteriole(renderer,() =>
      active && !film && !flight.moving && flight.position>=2 && flight.position<=4 && Number.isInteger(flight.position),schedule,nav)
    if(guided&&!subject.run.track&&subject.run.field){
      include('opening-'+body)
      if (needs.has('chambers') && needs.has('chest-' + body)) include('flow-' + body)
      else if (chambers && respiration) void request('flow-' + body, guess, needs)
      if (needs.has('cortical')) include('tour-'+body)
      else if (get(1) && get(5)) void request('tour-'+body,guess,needs)
    }
    if(subject&&reading)include('playback-'+body)
    if (atlas && ahead.length && !Array.from(needs).some(id => !warming(id) && (pending.has(id) || failed.has(id)))) {
      for (const id of ahead) {
        if (pending.size >= 2 && Array.from(pending).filter(key => !warming(key)).length >= 2) break
        if (id === 'muscle-' + body && !atlas.muscles) void request('layers-' + atlas.id, guess, needs)
        else void request(id, guess, needs)
      }
    }
    if(guess)return
    const missing = Array.from(failed).some(needed)
    const loading = !missing && (!atlas || needs.has('layers-' + atlas.id) && !film)
    if (view().loading !== loading) setView({ loading })
    if(film && buffering() && !view().buffering)setView({buffering:true})
    if (missing && !view().error) setView({loading:false,error:'Could not load this anatomy. Retry'})
  }
  const nav: Navigation = {
    manual() {
      onExplore()
      if (view().roundTrip) {
        cancelReturn()
        setView({roundTrip:false})
      }
    },
    hint(p,label) {
      if (!p || !active) {
        if (view().hint) setView({hint:null})
        return
      }
      if (!label) return
      clearTimeout(dismiss)
      setView({hint:{text:label,x:p.x+canvas.clientWidth/2,y:p.y+canvas.clientHeight/2}})
      dismiss = window.setTimeout(() => setView({hint:null}),2800)
    },
  }
  function controls(n: ScaleIndex) {
    return orbit(canvas,() => active && !film && !flight.moving && flight.position===n ? get(n) ?? null : null,
      schedule,n===0 ? blood : undefined,nav)
  }
  const cameras = { 0:controls(0), 1:controls(1), 5:controls(5) }
  let pendingZoom: { factor:number, point?:Point } | undefined
  function interrupt() {
    nav.manual()
    toDepth(stops.indexOf(visibleStop(flight.position,flight.direct)))
  }
  function magnify(factor:number, point?:Point) {
    if (view().roundTrip) interrupt()
    const next = (pendingZoom?.factor ?? 1)*factor
    pendingZoom = { factor:Math.max(.25,Math.min(8,next)), point }
    schedule()
  }
  const detach = gestures(canvas,{
    active: () => active && !film && (flight.moving || !Number.isInteger(flight.position)),
    pan:interrupt, rotate:interrupt, pick:interrupt, reset() { nav.manual(); selectSystem('all') },
    focus(p) { magnify(2,p) },
    zoom:magnify,
    key(k) { if (k!=='Escape') return false; retreat(); return true },
  })
  function navigate() {
    cancelReturn()
    const s = view()
    const end = depthOf(s)
    if (end===0 || end===1 || end===5) portraits.set(end,s)
    pendingZoom=undefined
    flight.aim(end,!s.roundTrip)
    prepare(end)
    if (s.hint) setView({hint:null})
    schedule()
  }
  const unsubscribe = useAtlas.subscribe((s,prev) => {
    if (!active) return
    if(film) {
      if(s.revision!==prev.revision && prev.error) {
        failed.clear()
        setView({error:'',loading:!get(0)})
        prepare(observation?0:5)
        schedule()
      }
      return
    }
    if (s.surface !== prev.surface || s.opacity !== prev.opacity || s.depth !== prev.depth) onExplore()
    if (s.revision !== prev.revision) {
      if (prev.error) {
        failed.clear()
        setView({error:'',loading:!get(0)})
      } else onExplore()
      navigate()
    } else schedule()
  })

  function draw(time: number) {
    raf = 0
    if (!film && view().loading) return
    if (film && (buffering() || view().error)) return
    const path=travel.sample(time,reduced.matches)
    if(!path){
      delete canvas.dataset.magnifying
      const frame=film&&travel.recenter(film,time)
      syncReturn()
      if(travel.holding)schedule()
      return renderFrame(time,{frame,tracer,observation})
    }
    if(!active||document.hidden||!get(0)||!canvas.clientWidth||!canvas.clientHeight)return
    const {base,host,arrived,target,entering,position,weight,immersion}=path
    const {stage,shot}=target
    const {frame}=shot
    const paint=(s:Snapshot,advance?:number,arrive?:Crossing)=>renderFrame(time,s,{advance,arrive})
    const {crossing:macro,leaving,depart}=path
    const source=()=>renderFrame(time,base,{depart})
    const follow=()=>{
      if(!macro)return source()
      const {shot:s}=macro.route
      const frame=host&&!macro.route.end&&arrived?{...s.frame,pose:{...s.frame.pose,zoom:1+1.34*arrived}}:s.frame
      crossing.move(source,()=>renderFrame(time,{...s,frame},{macro}),macro.weight)
    }
    function fluidView(){
      if(!macro)return follow()
      const subject=leaving?base:shot
      const {frame}=subject
      const site=leaving?.site??macro.route.destination
      const weight=leaving?.arrived??arrived
      const dive=leaving?.immersion??immersion
      if(!weight||!site||!frame.volume||dive==null||onAtlas(site))return follow()
      const a=get(0)!,net=a.vessels!
      const vital=subject.observation?.vital??vitals(subject.tracer?.motion??frame.minutes*60)
      breathingMotion.update(net,vital.lung.breath)
      const aspect=canvas.clientWidth/canvas.clientHeight
      const pose=samplePose(a,aspect,site,breathingMotion)
      const roll=pose?plasmaAxis(net,crossing.place(a,pose,0,aspect,false,pose.center),breathingMotion,pose.port):0
      crossing.mix(follow,out=>slides.sampleVolume(out,frame,vital,roll,dive,site,net,renalSite(site,urine?.renal)?.wall),weight,true,true)
    }
    function solution(frame:Frame,progress:number,out:WebGLRenderTarget|null){
      const zoom=frame.pose.zoom*.143**(1-ease(progress,0,.845))
      molecules.solution.show(renderer,{...frame,pose:{...frame.pose,zoom}},out)
    }
    function drawBase(){
      if(leaving)return crossing.mix(fluidView,out=>solution(base.frame,leaving.position,out),leaving.weight,true,true)
      if(macro?.route.local&&frame.volume&&immersion!=null){
        const fluid={fl:frame.volume.fl,weight:immersion}
        return renderFrame(time,base,{depart,fluid})
      }
      if(host)return crossing.move(follow,()=>paint(host),arrived)
      fluidView()
    }
    function drawDetail(out:WebGLRenderTarget|null){
      if(stage){
        const model=molecules.prepare(stage)
        model.draw(renderer,out,frame,{phase:stage.camera,approach:position,host:stage.host,local:stage.local})
      }else solution(frame,position,out)
    }
    try{
      const contact=path.contact
      if(contact&&stage){
        const model=molecules.prepare(stage)
        const adjust=(out:WebGLRenderTarget|null,original:boolean)=>model.draw(renderer,out,frame,
          {phase:stage.camera,local:stage.local,host:stage.host},
          {frame:base.frame,phase:contact.camera,local:contact.local,progress:position,original})
        crossing.mix(()=>adjust(null,true),out=>adjust(out,false),weight,true)
      }else if(path.pair==='extract'&&frame.solute){
        const {model}=frame.solute
        const {clientWidth:width,clientHeight:height}=canvas
        const capture=()=>captures.set(base,{width,height,source:captureLigand(renderer,model,drawBase)})
        const saved=captures.get(base)
        if(weight===1&&(saved?.width!==width||saved.height!==height))capture()
        crossing.mix(capture,out=>{
          const source=captures.get(base)?.source
          molecules.solution.show(renderer,frame,out,undefined,source&&{source,progress:position})
        },weight,true)
      }else if(path.pair){
        const lens=molecules.solution
        const step=path.pair==='isolate'?specimenFocus(base.frame,frame,position):undefined
        crossing.mix(()=>lens.show(renderer,base.frame,null,step),out=>lens.show(renderer,frame,out,step),weight,true)
      }else if(stage||target.sample)crossing.mix(drawBase,drawDetail,weight,true,true)
      else crossing.move(drawBase,()=>paint(shot,position,host?undefined:macro?.route),weight)
      canvas.dataset.magnifying=entering?'in':'out'
      if(path.pair&&!entering)canvas.dataset.molecule=base.frame.volume?.name??frame.solute?.model.deposit?.source??''
      else if(entering)canvas.dataset.molecule=target.name
      schedule()
    }catch(error){
      travel.cancel()
      syncReturn()
      console.warn('Unable to animate inspection',error)
      schedule()
    }
  }

  type Movement={advance?:number,macro?:RouteFrame,arrive?:Crossing,depart?:number,fluid?:{fl:number,weight:number}}
  function renderFrame(time:number,{frame:film,tracer,observation}:Partial<Snapshot>,movement?:Movement) {
    const {advance,macro,arrive,depart,fluid:localFluid}=movement??{}
    const w = canvas.clientWidth, h = canvas.clientHeight
    if (!active || !w || !h || document.hidden || !get(0)) return
    const dt = last ? Math.min(.12,(time-last)/1000) : 1/60
    last = time
    const state = view()
    const initial=observation?.molecular
    const molecular=initial&&depart!=null?{
      ...initial,weight:initial.weight*ease(depart,.135,.444),hostZoom:initial.hostZoom**ease(depart,0,.43),
      camera:initial.camera*ease(depart,.444,.99),
    }:initial
    if(molecular!==initial&&observation)observation={...observation,molecular}
    const anchored=film?.pose.atomic||film?.view==='binding'||film?.view==='carrier'||film?.view==='receptor'||film?.view==='adenosine'
    const zoom=advance!=null&&!anchored ? .375**(1-ease(advance,.08,.935)):
      reduced.matches?1:molecular?.hostZoom??1
    const auto=film&&zoom!==1&&(!molecular||molecular.weight<1)?{...film,pose:{...film.pose,zoom:film.pose.zoom*zoom}}:film
    const med=observation?.medicine
    const sampleField=macro?.tissue
    const samplingFat=sampleField&&!sampleField.site.blood&&sampleField.site.medium==='adipose'?sampleField.focus:undefined
    const skin=adiposeView(observation,samplingFat)
    const dermal=skin&&windowAtSkin(skin)
    if(skin&&dermal&&(dermal.weight>0||observation?.visit?.from==='skin')&&get(0)) {
      skinLayer(get(0)!,skin.kind==='injection'||skin.kind==='adipose')
    }
    const action=med??observation?.visit
    const transfer=auto?.view==='liver'&&!auto.inspecting&&tracer?.field?clearanceAt(auto.progress):undefined
    const sampleEntry=action&&observation?.exposure?plasmaInlet(action):undefined
    const vascular=action&&!observation?.axis?transitAt(action,observation?.exposure?.spec.route):transfer?.path
    const dye=tracer?{levels:tracer.levels,products:tracer.field?.products}:med??observation?.colorant
    const tissue=action && weights(action,med?.binding??observation?.binding)
    const lensAction=action&&!action.locked&&magnification(action)
    const fold=lensAction&&(lensAction.site==='absorption'||lensAction.site==='lacteal')?lensAction:undefined
    const liverFlow=action?.site==='sinusoid'&&!action.locked&&dye?
      med??{...dye,formation:observation?.exposure?.formation??0,microscope:!!observation?.molecular}:undefined
    const gland=observation?.hormone
    const hormone=closeup(action,molecular?.host===action?.site?zoom:1)
    const air=aerosolSample(observation)
    const nutrients=observation?.gut?.serving
    const areas=observation?.exposure?.spec.areas
    const fat=nutrients?.fat.relative??(areas?.includes('lymph')?observation?.gut?.absorption:undefined)
    const renalFocus=renalSite(sampleField?.site,urine?.renal)
    const samplingMuscle=sampleField&&!sampleField.site.blood&&sampleField.site.medium==='muscle'?sampleField:undefined
    if(gland&&get(0)&&(hormonal?.region.id!==get(0)!.id||hormonal.region.organ!==gland.organ)) {
      hormonal?.dispose()
      hormonal=endocrine(locate(get(0)!,gland.organ),breathingMotion)
    }
    if (auto) {
      const maximum=macro&&ready(1)?ready(5)?5:1:0
      const target = macro?Math.min(macro.depth,maximum):action?cranial(observation):tourDepth(auto)
      const n = reduced.matches ? Math.round(target) : target
      if (returning) {
        flight.aim(n)
        flight.advance(dt,ready,reduced.matches)
        returning = flight.moving
      } else if (ready(Math.floor(n)) && ready(Math.ceil(n))) flight.seek(n)
      else if(action&&n>0&&ready(0))flight.seek(0)
    } else if (flight.moving) flight.advance(dt,ready,reduced.matches)
    const depth = flight.position
    if (!auto && !flight.moving && pendingZoom) {
      const { factor,point } = pendingZoom
      pendingZoom = undefined
      const local = depth===0 || depth===1 || depth===5 ? cameras[depth] : detail
      local?.zoom(factor,point)
    }
    if (!auto && state.roundTrip && !flight.moving && depth===0) setView({roundTrip:false})
    if (!auto && state.roundTrip && !flight.moving && depth===5 && !returnTimer) {
      returnTimer = window.setTimeout(() => {
        returnTimer = 0
        if (active && !film && view().roundTrip) setView(s=>({ ...home,roundTrip:true,revision:s.revision+1 }))
      },1400)
    }
    const direct = (macro!=null || !auto && flight.direct) && depth>1 && depth<5
    const between = direct || !Number.isInteger(depth)
    const displayed = visibleStop(depth,direct)
    const traveling = !!auto?.playing && between || flight.moving
    if (state.movingCamera !== traveling || state.displayed!==displayed) setView({movingCamera:traveling,displayed})
    const animate = !auto && !tracer && !observation && state.moving && (depth===0 || depth>1 && (depth<5||!state.focus))
    if (animate) elapsed += dt
    const clock = observation?.vital.seconds ?? (reduced.matches ? 0 : tracer?.motion ?? (auto ? auto.minutes*60 : elapsed))
    const physiology=observation?.vital??vitals(clock)
    breathingMotion.update(get(0)?.vessels,physiology.lung.breath)
    const stance=posture(body,observation?.vital.stride)
    const recruitment=samplingMuscle?ease(samplingMuscle.focus,0,.31):tissue?.muscle
    const effort=auto && (recruitment?{weight:recruitment,arm:false,phase:-.61,knee:0}:muscleWindow(observation))
    const ratio=display.ratio(w,h,devicePixelRatio,dt,!!auto?.playing,animate,traveling)
    if(canvas.width!==Math.floor(w*ratio)||canvas.height!==Math.floor(h*ratio)||renderer.getPixelRatio()!==ratio)
      renderer.setDrawingBufferSize(w,h,ratio)
    let animating = false
    const specimen=auto?.solute??auto?.volume
    if(auto&&specimen){
      try {
        molecules.solution.show(renderer,auto)
        canvas.dataset.molecule=specimen.name
        canvas.dataset.depth=depth.toFixed(4)
        canvas.dataset.scale=displayed
        if(state.buffering&&!buffering()&&!state.error)setView({buffering:false})
      } catch(error) {
        console.warn('Molecular sample failed',error)
        setView({error:'Unable to draw this view. Retry'})
      }
      return
    }
    if(!movement)molecules?.solution.release()
    if(pump && pump.network!==get(0)?.vessels){
      pump.dispose()
      pump=undefined
    }
    if(auto&&(auto.view==='blood'||vascular)&&!auto.inspecting&&get(0)&&chambers){
      heart(get(0)!).align(physiology)
    }
    let tracked:ReturnType<ReturnType<typeof alveolus>['track']>|undefined
    function sample(n: ScaleIndex) {
      const a = get(n)!
      const control = cameras[n]
      const initial: View = { ...state,...home,system:state.system,scale:n===0?'body':n===1?'brain':'cortical' }
      const current = auto ? { ...initial,system:'all' as const }
        : depthOf(state)===n ? state : portraits.get(n) ?? initial
      const key = [body,current.focus,current.system,current.whole,!!auto].join('/')
      if (initialized.get(n)!==key) {
        control.reset(!initialized.has(n) || (traveling && !returning) || reduced.matches,a,current)
        initialized.set(n,key)
      }
      const frame = control.step(a,reduced.matches?1:1-Math.exp(-Math.max(dt,.016)*12),promptSpace,current)
      animating ||= frame.unsettled
      if (n===0 && (current.focus || current.system==='nerves' || frame.zoom>1.55)) void request('anatomy-'+body)
      if (!auto && n===0 && frame.zoom>1.8 && current.head) void request('brain')
      if (!auto && n===1 && !connection().limited) void request('cortical')
      if(n===0 && urinaryPart(current.focus)) void request('renal-'+body)
      if(!auto && n===0 && !respiration && (pulmonaryPart(current.focus) || frame.zoom>1.8 || !connection().limited)) void request('chest-'+body)
      if(macro&&n===0){
        const base=crossingPose(a,frame.framing,w/h,macro.route,macro.t,stance,breathingMotion)
        if(skin?.kind==='adipose'&&cuticle){
          const pose=adiposePose(base,w/h,cuticle.site,cuticle.field,skin.phase,macro.immersion)
          return {a,current,frame,pose}
        }
        const pose=samplingMuscle&&locomotor&&observation?
          muscleSample(base,w/h,locomotor.select(false),observation,samplingMuscle.focus,macro.immersion,stance):
          tissuePose(a,base,macro,w/h,breathingMotion,urine?.renal,respiration?.chest)
        return {a,current,frame,pose}
      }
      if(macro&&n===5&&auto){
        const base=guided(a,frame.framing,{...auto,view:'surface'},w/h)
        const site=macro.site
        const pose=site&&!site.blood&&site.medium==='cortical'?corticalSample(base,w/h,macro.immersion,a.capillary?.routes[0]):base
        return {a,current,frame,pose}
      }
      const magnify=auto && airWindow(observation)
      if(magnify && magnify.phase>-.45 && respiration){
        sac??=alveolus()
        sac.attach(respiration.chest.sides[1])
      }
      if(n===0&&sac&&molecular?.host==='alveolus'&&magnify&&magnify.weight>0&&!reduced.matches){
        const progress=.68*ease(magnify.phase,-.08,1.08)+.32*molecular.transit
        tracked=sac.track(progress)
      }
      const focus=tracked&&sac?sac.focal.clone().lerp(tracked.position,ease(zoom,1,3.35)):sac?.focal
      const delivery=tracer
      const hepatic=n===0&&delivery&&auto?.view==='liver'&&!auto.inspecting?
        (base:typeof frame.framing)=>slides.hepatic(a).guided(base,auto,delivery,w/h,transfer?.hepatic):undefined
      let pose = auto && action && n===0 ? medicinePose(a,frame.framing,w/h,action,urine?.renal,locomotor?.select(false).site,respiration?.chest,observation,focus,hormonal?.region.site,lymph?.node,skin?cuticle?.site.venous.p:undefined)
        : auto && observation && n===0 ? chestPose(a,frame.framing,w/h,observation,respiration?.chest,focus)
        : auto ? guided(a,frame.framing,auto,w/h,urine?.renal,{vital:physiology,heart:pump},!!tuft,hepatic) : frame.framing
      if(tracked&&respiration&&n===0){
        const frame=pulmonaryFrame(respiration.chest.sides[1],cardiacOrigin(a.vessels!),physiology)
        pose=cellAngle(pose,tracked.axis.clone().transformDirection(frame),ease(zoom,1.34,4.01))
      }
      if(n===0&&auto&&!observation&&pose!==frame.framing&&(auto.view!=='blood'||auto.inspecting))
        pose={...pose,center:breathingMotion.point(pose.center)}
      if(n===0&&vascular)pose=circuitPose(a.vessels!,pose,w/h,vascular,{vital:physiology,heart:pump},skin?cuticle?.site.venous.t:undefined)
      if(n===0&&sampleEntry&&action)pose=plasmaPose(a.vessels!,pose,action.phase,w/h,sampleEntry)
      if(n===0&&vascular?.gastric!=null)
        pose=slides.corpus(a).follow(pose,false,vascular.gastric,w/h,breathingMotion)
      if(n===0&&med?.effect==='gastric'&&!med.locked&&med.site==='stomach'&&med.from==='gland')
        pose=slides.corpus(a).follow(pose,true,med.phase,w/h,breathingMotion)
      if(n===0&&action?.site==='gland'&&action.from==='artery'&&!action.locked&&action.phase<.4)
        pose=slides.corpus(a).follow(pose,false,1,w/h,breathingMotion)
      if(n===0&&auto&&action&&liverFlow)
        pose=slides.hepatic(a).guided(pose,auto,liverFlow,w/h,action.phase,breathingMotion)
      if(n===0 && !action && effort && locomotor)pose=approachMuscle(pose,w/h,effort,locomotor.select(effort.arm),stance)
      if(n===0&&gland&&action&&hormonal)pose=endocrinePose(pose,w/h,action,hormonal.region,breathingMotion,hormone)
      if(n===0&&skin&&cuticle)pose=skin.kind==='adipose'?
        adiposePose(pose,w/h,cuticle.site,cuticle.field,skin.phase,localFluid?.weight):skinPose(pose,w/h,skin,cuticle.site)
      const nephron=n===0&&action&&urine&&(action.site!=='glomerulus'&&action.from!=='glomerulus'||tuft)?
        renalVisit(pose,urine.renal.sides[1],action,w/h,breathingMotion,med?.binding??observation?.binding,advance):undefined
      const gastric=n===0&&auto&&!auto.inspecting&&action?.site==='gland'&&!action.locked&&
        (med?.effect==='gastric'||observation?.exposure)?
        slides.corpus(a).guided(pose,action,w/h,breathingMotion,observation?.gut?.water??0,med?.effect==='gastric'):undefined
      const resistance=n===0&&auto&&med?
        resistanceVisit(a.vessels!,pose,w/h,med,physiology,breathingMotion,advance):undefined
      return {a,current,frame,pose:resistance?.pose??gastric?.pose??nephron?.pose??pose,nephron,gastric,resistance}
    }
    const bodyFrame = depth<1 ? sample(0) : null
    if(bodyFrame&&arrive&&!arrive.end&&advance!=null&&auto&&!anchored){
      const start=crossingPose(bodyFrame.a,bodyFrame.frame.framing,w/h,arrive,1,stance,breathingMotion)
      bodyFrame.pose=landing(start,bodyFrame.pose,advance,auto.pose.zoom)
    }
    const emerging=auto?.view==='wide'&&!auto.inspecting&&tracer&&!reduced.matches?auto.progress:null
    const brainFrame = depth>0 && (depth<2 || direct || emerging!=null&&emerging>cranialExit.blend[0]) ? sample(1) : null
    if(brainFrame&&get(0))cerebralBed(get(0)!,brainFrame.a,get(5))
    if(brainFrame&&auto&&(observation?.exposure||med?.targets?.includes('barrier'))){
      brainFrame.pose=neuralPose(brainFrame.a,brainFrame.pose,w/h,observation,head?.route.tissueSite)
    }
    if(brainFrame&&macro)brainFrame.pose=tissuePose(brainFrame.a,brainFrame.pose,macro,w/h,breathingMotion)
    if (bodyFrame && brainFrame) {
      const h = bodyFrame.a.bounds.get('brain')!, c = brainFrame.a.bounds.get('cortex')!
      const ratio = (c.max.z-c.min.z)/(h.max.z-h.min.z)
      const [bodyPose,brainPose] = registerHead(bodyFrame.pose,brainFrame.pose,
        h.getCenter(new Vector3()),c.getCenter(new Vector3()),ratio,depth)
      bodyFrame.pose = bodyPose
      brainFrame.pose = brainPose
    }
    const renalGuide=bodyFrame?.nephron
    const renalField=tracer??med??filtrationFlow(observation)
    const region=observation?.axis&&observation.visit&&windowAt(observation.axis,observation.visit)
    function paint(n: ScaleIndex,out: WebGLRenderTarget | null = null,focus?:string) {
      const { a,current,frame,pose } = n===0 ? bodyFrame! : n===1 ? brainFrame! : sample(5)
      const entrance=(direct?head?.route.tissueSite:head?.route.site)??pose.center
      const departing=n===1&&head&&emerging!=null&&emerging<cranialExit.whole?
        withdrawal(pose,emerging,w/h,head):null
      const camera=crossing.place(a,departing??pose,departing?1:depth,w/h,direct,entrance,auto?.pose)
      if (auto && !between) cameras[n].camera.copy(camera)
      const isolate = n===0 ? ease(depth,.23,.76) : 0
      const surface = focus ? {...current,focus,surface:'glass' as const,opacity:focus==='pituitary'?16:25} : between ? { ...current, focus:null, surface:'glass' as const,
        opacity:n===0 ? current.opacity*(1-ease(depth,.51,.784)) : n===1 ? current.opacity+(.94*100-current.opacity)*ease(depth,1,1.55) : current.opacity } : current
      const contact=surface.focus==='synapse'||auto?.view==='synapse'
      if(n===5&&a.cortex&&(contact||!surface.focus&&surface.surface==='glass')){
        const phase=auto&&!observation?cellularDepth(auto):0
        const site=macro?.site
        slides.cerebral(a).mounted(renderer,out,camera,clock,{contact,phase,inspecting:auto?.inspecting,
          sampling:site&&!site.blood&&site.medium==='cortical'})
        if(tracer&&!contact&&phase<.716)field.draw(a,camera,out,tracer)
        return 'linear' as const
      }
      const preview=auto?.playing && display.preview && pose.span>.21
      const mesh=preview && n===0 ? cache.get('overview-'+body) ?? a : a
      const attention=macro&&n===0?crossingFocus(macro.route,macro.t):undefined
      const landmark=attention?.reveal&&mesh.parts.has(attention.reveal.organ)?attention.reveal:undefined
      const digestive=n===0 && a.digestive
      const conduit=n===0&&auto&&!auto.inspecting&&action&&!action.locked&&
        (vascular?.gastric!=null||action.site==='gland'&&(med?.effect==='gastric'||action.from==='artery')||
          med?.effect==='gastric'&&action.site==='stomach'&&action.from==='gland')?action:undefined
      const exit=conduit?.site==='gland'?conduit.phase>.665:conduit?.from==='gland'
      const escort=conduit?exit&&conduit.site==='stomach'?1-ease(conduit.phase,.41,.952):1:0
      const drainage=fold?.site==='absorption'&&action?.next==='portal'?ease(fold.phase,.646,.772):
        action?.site==='portal'&&action.from==='absorption'&&!action.locked?1:0
      const exposure=digestive?(auto&&action?tissue!.gut*(1-.92*drainage):reveal(digestive,camera,surface,breathingMotion,tracer,auto))*(1-isolate)*
        (vascular?.gastric!=null?ease(vascular.gastric,.5,.87):1)*(1-.72*escort)*(attention?.gut??1):0
      const levels=dye?.levels,products=dye?.products
      const directed=n===0&&auto&&!auto.inspecting&&!observation&&auto.pose.zoom<=1.05
      const guiding=directed&&auto.view==='blood'
      const intestinal=directed&&auto.view==='gut'&&tracer?.field?intestinalPhase(auto.progress):
        n===0&&fold?fold.phase:0
      const interior=ease(intestinal,0,.08)*(1-ease(intestinal,.64,.807))
      const filtering=n===0&&renalField&&auto&&!auto.inspecting&&(renalGuide?.filter!=null||tracer?.field&&(auto.view==='liver'||auto.view==='end'))
      const corpuscle=filtering&&tuft&&urine?1-ease(camera.top-camera.bottom,.002,.017):0
      const immersion=Math.max(corpuscle,interior*(1-ease(camera.top-camera.bottom,.003,.027)))
      const transit=guiding?auto.progress:action?.site==='lacteal'?undefined:
        intestinal>.66?intestinal-1:n===0&&action?.site==='portal'&&!action.locked?-.21+.31*action.phase:undefined
      const hepatic=directed&&transfer?
        ease(transfer.hepatic,.018,.093)*(1-ease(transfer.hepatic,.778,.836)):n===0&&action&&tissue?tissue.hepatic:0
      const opening=hepatic?{organ:'liver',weight:hepatic}:undefined
      const skull=n===0&&!opening?cranialExposure(surface,depth,camera,a.bounds.get('brain')):0
      if (!auto && skull > .05 && !get(1) && !connection().limited) void request('brain')
      const layer=skull?{organ:'skull',weight:skull}:opening??landmark
      const link=n===0?vascular:undefined
      const light=link?circuitLight(a.vessels!,link):transit!=null?passageLight(a.vessels!,transit):opening?organLight(a.vessels!,opening):undefined
      const follow=escort?slides.corpus(a).illuminate(exit,escort*ease(link?.gastric??1,.471,.724),light)
        : hepatic&&auto?slides.hepatic(a).illuminate(action?.site==='sinusoid'?action.phase:transfer?.hepatic??auto.progress,light):undefined
      const entering=transfer?ease(transfer.kidney,.791,.843):1
      const perfusion=filtering?entering*(1-ease(pose.span,.061,.129)):0
      const route=renalLight(a.vessels!,perfusion,follow?.light??light)
      const aperture=transit==null?0:ease(transit,-.34,-.251)*(1-ease(transit,.086,.184))
      const through=guiding?auto.progress:link?.t??0
      const tracking=guiding?1:link?link.weight*(1-ease(link.gastric??link.brachial??link.arm??link.supply?.progress??link.renal,0,.41))*ease(link.entry?.progress??1,.47,.94):0
      const lungPass=tracking*ease(through,.321,.411)*(1-ease(through,.5,.601))
      const cardiac=n===0 && (surface.focus==='heart'||!surface.focus&&(surface.system==='all'||surface.system==='vessels'))
      const across=surface.focus==='heart' || auto?.view==='heart'
      let viewHeart=0
      if(cardiac) {
        const center=a.bounds.get('heart')!.getCenter(new Vector3()).project(camera)
        const coverage=ease(1.13-Math.max(Math.abs(center.x),Math.abs(center.y)),0,.23)
        const selected=!auto || observation || auto.view==='blood'||auto.inspecting || auto.view==='wide'
        viewHeart=tissue && auto?tissue.heart:across ? 1 : selected?coverage*(1-ease(pose.span,.25,observation?.66:.65))*(1-isolate):0
        if(link)viewHeart+=(coverage*(1-lungPass*.39)-viewHeart)*tracking
        if(attention)viewHeart*=attention.heart
        if(viewHeart>.001||dye) {
          if(chambers) pump??=cardiacScene(chambers,a.vessels!)
          else if (!auto) void request('chambers')
        }
      }
      const detailWall=viewHeart>.001 && (across||pose.span<.61) ? pump?.wall:undefined
      const returning=link?.returning?link.weight:0
      const regional=link&&(link.supply||link.entry||link.arm!=null||link.brachial!=null||link.renal>0&&!link.returning)?link.weight:0
      const chest=tracking?tracking*ease(through,0,.225)*(1-ease(through,.703,.88)):
        auto && pump && (observation||auto.view==='heart'||auto.view==='blood')?viewHeart*.68:0
      const neuralChest=!!surface.focus&&['nerve_vagus','nerve_phrenic','nerve_cardiac','nerve_pulmonary'].includes(surface.focus)
      const lung=pulmonaryPart(surface.focus)
      const towardLung=sampleField&&pulmonaryPart(sampleField.site.organ)
      const pulmonary=n===0 && (!macro||towardLung) && !!respiration && surface.surface==='glass' && (lung || neuralChest || !surface.focus &&
        (surface.system==='organs'||surface.system==='all') && (!!observation&&!action||!!tissue?.thorax||auto?.view==='blood'||link?.returning||!auto&&pose.span<.9))
      const ventilation=pulmonary && observation ? (1-ease(pose.span,.46,.87))*.85*(tissue?.thorax??1)*(1-.62*tracking):0
      const filtration=n===0 && urine && surface.surface==='glass' ?
        (renalFocus&&sampleField?ease(sampleField.focus,0,.28):urinaryPart(surface.focus)?1:auto&&tissue?tissue.urinary:renalView(auto))*(1-isolate):0
      const fed=digestive&&(exposure>.001||tracer?.balance||observation?.gut)
      if(fed&&digestive){
        const alimentary=digest(a)
        const focus=action?.site??auto?.view
        const expose=focus==='gut'&&!action&&!auto?.inspecting?ease(auto?.progress??0,0,.143)
          :focus==='absorption'||focus==='gut'||focus==='lacteal'||focus==='portal'||focus==='blood'?1:0
        alimentary.update(renderer,camera,surface,exposure,clock,tracer,observation?.gut,expose)
      }
      if(digestive){
        const fill=fed?alimentary?.distention??0:0
        const revision=digestive.storage.offset.version
        for(const bed of a.vessels?.arbor?.beds??[])bed.update(fill,revision)
        if(mesh!==a)for(const bed of mesh.vessels?.arbor?.beds??[])bed.update(fill,revision)
      }
      const atlas=surface.focus==='pituitary'&&surface.surface==='glass'&&get(1)
      if(atlas&&(cortex?.body!==mesh||cortex.brain!==atlas))cortex=cortexLayer(mesh,atlas)
      const overlays=atlas?cortex?.parts:fed?alimentary?.moving:undefined
      render.paint(mesh,surface,camera,clock,frame.cut,frame.unsettled || between || !!auto?.playing,Math.max(isolate,immersion),out,!!dye&&!auto?.inspecting,
        Math.max(chest,returning,regional*.67,escort,exposure,filtration,ventilation,aperture,landmark?.weight??0,tissue?.liver??0,surface.focus?.startsWith('nerve_')?.5:0),detailWall,filtration>.42,pulmonary,physiology,stance,overlays,Math.max(escort,returning,regional*.59,tracking?chest:0),layer)
      const pelvis=localView(surface.focus)&&surface.surface==='glass'
      if (n===0 && (!surface.focus||pelvis) && surface.surface!=='slice') {
        const foreground=Math.max((tissue?.gut??0)*(1-drainage),tissue?.urinary??0)*(1-Math.max(tracking,regional))*(1-escort)
        const strength = pelvis?1:tracer||observation ? .95-.54*Math.max(foreground,exposure*(1-tracking)) : surface.system==='vessels' ? .94 : surface.system==='all' && surface.surface==='glass' ? .19 : 0
        blood.draw(renderer,camera,a.vessels!,clock,strength*(1-.52*(landmark?.weight??0))*(1-isolate)*(1-immersion),surface.route,dye,out,physiology,stance,pump&&surface.surface==='glass'?viewHeart:0,pelvis?'pelvic':undefined,route,Math.max(aperture,filtration,interior,returning,regional,hepatic,foreground,escort,tracking),follow,observation?.effort?.load)
      }
      if(pulmonary) respiration?.draw(renderer,camera,out,physiology,(1-isolate)*(neuralChest?.55:1)*(1-lungPass*.36)*(link?.returning?returning*(1-ease(link.renal,0,.693)):1),neuralChest?null:surface.focus,med?med.site==='lungs'&&med.route==='inhaled'&&med.effect!=='aerosol':!air&&!!observation||lung,auto,action?.site,air,sac?.field,observation?.physiology)
      if(n===0 && observation && effort && effort.weight>.001)locomotor?.draw(renderer,camera,out,observation,effort,stance)
      if(n===0&&gland&&hormonal&&tissue?.hormone)hormonal.draw(renderer,camera,out,tissue.hormone,gland,clock)
      if(n===0&&lymph&&fat!=null&&tissue?.lymph)lymph.draw(renderer,camera,out,tissue.lymph,clock,fat)
      if(n===0&&skin&&cuticle)cuticle.draw(renderer,camera,out,skin,clock,dye)
      if (digestive && exposure>.001)alimentary?.draw(renderer,camera,out)
      if(n===0 && isolate<1) {
        const show=neuralView(surface,pose.span,observation)
        if(show&&show.strength>.002) {
          show.strength*=1-isolate
          nerves??=peripheral(body,cardiacOrigin(a.vessels!))
          const fill=exposure>.001?alimentary?.distention??0:0
          nerves.draw(renderer,camera,out,show,physiology,observation,stance,reduced.matches?0:clock,mesh,fill)
        }
      }
      if(filtration>.001){
        const study=observation?.exposure
        const ratio=study?.spec.process==='urine'?study.strength.urine??undefined:undefined
        urine?.draw(renderer,camera,out,surface,filtration,clock,tracer,med,observation?.filtration,!!corpuscle,dye,ratio,study?.products?.elimination,renalFocus?.kidney.side)
      }
      if(corpuscle&&tuft&&renalField)urine?.detail(renderer,out,camera,clock,tuft,renalField,false)
      const urinary=n===0 && filtration>.001 && urinaryPart(surface.focus)
      if(urinary)
        blood.draw(renderer,camera,a.vessels!,clock,.87*filtration,null,dye,out,physiology,stance,0,'urinary')
      if(n===0&&(pelvis||urinary)){
        plexus??=localPerfusion(body,render.inner)
        plexus.draw(renderer,camera,out,physiology,urinary?'urinary':'pelvic',urinary?filtration:1-isolate,levels,products)
      }
      if(n===1 && !surface.focus && surface.surface==='glass'){
        const csf=observation?.exposure?.strength.csf
        if(action?.site==='csf'&&csf!=null){
          fluid??=ventricles(a.parts.get('ventricles')!)
          fluid.draw(renderer,camera,out,clock,csf)
        }else head?.draw(renderer,camera,out,depth,clock,physiology,dye)
      }
      if(viewHeart>.001 && surface.surface!=='surface' && pump) {
        pump.draw(renderer,camera,out,physiology,viewHeart,surface.surface==='slice'?frame.cut:2,dye)
      }else if(n===0&&dye)pump?.align(physiology)
    }
    function vessel() { detail!.draw(depth,clock,w,h,auto,tracer,reduced.matches?undefined:head,get(5)?.cortex) }
    function base() {
      if(region?.key&&depth===0) crossing.mix(()=>paint(0),out=>paint(0,out,region.key!),region.weight)
      else if (depth<=1) crossing.mix(() => paint(1),out => paint(0,out),1-ease(depth,.525,.912))
      else if (direct) crossing.mix(() => paint(5),out => paint(1,out),1-ease(depth,3.07,3.73))
      else if (emerging!=null && emerging>cranialExit.blend[0]) crossing.mix(vessel,out=>paint(1,out),ease(emerging,...cranialExit.blend))
      else if (depth<2) crossing.mix(vessel,out => paint(1,out),1-ease(depth,1.62,1.79))
      else if (depth<=4) vessel()
      else if (depth===5 && auto && (auto.view==='receptor'||auto.view==='adenosine')) {
        pocket??=receptor(renderer)
        const t = reduced.matches || auto.inspecting ? 1 : pocketDepth(auto)
        const ligand=auto.inspecting||reduced.matches?Number(receptorPose(auto)==='adenosine'):1-ease(auto.progress,.471,.509)
        const inspect=()=>crossing.mix(()=>pocket!.draw(auto,reduced.matches,false,null,advance),
          out=>pocket!.draw(auto,reduced.matches,true,out,advance),ligand,true)
        crossing.mix(inspect,out => paint(5,out),1-t,true)
      } else crossing.mix(vessel,out => paint(5,out),ease(depth,4.43,4.57))
    }
    try {
      const gastric=bodyFrame?.gastric
      const resistance=bodyFrame?.resistance
      const plasma=(observation?.exposure||observation?.axis)&&
        (action?.site==='plasma'||action?.site==='infusion'||action?.site==='leukocyte'||action?.from==='plasma')
      const registered=plasma||resistance||gastric||renalGuide?.wall||fold||liverFlow||tracer&&(auto?.view==='gut'||auto?.view==='liver')
      const mount=bodyFrame&&registered&&auto&&(!auto.inspecting||resistance||renalGuide?.carrier)?{
        camera:crossing.place(bodyFrame.a,bodyFrame.pose,0,w/h,false,bodyFrame.pose.center,auto.pose),motion:breathingMotion,
        resistance,carrier:renalGuide?.carrier,wall:gastric?.wall??renalGuide?.wall,gastric:gastric?.weight,pump:gastric?.pump,
      }:undefined
      const slide=reduced.matches&&observation&&molecular?{...observation,molecular:{...molecular,hostZoom:1}}:observation
      const lens=auto&&renalGuide?.filter==null?slides.focus(auto,get(0)!,clock,tuft,tracer,slide,get(5),mount,advance,localFluid):undefined
      const exchangePhase=auto && airWindow(observation)
      const kidney=renalGuide?.filter??(auto&&!auto.inspecting&&tracer?.field?renalWindow(auto)?.weight:undefined)
      function tissuePass(){
        if(kidney&&bodyFrame&&auto&&tuft&&renalField&&urine){
          const {a,pose}=bodyFrame
          const camera=crossing.place(a,pose,0,w/h,false,pose.center,auto.pose)
          crossing.mix(base,out=>urine!.detail(renderer,out,camera,clock,tuft!,renalField,true),kidney,true)
        } else if(hormone?.weight&&gland&&hormonal&&bodyFrame&&auto) {
          const {a,pose}=bodyFrame
          const camera=crossing.place(a,pose,0,w/h,false,pose.center,auto.pose)
          const inner=(out:WebGLRenderTarget|null)=>hormonal!.detail(renderer,camera,out,gland,clock)
          if(hormone.under&&lens)crossing.mix(()=>inner(null),lens.render,lens.weight,true)
          else crossing.mix(base,inner,hormone.weight,true)
        } else if(skin&&cuticle&&dermal?.detail&&bodyFrame&&auto) {
          const {a,pose}=bodyFrame
          const camera=crossing.place(a,pose,0,w/h,false,pose.center,auto.pose)
          crossing.mix(base,out=>cuticle!.detail(renderer,camera,out,skin,clock,dye),dermal.detail,true)
        } else if(lens) {
          const under=lens.under
          crossing.mix(under?()=>under(null):base,lens.render,lens.weight,true)
        } else if(exchangePhase && exchangePhase.weight>0 && auto && respiration && sac && bodyFrame) {
          const {a,pose}=bodyFrame
          const camera=crossing.place(a,pose,0,w/h,false,pose.center,auto.pose)
          const frame=pulmonaryFrame(respiration.chest.sides[1],cardiacOrigin(a.vessels!),physiology)
          crossing.mix(base,out=>sac!.draw(renderer,out,physiology,camera,frame,air,tracked),exchangePhase.weight,true)
        } else base()
      }
      const atoms=film&&molecules.detail(film,med?.binding??observation?.binding)
      if(film&&atoms)atoms.draw(renderer,null,film,.55,advance)
      else if(film&&molecular?.weight){
        const recording=film
        const specimen=molecules.prepare(molecular)
        const {overlap,camera,local}=molecular
        let cell:CellFrame|undefined
        if(tracked&&respiration&&bodyFrame&&sac){
          const {a,pose}=bodyFrame
          const frame=pulmonaryFrame(respiration.chest.sides[1],cardiacOrigin(a.vessels!),physiology)
          const eye=crossing.place(a,pose,0,w/h,false,pose.center)
          cell=sac.register(tracked,physiology,frame,eye)
        }
        const step={phase:initial?.camera??camera,local,cell,host:molecular.host,approach:depart}
        const paint=(out:WebGLRenderTarget|null)=>specimen.draw(renderer,out,recording,step)
        const blend=depart==null?1:ease(depart,.47,1)
        if(overlap&&blend){
          const other=molecules.prepare(overlap)
          crossing.mix(()=>paint(null),out=>other.draw(renderer,out,recording,{...overlap,cell,host:molecular.host,approach:depart}),overlap.weight*blend,true)
        }else crossing.mix(tissuePass,paint,molecular.weight,true,!reduced.matches)
      }else tissuePass()
      const structural=lens&&lens.weight>.5&&lens.structure
      const bound=auto&&depth===5&&(auto.view==='receptor'||auto.view==='adenosine')&&
        (auto.inspecting||reduced.matches||pocketDepth(auto)===1)&&pocket?.structure(auto)
      canvas.dataset.molecule=atoms?.site.id||(molecular&&molecular.weight>.5?molecular.id:structural||bound||'')
      canvas.dataset.depth = depth.toFixed(4)
      canvas.dataset.scale = displayed
      if(auto&&state.buffering&&!buffering()&&!state.error)setView({buffering:false})
    } catch (error) {
      console.warn('Anatomy drawing failed',error)
      setView({error:'Unable to draw this view. Retry'})
      return
    }
    const settling = animating && !auto?.playing
    if ((settling || animate || flight.moving) && !state.error) schedule()
    else if (!auto) last = 0
  }

  const prompt = document.getElementById('describe')
  const app = document.getElementById('app')
  const transport = document.getElementById('transport')
  let promptSpace = 0
  const observer = new ResizeObserver(() => {
    const height = prompt?.offsetHeight ?? 0
    const controlsHeight = transport?.offsetHeight ?? 0
    if (height) app?.style.setProperty('--prompt-height',height+'px')
    // Measure the dock before transforms so sliding it into place never shifts the camera.
    promptSpace = height && prompt?.parentElement && !app?.hasAttribute('data-opening')
      ? canvas.clientHeight - prompt.parentElement.offsetTop - prompt.offsetTop + 20 + controlsHeight : 0
    schedule()
  })
  observer.observe(canvas)
  if (prompt) observer.observe(prompt)
  if (transport) observer.observe(transport)
  const visibility = () => { last=0; schedule() }
  const preference = () => { setView({moving:!reduced.matches}); schedule() }
  reduced.addEventListener('change',preference)
  document.addEventListener('visibilitychange',visibility)
  function show(next: Body,exposure?: Transport,playback?: Frame,reading?:Observation,place?:string,session?:Player) {
    const changed = body!==next
    const resume = active && !changed && !film && !playback
    const previous = film
    if (!playback || changed || playback.playing || previous && playback.film!==previous.film) returning=false
    else if (!previous && active) returning = true
    travel.select(previous&&{frame:previous,tracer,observation,place:activePlace},playback&&{frame:playback,tracer:exposure,observation:reading,place})
    syncReturn()
    activePlace=place
    if (player !== session || changed || !playback?.playing || playback.film !== 0) openingSpeed = undefined
    player=session
    film = playback
    if(film||changed)forecast=undefined
    tracer = exposure
    observation=reading
    if (resume) { schedule(); return }
    if(!film&&view().buffering)setView({buffering:false})
    if (changed) {
      reference.abort()
      reference=new AbortController()
      for(const id of pending)if(id.includes('-'))pending.delete(id)
      primed=undefined
      opened=undefined
      circulated=undefined
      deferred.clear()
      staged=undefined
      setView({error:'',loading:true})
      locomotor?.dispose()
      locomotor=undefined
      nerves?.dispose()
      nerves=undefined
      plexus?.dispose()
      plexus=undefined
      cuticle?.dispose()
      cuticle=undefined
      hormonal?.dispose()
      hormonal=undefined
      respiration?.dispose()
      respiration=undefined
      sac?.dispose()
      sac=undefined
      head?.dispose()
      head=undefined
      cortex=undefined
      pump?.dispose()
      pump=undefined
      urine?.dispose()
      urine=undefined
      lymph?.dispose()
      lymph=undefined
      alimentary?.dispose()
      alimentary=undefined
      slides?.release()
      molecules?.release()
      body = next
      for (const [id,a] of cache) if (id.includes('-')) { a.dispose(); cache.delete(id) }
      initialized.clear()
      portraits.clear()
      failed.clear()
      detail?.clear()
      flight.seek(0)
    }
    if (!active || changed) last=0
    active = true
    if (!get(0) && !view().loading) setView({loading:true})
    if (film) {
      cancelReturn()
      prepare(observation?0:5)
      schedule()
    } else {
      if (previous) elapsed = previous.minutes*60
      navigate()
    }
  }
  function hide() {
    forecast=undefined
    if (!active) return false
    cancelReturn()
    active=false
    travel.cancel()
    syncReturn()
    delete canvas.dataset.magnifying
    if(view().buffering)setView({buffering:false})
    returning=false
    film=undefined
    player=undefined
    activePlace=undefined
    tracer=undefined
    observation=undefined
    cancelAnimationFrame(raf)
    raf=0
    nav.hint(null)
    return true
  }
  function dispose() {
    disposed=true
    reference.abort()
    hide()
    clearTimeout(dismiss)
    unsubscribe()
    observer.disconnect()
    app?.style.removeProperty('--prompt-height')
    document.removeEventListener('visibilitychange',visibility)
    reduced.removeEventListener('change',preference)
    Object.values(cameras).forEach(c => c.destroy())
    detach()
    for (const a of cache.values()) a.dispose()
    detail?.dispose()
    respiration?.dispose()
    locomotor?.dispose()
    nerves?.dispose()
    sac?.dispose()
    plexus?.dispose()
    hormonal?.dispose()
    cuticle?.dispose()
    head?.dispose()
    fluid?.dispose()
    tuft?.dispose()
    lymph?.dispose()
    urine?.dispose()
    pump?.dispose()
    alimentary?.dispose()
    chambers?.dispose()
    pocket?.dispose()
    field.dispose()
    slides?.dispose()
    molecules?.release()
    blood.dispose()
    crossing.dispose()
    render.dispose()
  }
  return { show,hide,anticipate,dispose }
}
