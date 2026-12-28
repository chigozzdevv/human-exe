import { clearanceAt,intestinalPhase } from '../../player/transit.ts'
import type { Frame } from '#player'
import { corticalBlend,ease } from '../atlas/journey.ts'

export type Window = { tissue:'gut'|'barrier'|'liver', weight:number, phase:number }
export const sinusoidWindow=(p:number)=>ease(p,.116,.169)*(1-ease(p,.762,.796))
export const foldWindow=(p:number)=>ease(p,.234,.304)*(1-ease(p,.69,.778))

export function closeup({view,progress:p,inspecting}:Pick<Frame,'view'|'progress'|'inspecting'>):Window|undefined {
  if (view==='villus') return {tissue:'gut',weight:1,phase:.30}
  if (view==='enterocyte') return {tissue:'gut',weight:1,phase:.48}
  if (view==='sinusoid') return {tissue:'liver',weight:1,phase:.292}
  if (view==='hepatocyte') return {tissue:'liver',weight:1,phase:.409}
  if (view==='cyp') return {tissue:'liver',weight:1,phase:.5}
  if (view==='conversion') return {tissue:'liver',weight:1,phase:.64}
  if (view==='barrier') return {tissue:'barrier',weight:1,phase:.36}
  if (inspecting) return
  if (view==='gut') {
    const phase=intestinalPhase(p)
    return {tissue:'gut',weight:foldWindow(phase),phase}
  }
  if (view==='brain') return {tissue:'barrier',weight:ease(p,.868,.934),phase:.46*ease(p,.88,1)}
  if (view==='cell') return {tissue:'barrier',weight:1-ease(p,...corticalBlend.enter),phase:.46+.54*ease(p,0,corticalBlend.enter[1])}
  if (view==='back') return {tissue:'barrier',weight:ease(p,...corticalBlend.leave),phase:1-.54*ease(p,corticalBlend.leave[0],1)}
  if (view==='wide') return {tissue:'barrier',weight:1-ease(p,.106,.185),phase:.46*(1-ease(p,0,.162))}
  if (view==='liver') {
    const {hepatic:phase}=clearanceAt(p)
    return {tissue:'liver',weight:sinusoidWindow(phase),phase}
  }
}
