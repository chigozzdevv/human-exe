import { compound,correspondence,type Compound } from './library.ts'

function neighborhood(model:Compound){
  const edges=model.atoms.map(()=>new Map<number,number>())
  for(const [i,j,n] of model.bonds){
    edges[i].set(j,n)
    edges[j].set(i,n)
  }
  return edges
}

export interface Difference {
  first:Set<number>
  second:Set<number>
  preserved:number
  description:string
}
const measurements=new Map<string,Difference>()
export function difference(before:string,after:string):Difference {
  const key=before+'/'+after
  const cached=measurements.get(key)
  if(cached)return cached
  const a=compound(before),b=compound(after),pairs=correspondence(before,after)
  const first=new Set<number>(),second=new Set<number>()
  const start=neighborhood(a),end=neighborhood(b)
  const forward=new Map(pairs.map(([i,j])=>[i,j])),reverse=new Map(pairs.map(([i,j])=>[j,i]))
  const group=(m:Compound,i:number,j:number,n:number)=>[String(m.atoms[i][0]),String(m.atoms[j][0])].sort().join(['','–','=','≡'][n])
  const details=new Set<string>()
  for(const [i,j] of pairs){
    for(const [x,n] of start[i]){
      const y=forward.get(x)
      if(y==null&&a.atoms[x][0]!=='H'){
        first.add(x).add(i)
        second.add(j)
        details.add(group(a,i,x,n)+' lost')
      }
      if(y==null||x<i||n===end[j].get(y))continue
      first.add(i).add(x)
      second.add(j).add(y)
      const to=end[j].get(y)
      details.add(group(a,i,x,n)+(to?' becomes '+group(a,i,x,to):' lost'))
    }
    for(const [y,n] of end[j]){
      const x=reverse.get(y)
      if(b.atoms[y][0]==='H'||x!=null&&(x<i||start[i].has(x)))continue
      second.add(j).add(y)
      first.add(i)
      if(x!=null)first.add(x)
      details.add(group(b,j,y,n)+' added')
    }
  }
  if(!details.size)throw Error('No change in heavy-atom connectivity for '+key)
  const description='The highlights mark bond changes at the shared part of the two structures ('+[...details].join(', ')+').'
  const result={first,second,preserved:pairs.length,description}
  measurements.set(key,result)
  return result
}
