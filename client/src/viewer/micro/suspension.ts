import { Vector3 } from 'three'
import { fraction,scatter } from '../flow/particles.ts'

export const wallRadius=24.8
const tau=Math.PI*2
const depth=166
const leukocyte=15.8

function nearCell(radius:number,angle:number,clearance:number){
  return Math.hypot(radius*Math.cos(angle),radius*Math.sin(angle)-leukocyte)<clearance
}

const streams=Array.from({length:19},(_,i)=>{
  const ring=i>6?2:i?1:0
  const radius=8.67*ring
  const offset=ring===2?.17:.51
  const azimuth=i?offset+tau*(i-1)/(6*ring):0
  const speed=(38+5*scatter(213+i))*(1-(radius/(wallRadius-.2))**2)
  const count=12+Math.floor(4*scatter(31+i))
  return {radius,azimuth,count,speed,start:depth*scatter(i+401),adjacent:nearCell(radius,azimuth,11.1)}
})

export const capacity=streams.reduce((n,s)=>n+s.count,0)
const attributes=Array.from({length:capacity},(_,i)=>({
  size:.874+.101*scatter(i+1304),bias:scatter(i+783)*3.01-1.505,
  spin:1.77*scatter(510+i)-.7,axis:tau*scatter(914+i),tilt:tau*scatter(383+i),
}))

function rotation(time:number,x:number){
  return .091*Math.sin(time*.619)+.061*Math.sin(time*.371)+.035*Math.sin(.043*x+.73*time)
}

// The near-wall fluid lies outside the red cell lanes and between the adjacent platelet paths.
const outer=streams.reduce((best,s)=>s.radius*Math.sin(s.azimuth)>best.radius*Math.sin(best.azimuth)?s:best)
const sampleRadius=outer.radius+5
export function plasmaGap(time:number,x:number,out:Vector3,offset=0){
  const angle=outer.azimuth+rotation(time,x)+offset
  return out.set(x,sampleRadius*Math.cos(angle),sampleRadius*Math.sin(angle))
}

export function suspension(){
  const cells=attributes.map(()=>({x:0,y:0,z:0,radius:0,turn:0,yaw:0,roll:0}))
  const platelets=Array.from({length:60},(_,i)=>{
    const lane=i%12
    const axis=streams[7+lane].azimuth+tau/24
    const r=20.16+.65*scatter(i+1173)
    const offset=Math.floor(i/12)/5+scatter(lane+71)+.108*scatter(i+687)
    return {x:0,y:0,z:0,radius:0,axis,r,offset,adjacent:nearCell(r,axis,8.6),speed:17+4*scatter(538+lane)}
  })
  let immune=false
  function update(time:number,white:boolean) {
    immune=white
    let k=0
    const drift=(x:number)=>rotation(time,x)*(white?.097:1)
    for(const {radius,azimuth,count,start,speed,adjacent} of streams){
      for(let n=0;n<count;n++){
        const {bias,size,axis,spin,tilt}=attributes[k]
        const c=cells[k++]
        const x=depth*(fraction((time*speed+start+bias)/depth+n/count)-.5)
        const angle=azimuth+drift(x)
        const cycle=axis+spin*time
        c.x=x
        c.y=radius*Math.cos(angle)+.22*Math.sin(cycle)
        c.z=radius*Math.sin(angle)+.22*Math.cos(cycle)
        c.radius=white&&adjacent?0:3.8*size
        c.turn=axis+.52*Math.sin(.39*time+tilt)
        c.yaw=cycle
        c.roll=tilt+.47*Math.sin(cycle+tilt)
      }
    }
    for(const b of platelets){
      b.x=depth*(fraction(b.offset+time*b.speed/depth)-.5)
      const angle=b.axis+drift(b.x)
      b.y=b.r*Math.cos(angle)
      b.z=b.r*Math.sin(angle)
      b.radius=white&&b.adjacent?0:1.21
    }
    return cells
  }

  const trial=new Vector3()
  const particles=[...cells,...platelets]
  function sampleWindow(time:number,x:number,out:Vector3) {
    let best=-Infinity
    for(let i=-7;i<=7;i++)for(let j=-2;j<=2;j++){
      plasmaGap(time,x+.92*i,trial,.05*j)
      let margin=20
      for(const c of particles){
        const dx=trial.x-c.x
        if(!c.radius||Math.abs(dx)>12)continue
        const dy=trial.y-c.y,dz=Math.max(0,trial.z-c.z-9)
        margin=Math.min(margin,Math.sqrt(dx*dx+dy*dy+dz*dz)-c.radius)
      }
      const score=margin-.006*i*i-.035*j*j
      if(score>best){
        best=score
        out.copy(trial)
      }
    }
    return out
  }

  function clearance(x:number,y:number,z:number,r:number) {
    let opacity=1
    function fade(dx:number,dy:number,dz:number,d:number){
      const gap=dx*dx+dy*dy+dz*dz-d*d
      opacity=Math.min(opacity,Math.max(0,gap/(2*d+1)))
    }
    if(immune)fade(x,y,z-leukocyte,6.61+r)
    for(const c of cells){
      const dx=x-c.x
      if(!c.radius||Math.abs(dx)>c.radius+r+1)continue
      fade(dx,y-c.y,z-c.z,c.radius+r)
      if(!opacity)return 0
    }
    for(const b of platelets){
      const dx=x-b.x
      if(!b.radius||Math.abs(dx)>b.radius+r+1)continue
      fade(dx,y-b.y,z-b.z,b.radius+r)
      if(!opacity)return 0
    }
    return opacity*opacity*(3-2*opacity)
  }
  return {update,clearance,platelets,leukocyte,sampleWindow}
}
