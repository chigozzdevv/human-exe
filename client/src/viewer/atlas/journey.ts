import { MathUtils, Vector3, type OrthographicCamera } from 'three'
import { headward } from '../../player/transit.ts'
import type { Frame } from '#player'
import type { View } from './state.ts'

export const stops = ['body','brain','cutaway','lumen','wall','cortical'] as const
export type Stop = typeof stops[number]
export const lastStop = stops.length-1
export const corticalBlend = {enter:[.32,.56],leave:[.31,.54]} as const
export const cranialExit={blend:[.454,.536],whole:.75} as const
const seconds = [1.42,1.32,1.45,1.18,1.32]
const { clamp, lerp } = MathUtils
export function ease(t: number, start = 0, end = 1) {
  const x = clamp((t-start)/(end-start),0,1)
  return x*x*(3-2*x)
}
export const depthOf = (s: Pick<View, 'artery'|'scale'>) => stops.indexOf(s.artery ?? s.scale)

export function journey() {
  let position = 0, goal = 0, tissue = false
  function seek(n: number) { tissue=false; position = goal = clamp(n,0,lastStop) }
  function aim(n: number, direct = false) {
    goal = clamp(n,0,lastStop)
    if (position<=1 || position===5) tissue = direct && (goal===5 || position===5 && goal<=1)
  }
  function advance(dt: number, ready: (level: number) => boolean, instant = false) {
    if (position === goal) return false
    // Exit a direct approach at an endpoint to avoid switching specimens mid-blend.
    const reroute = tissue && goal>1 && goal<5
    const end = reroute && !instant ? (position<3.4 ? 1 : 5) : goal
    const direction = Math.sign(end-position)
    const direct = tissue && (position>1 || position===1 && direction>0)
    const next = direct ? (direction>0 ? 5 : 1) : direction>0 ? Math.floor(position)+1 : Math.ceil(position)-1
    const leg = direction > 0 ? next-1 : next
    if (!ready(instant ? goal : next)) return false
    const speed = direct ? 4/1.85 : 1/seconds[leg]
    const amount = Math.min(Math.abs(end-position), Math.abs(next-position), Math.max(0,dt)*speed)
    position = instant ? goal : position + direction*amount
    if (Math.abs(position-end)<1e-7) position = end
    else if (Math.abs(position-next)<1e-7) position = next
    if (reroute && position===end) tissue=false
    return true
  }
  return { advance, aim, seek, get direct() { return tissue }, get position() { return position }, get goal() { return goal },
    get moving() { return position !== goal } }
}

export function visibleStop(depth: number, direct = false): Stop {
  if (depth < .745) return 'body'
  if (direct) return depth < 3.4 ? 'brain' : 'cortical'
  if (depth < 1.705) return 'brain'
  return stops[Math.round(depth)]
}

export interface Framing {
  center: Vector3
  span: number
  yaw: number
  roll?: number
  pitch: number
  shift: number
}
export function frameCamera(camera: OrthographicCamera, pose: Framing, aspect: number, range: number) {
  const { span,shift,yaw,pitch,center } = pose
  camera.left = -span*aspect*.5
  camera.right = -camera.left
  camera.top = span*(.5+shift)
  camera.bottom = camera.top-span
  camera.near = range*.25
  camera.far = range*1.25
  camera.position.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch))
    .multiplyScalar(.75*range).add(center)
  camera.lookAt(center)
  if(pose.roll)camera.rotateZ(pose.roll)
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
}

// A hyperbolic zoom pulls back on long pans and retraces the same path when seeking backwards.
export function approach(a: Framing, target: Vector3, endSpan: number, t: number, yaw = a.yaw, pitch = a.pitch): Framing {
  let span=a.span,pan=0
  if(t>=1){
    span=endSpan
    pan=1
  }else if(t>0){
    const travel=2.25*a.center.distanceToSquared(target)+(endSpan-a.span)**2
    const length=Math.acosh(1+travel/(2*a.span*endSpan))
    if(length>1e-6){
      const from=Math.sinh((1-t)*length)/a.span
      const to=Math.sinh(t*length)/endSpan
      span=Math.sinh(length)/(from+to)
      pan=to/(from+to)
    }else{
      span=lerp(a.span,endSpan,t)
      pan=t
    }
  }
  const delta=Math.atan2(Math.sin(yaw-a.yaw),Math.cos(yaw-a.yaw))
  return {center:pan===1?target.clone():a.center.clone().lerp(target,pan),span,yaw:a.yaw+delta*t,
    pitch:lerp(a.pitch,pitch,t),shift:a.shift*(1-t),...(a.roll?{roll:a.roll*(1-t)}:{})}
}

export function registerHead(start: Framing,end: Framing,head: Vector3,cortex: Vector3,ratio: number,position: number) {
  const t = ease(position)
  const span = start.span*Math.pow(end.span/ratio/start.span,t)
  const offset = start.center.clone().sub(head).multiplyScalar((1-t)*span/start.span)
  offset.addScaledVector(end.center.clone().sub(cortex),t*span/end.span)
  const turn = end.yaw-start.yaw
  const orientation = { yaw:start.yaw+Math.atan2(Math.sin(turn),Math.cos(turn))*t,
    pitch:lerp(start.pitch,end.pitch,t),shift:lerp(start.shift,end.shift,t) }
  return [
    { ...orientation,span,center:head.clone().add(offset) },
    { ...orientation,span:span*ratio,center:cortex.clone().addScaledVector(offset,ratio) },
  ]
}

export function tourDepth(frame: Pick<Frame,'view'|'progress'|'inspecting'>) {
  const { view,progress:p,inspecting } = frame
  if (view === 'receptor' || view === 'adenosine' || view === 'surface'|| view==='barrier'||view==='synapse'||view==='micrograph') return 5
  if (inspecting) return view === 'cell' ? 5 : view === 'brain' ? 1 : 0
  if (view === 'blood') return ease(p,headward,1)
  if (view === 'brain') return 1+3.1*ease(p,.049,1)**1.21
  if (view === 'cell') return 4.1+.9*ease(p,0,corticalBlend.enter[0])
  if (view === 'back') return 5-ease(p,corticalBlend.leave[1],1)
  if (view === 'wide') {
    const stop=cranialExit.whole
    const t=p<stop?p/stop:(1-p)/(1-stop)
    const leg=t*t*(2-t)
    return p<stop?4-3*leg:leg
  }
  return 0
}
