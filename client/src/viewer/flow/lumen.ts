import { MathUtils, Vector3 } from 'three'
import { scatter,fraction } from './particles.ts'
import { ease } from '../atlas/journey.ts'

export const span=780
export const count=29
export const bend=(x:number)=>3*Math.sin(x*.027)
export const lanes=Array.from({length:31},(_,i)=>{
  const radius=Math.sqrt(81+i*28)
  const angle=i*Math.PI*(3-Math.sqrt(5))
  return [radius*Math.cos(angle),radius*Math.sin(angle)]
})

export function cellCenter(p:Vector3,lane:number,k:number,seconds:number) {
  const length=span-10
  const [y,z]=lanes[lane]
  const speed=42*(1-(y*y+z*z)/1296)
  const spacing=k+scatter(lane*41)+.57*(scatter(lane*count+k+49)-.5)
  const x=fraction(spacing/count+speed*seconds/length)*length-length/2
  const twist=.105*Math.sin(.0094*x-.412*seconds)+.069*Math.cos(1.34*seconds-.014*x)
  const a=Math.sin(twist),b=Math.cos(twist)
  return p.set(x,b*y-a*z+bend(x),a*y+b*z)
}

export function lumenCamera(depth:number,aspect:number,eye:Vector3,target:Vector3) {
  const enter=ease(depth,2,3),wall=ease(depth,3,4)
  const distance=237/Math.min(1,Math.pow(aspect,.37))
  const slide=ease(enter,.12,.85)
  const advance=ease(enter,0,.82)
  const lift=ease(wall,0,.92)
  eye.set(MathUtils.lerp(16,-51,slide),bend(-51)+.051*distance*(1-advance)+lift*15,distance*(1-advance))
  target.set(MathUtils.lerp(-3,24,slide),bend(24),0)
  target.x-=47*lift
  target.y+=lift*37
  target.z=lift*6
  return {
    closure:Math.max(1-ease(depth,1.58,2),ease(enter,.65,.795)),
    origin:1-enter,inside:enter-wall,wall,enter,
    zoom:(.62+.38*ease(depth,1.58,2))*(1+.68*lift),
  }
}
