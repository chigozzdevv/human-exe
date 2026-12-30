import type { Pose } from '#player'
import type { Scene } from '../../simulation/molecular/library.ts'
import { ease } from '../atlas/journey.ts'

type Environment=Scene['environment']

export function orbitBetween(a:Pose,b:Pose,t:number):Pose{
  const turn=b.yaw-a.yaw
  return {
    yaw:a.yaw+Math.atan2(Math.sin(turn),Math.cos(turn))*t,
    pitch:a.pitch+(b.pitch-a.pitch)*t,
    zoom:a.zoom*(b.zoom/a.zoom)**t,
    panX:(a.panX??0)*(1-t)+(b.panX??0)*t,
    panY:(a.panY??0)*(1-t)+(b.panY??0)*t,
  }
}

// All extents share the angstrom coordinate system of the resolved protein.
const landscape:Record<Environment,number>={
  plasma:127000,erythrocyte:132000,membrane:7400,extracellular:8700,
  cytosol:7400,nucleus:6300,microsome:3900,reticulum:3900,mitochondrion:10300,
}

export function glide(t:number,start:number,end:number){
  const u=Math.min(1,Math.max(0,(t-start)/(end-start)))
  const margin=.19
  const v=Math.min(u,1-u)
  const distance=v<margin?v*v/(2*margin):v-margin*.5
  return u<.5?distance/(1-margin):1-distance/(1-margin)
}

export const sectionSpan=9000
export const pocketSpan=67
export function sectionZoom(progress:number){
  return (pocketSpan/sectionSpan)**membraneApproach(progress)
}

export function membraneApproach(progress:number){
  return glide(Math.min(progress,1-progress),0,.303)
}

export function magnification(environment:Environment,phase:number,broad:number,aspect:number,local=false){
  const organelle=environment==='mitochondrion'||environment==='reticulum'||environment==='microsome'
  const cover=environment==='mitochondrion'?Math.max(1,1.57/Math.max(aspect,1/aspect)):1
  const extent=local?broad*2.34:Math.max(broad,landscape[environment]*cover)
  const extentAt=environment==='mitochondrion'?4420*cover:1190
  const wide=organelle&&!local?Math.min(extent,Math.max(broad,extentAt)):extent
  const base=extent*(wide/extent)**glide(phase,.031,.093)
  const arrival=glide(phase,organelle&&!local?.103:.056,.233)
  const departure=glide(phase,.871,.991)
  const away=1-arrival*(1-departure)
  const span=base*(broad/base)**arrival*(extent/broad)**departure
  const contact=ease(phase,.217,.364)*(1-ease(phase,.743,.872))
  return {span,away,contact}
}
