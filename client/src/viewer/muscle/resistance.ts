import { Matrix4,Vector3 } from 'three'
import { forearmExit,pressureRoute } from '../../player/transit.ts'
import type { Medicine } from '../../simulation/medicine/index.ts'
import { local as concentrationAt } from '../../simulation/regional.ts'
import { attenuation } from '../flow/particles.ts'
import type { Vitals } from '../../simulation/vitals.ts'
import { approach,ease,type Framing } from '../atlas/journey.ts'
import type { VascularModel } from '../flow/routes.ts'
import type { RespiratoryPose } from '../heart/motion.ts'
import { circuitPath } from '../medicine/circuit.ts'
import { pulse } from '../micro/artery.ts'
import { orientation } from '../micro/window.ts'
import { angstrom } from '../micro/apical.ts'
import { membraneFrame } from '../micro/transmembrane.ts'
import { muscleScale,resistanceRadius } from './connection.ts'

export const mediaRadius=resistanceRadius+2.8

export function resistanceVisit(net:VascularModel,base:Framing,aspect:number,m:Medicine,vital:Vitals,motion:RespiratoryPose,advance=1){
  if(!pressureRoute(m))return
  const {site,phase:t,locked}=m
  if(site==='binding'&&m.effect!=='pressure')return
  const entering=site==='artery'&&!locked
  const leaving=forearmExit(m)
  if(!entering&&!leaving&&site!=='binding'&&site!=='pressure')return
  const supply=circuitPath(net,'brachial').muscle!
  const {segment}=supply.afferent
  const zoom=entering?ease(t,.568,1):leaving?1-ease(t,0,.81*leaving):1
  if(!zoom)return
  const follow=entering?ease(t,.604,.97):1
  const tracker=supply.inlet.getPointAt(segment.at*(1-(1-follow)**2))
  const baseSpan=.00224/Math.min(1,aspect**.68)
  const locate=approach(base,motion.point(tracker),baseSpan,zoom)
  const binding=site==='binding'
  const pressure=site==='pressure'
  const initial=m.from==='artery'&&!locked?ease(t,0,.269):1
  const turn=binding?(locked?1:ease(t,0,.262)):pressure?(locked?1:initial*(1-ease(t,.765,1))):0
  const timing=binding?(locked?ease(advance,.195,.806):ease(t,.266,.764)):pressure&&!locked&&m.from==='binding'?1-ease(t,.066,.451):0
  const focus=binding?(locked?ease(advance,.771,.987):ease(t,.747,.911)):pressure&&!locked&&m.from==='binding'?1-ease(t,0,.103):0
  const changes=pulse(m.at.systolic,m.at.diastolic,vital.heart.pressure[6])
  const delta=changes.width**2-resistanceRadius**2
  const surface=new Vector3(0,-Math.sqrt(mediaRadius**2+delta),0)
  const phase=pressure?ease(t,.23,.74):0
  const origin=new Vector3(4*Math.sin(phase*Math.PI),-3.6*Math.sin(phase*Math.PI),0)
  const home=motion.point(origin.applyMatrix4(segment.world))
  const span=(129-29*Math.sin(phase*Math.PI))*muscleScale/Math.min(1,aspect**.83)
  const close=approach(locate,home,span,turn)
  const frame=orientation(close,segment.world,-.19+.33*phase,.087+.036*turn,ease(zoom,.033,.955))
  const width=close.span*Math.min(1,aspect**.68)
  const weight=1-ease(Math.log(width/.00227),0,Math.log(3.16))
  const reveal=(1-ease(width,.00049,.00236))*.42
  const cut=locked?1:binding?ease(t,.126,.287):pressure?initial*(1-ease(t,.666,.806)):0
  const opening=reveal+(1-reveal)*cut
  const source=net.fluid.geometry
  const receptor=m.binding?.membrane?m.binding:undefined
  if(!receptor||(!timing&&(!binding||t<=.19)))return {pose:frame,source,supply,segment,weight,delta,opening,changes,focus,zoom}
  const basis=new Matrix4().makeScale(angstrom/muscleScale,angstrom/muscleScale,angstrom/muscleScale)
  const world=basis.setPosition(surface).premultiply(segment.world)
  const target=membraneFrame(receptor).ligand.clone().multiplyScalar(focus)
  const position=motion.point(target.applyMatrix4(world))
  const size=123*Math.pow(.183,focus)*angstrom/Math.min(1,aspect**.76)
  const view=approach(frame,position,size,timing)
  const pose=orientation({...view,roll:frame.roll},world,-.179+.227*focus,.078+.126*focus,timing)
  const ligand=membraneFrame(receptor).ligand
  const {parent}=concentrationAt(m,supply.supply.branch.index,supply.supply.t)
  const strength=binding&&!locked?ease(t,.19,.279)*attenuation(parent)*(1-ease(t,.746,.816)):0
  const distance=16*(1-ease(t,.264,.762))*sizeFactor(pose.span*1e6)
  const local=world.clone().invert()
  const particle=ligand.clone().addScaledVector(new Vector3(-.56,1,.035),distance*1e4)
  const marker=particle.clone().applyMatrix4(world).applyMatrix4(segment.local)
  const molecular={world,local,focus,weight:ease(timing,.492,.708),marker:particle,strength}
  return {pose,source,supply,segment,weight,delta,opening,changes,focus,zoom,molecular,marker,strength}
}

function sizeFactor(span:number){
  return span/(span+82)
}

export type Resistance=NonNullable<ReturnType<typeof resistanceVisit>>
