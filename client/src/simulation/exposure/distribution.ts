import type { Body } from '#player'
import { models } from '../circulation.ts'
import type { Pathway,Route } from './path.ts'
import type { Readout } from './signals.ts'

const starts:Partial<Record<Route,string[]>>={
  injection:['lAnkle'],patch:['lPalm'],infusion:['lPalm'],inhaled:['lAlveoli','rAlveoli'],buccal:['lDrain','portal'],
}

export function arrival(body:Body,spec:Pathway){
  const circuit=models[body]
  const entry=spec.areas.includes('duct')?['lConfluence']:starts[spec.route]??['gut']
  const first=new Map(entry.map(id=>[id,0]))
  for(let i=0;i<circuit.length;i++){
    let moved=false
    for(const {from,to,transit} of circuit) {
      const t=first.get(from)
      if(t==null||t+transit>=(first.get(to)??Infinity))continue
      first.set(to,t+transit)
      moved=true
    }
    if(!moved)break
  }
  return circuit.map(({from,transit})=>{
    const t=first.get(from)
    if(t==null)throw Error('Disconnected blood supply at '+from)
    return {t,transit}
  })
}

export function circulation(spec:Pathway,initial:Readout) {
  const delays={female:arrival('female',spec),male:arrival('male',spec)}
  const after=spec.route==='study'||spec.process==='relative'||spec.process==='sugar'||spec.process==='ldl'||
    !!(initial.strength.plasma||initial.strength.lipid||initial.strength.amino)
  return (body:Body,d:Readout)=>{
    const v=d.strength
    const a=v.arterial??v.plasma??v.glucose??v.lipid??v.amino
    const metabolite=v.product??v.insulin??v.other
    const second=metabolite!=null?new Float32Array(models[body].length):undefined
    const levels=new Float32Array(models[body].length)
    for(const e of models[body]){
      const {from,pool,index}=e
      const {t,transit}=delays[body][index]
      const reached=after?1:Math.min(1,Math.max(0,(d.elapsed-t)/transit))
      let level=a
      if((from==='gut'||from==='portal')&&v.portal!=null)level=v.portal
      else if(pool==='vein'||from==='ra'||from==='rv')level=v.plasma??a
      levels[index]=(level??0)*reached
      if(second)second[index]=(metabolite??0)*reached
    }
    return {levels,products:second}
  }
}
