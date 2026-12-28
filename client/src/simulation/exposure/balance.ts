import disposition from '../../../../data/parameters/disposition.json' with {type:'json'}
import type { RecordedRun } from '../types.ts'

export interface Balance {
  pending:number
  central:number
  peripheral:number
  cleared:number
  rate:number
}

export function budget(tag:string|undefined,run:RecordedRun,released?:number[]) {
  if(!tag||!Object.hasOwn(disposition,tag))return
  const rows:number[][]=disposition[tag as keyof typeof disposition]
  const {time}=run
  if(!released||rows.length!==time.length||run.clock!=='hours')throw RangeError('Unmatched disposition '+tag)
  const rate=rows.slice(1).map((row,i)=>Math.max(0,(row[1]-rows[i][1])/(time[i+1]-time[i])))
  const peak=Math.max(...rate)
  if(!peak)throw RangeError('Missing clearance '+tag)
  return (i:number,j:number,t:number,release:number):Balance=>{
    const central=rows[i][0]+(rows[j][0]-rows[i][0])*t
    const cleared=rows[i][1]+(rows[j][1]-rows[i][1])*t
    const peripheral=release-central-cleared
    if(peripheral< -2e-8)throw RangeError('Unbalanced input '+tag)
    return {pending:1-release,central,peripheral:Math.max(0,peripheral),cleared,rate:(rate[i]??rate.at(-1)!)/peak}
  }
}

const percent=(n:number)=>Number((100*n).toFixed(2))+'%'
export function account(b:Balance){
  return 'Of this modeled input, '+percent(b.pending)+' is still to enter, '+percent(b.central)+
    ' is in the central compartment, '+percent(b.peripheral)+' is in the peripheral compartment and '+
    percent(b.cleared)+' has been cleared. Earlier doses are excluded. These compartments group tissues together.'
}
