import type { Experience } from '#events'
import type { Observation } from '../simulation/activity.ts'
import type { Frame } from './types.ts'

export function sceneAt(event:Experience,frame:Frame,sample?:Observation) {
  const scene=event.depiction
  if(frame.inspecting)return frame.view
  if(event.journey?.place)return event.journey.place(frame)
  if(!scene)return frame.view
  const o=sample ?? scene.sample(frame)
  if(o.molecular&&o.molecular.weight>.5)return o.molecular.chapter
  if(o.cortical?.place)return o.cortical.place
  if(o.medicine)return o.medicine.site
  if(o.visit)return o.visit.site
  let name=frame.view,length=Infinity
  for(const [key,[start,end]]of Object.entries(scene.nativeSections??scene.sections)){
    if(o.progress>=start&&o.progress<=end&&end-start<length){
      name=key
      length=end-start
    }
  }
  return name
}
