import { Vector3 } from 'three'
import { approachTime,streamline } from '../flow/streamline.ts'
import type { Supply } from './join.ts'
import type { Bed } from './vessels.ts'

type Link=Bed['branches'][number]
type Step={line:Link,start:number,end:number}

// The pressure solution fixes relative residence times while the microscope sets the viewing rate.
const speed=(line:Link)=>23300*line.flow/line.radius**2

export function transit(bed:Bed,connection:Supply){
  const [input,output]=connection.branches
  const entry=approachTime(input.length,speed(bed.branches[0]),168)
  const exit=approachTime(output.length,speed(bed.branches.at(-1)!),168)
  function channel(steps:Step[],share:number){
    const first=entry.elapsed,last=steps.at(-1)!.end
    const duration=last+exit.elapsed
    function travel(t:number,p:Vector3){
      if(t<first||t>=last){
        const stem=t<first?input:output
        const d=t<first?entry.position(first-t):exit.position(t-last)
        stem.path.getPointAt(d,p)
        return stem.radius(d*stem.length)
      }
      const {line,start,end}=steps.find(k=>k.end>t)!
      line.path.getPointAt((t-start)/(end-start),p)
      return line.radius
    }
    const offset=streamline(travel,duration,1250)
    function locate(t:number,p:Vector3,angle=0,radial=0,clearance=0){
      const r=offset(t,p,angle,radial,clearance)
      if(t<first||t>=last)connection.flex(p)
      return r
    }
    return {steps,share,duration,first,last,travel,locate}
  }
  const paths:ReturnType<typeof channel>[]=[]
  function walk(node:number,start:number,steps:Step[],share:number){
    if(node===bed.outlet){paths.push(channel(steps,share));return}
    const links=bed.branches.filter(line=>line.a===node&&line.flow>0)
    const flow=links.reduce((sum,line)=>sum+line.flow,0)
    if(!(flow>0)||steps.length>bed.nodes.length)throw Error('Invalid gastric flow')
    for(const line of links){
      const end=start+line.length/speed(line)
      walk(line.b,end,steps.concat({line,start,end}),share*line.flow/flow)
    }
  }
  walk(0,entry.elapsed,[],1)
  return paths
}
