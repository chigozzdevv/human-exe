export type Timing=readonly [fraction:number,source:number][]

export function interval(clock:number[],t:number) {
  let i=0,high=clock.length
  while(i+1<high) {
    const j=(i+high)>>>1
    if(t>=clock[j])i=j
    else high=j
  }
  return i
}

export function fractionAt(t:number,points:Timing) {
  const end=points.findIndex(p=>p[1]>=t)
  if(end<0) return 1
  if(!end) return 0
  const [p,a]=points[end-1],[q,b]=points[end]
  return p+(q-p)*(t-a)/(b-a)
}

export function samplePair(a:number|null,b:number|null,t:number) {
  if(!t||t<0)return a
  if(t>=1)return b
  return a==null||b==null?null:a+t*(b-a)
}
