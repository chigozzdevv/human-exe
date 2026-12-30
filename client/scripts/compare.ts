import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { drinkModel } from '../src/simulation/drink/model.ts'
import { checkpoints, summary } from '../src/simulation/kinetics.ts'
import { settings } from '../src/simulation/oral.ts'
import { edgeIndex } from '../src/simulation/transport.ts'

const { input } = drinkModel('caffeine')

type Series={Values:number[],Unit:string}
type Observations={Name:string,BaseGrid:Series,Columns:Series[]}
type Process={InternalName:string,Parameters:{Name:string,Value:number,Unit?:string}[]}
type Study={ObservedData:Observations[],Compounds:{Processes:Process[]}[]}
const arm=edgeIndex('lPalm','lConfluence')
const config=input()
const mlKg=config.litres/70
const round=(x:number)=>+x.toFixed(4)
const clearance=Math.LN2*config.litres*1000/(60*config.halfLife)

function peripheral(weight:number) {
  const serving={...config.serving,sips:1}
  const bolus=checkpoints(settings({...config,litres:weight*mlKg,serving}))
  return function predict(dose:number,seconds:number,minutes:number) {
    let concentration=0
    for(let i=0;i<seconds&&i<minutes*60;i++){
      const sample=bolus.at(minutes*60-i)
      concentration+=sample.read(arm+summary)/5
    }
    return dose*concentration/seconds
  }
}

function highest(minutes:number[],mgL:number[]){
  const maximum=Math.max(...mgL)
  return {peak:round(maximum),minutes:round(minutes[mgL.indexOf(maximum)])}
}

const nearTime=[0,10,20,30,40,60,90,120,240,480,720]
const canned=peripheral(58.86)
const venous=nearTime.map(t=>canned(96.34,60,t+1))
const auc=venous.slice(1).reduce((sum,v,j)=>sum+(v+venous[j])*(nearTime[j+1]-nearTime[j])/120,0)
console.log('Teekachunhatean 2013, oral group, n = 11, fasting, 180 mL, 96.34 mg, 1 min intake, water chase.')
console.log('Observed vs modelled Cmax (mg/L), Tmax (minutes after intake), AUC to 12 h (mg·h/L)',{
  observed:{peak:2.47,minutes:26.4,auc:13.05},estimated:{...highest(nearTime,venous),auc:round(auc)}})
console.log('Milk, sugar and water chase are outside the model. Both studies use the same water-based transfer constants.')
const sample=[0,5,10,20,40,60,90,120,240,480]
const coffee=peripheral(74)
console.log('White 2016, n = 24, fasting, 160 mg in 450 mL. Mean observed and modelled peaks on the study grid, mg/L and minutes.')
for(const [name,duration,peak,time] of [
  ['Hot coffee',20,3.74,59],['Cold coffee',2,3.64,62],['Cold coffee',20,3.56,64],
  ['Sugar-free energy drink',2,3.36,70],['Sugar-free energy drink',20,3.14,82],
] as const){
  const model=highest(sample,sample.map(t=>coffee(160,duration*60,t)))
  console.log(name,duration,{observed:[peak,time],estimated:[model.peak,model.minutes],relative:round(model.peak/peak-1)})
}
console.log('One simulated individual at mean weight. Uniform intake, common water emptying, no temperature or ingredient effects.')
console.log('Reference renal and total clearance in mL/min/kg',round(clearance*config.solute.renalShare/70),round(clearance/70))

function compare(path:string) {
  const file=readFileSync(path)
  if(createHash('sha256').update(file).digest('hex')!=='ffeb5682a1d04168984e11c88370a3c0cc12c4a02e16519dc2e6c6d8da0959c3')
    throw Error('Expected Open Systems Pharmacology Caffeine-Model.json at 834013accafac0b92527ad4b1e89e99f9da03023')
  const study:Study=JSON.parse(file.toString('utf8'))
  console.log('Open Systems Pharmacology input parameters')
  for(const p of study.Compounds[0].Processes)for(const {Name,Value,Unit} of p.Parameters)
    console.log(p.InternalName,Name,Value,Unit??'')
  console.log('Kaplan 1997 from the OSP input. High-dose stress test with a dissolved bolus, 60 kg, linear clearance.')
  const predict=peripheral(60)
  for (const dose of [250,500]){
    const data=study.ObservedData.find(x=>x.Name==='Kaplan_et_al-1997.'+dose+'mg')!
    if(data.Columns[0].Unit!=='mg/l'||data.BaseGrid.Unit!=='h')throw Error('Unknown study units')
    const time=data.BaseGrid.Values.map(h=>60*h)
    const actual=data.Columns[0].Values
    const model=time.map(t=>predict(dose,1,t))
    const mean=(f:(v:number,i:number)=>number)=>actual.map(f).reduce((a,b)=>a+b,0)/time.length
    console.log(data.Name,{
      n:time.length,observed:highest(time,actual),estimated:highest(time,model),
      rmse:round(Math.sqrt(mean((v,i)=>(v-model[i])**2))),
      foldError:round(Math.exp(mean((v,i)=>Math.abs(Math.log(v/model[i]))))),
    })
  }
  console.log('The observed concentrations come from the model file. No PK-Sim predictions or matched individual records were used.')
}
if(process.argv[2])compare(process.argv[2])
