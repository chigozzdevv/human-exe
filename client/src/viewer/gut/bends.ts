import { Vector3 } from 'three'

export function rings(group:Uint32Array) {
  if(group.length!==240*12*24) throw Error('Unexpected intestinal surface')
  const rows=Array.from({length:481},()=>[] as number[])
  for(let k=0;k<240;k++) for(let j=0;j<12;j++){
    const i=(k*12+j)*24
    rows[k*2].push(group[i],group[i+1])
    rows[k*2+1].push(group[i+5],group[i+2])
    if(k===239) rows[480].push(group[i+18],group[i+13])
  }
  return rows
}

function smooth(points:Vector3[],steps:number) {
  let result=points
  for(let step=0;step<steps;step++) result=result.map((p,i,a)=>
    i===0||i===a.length-1?p:p.clone().multiplyScalar(.5).addScaledVector(a[i-1],.25).addScaledVector(a[i+1],.25))
  return result
}

// A bend tighter than the local radius folds the wall back through its own lumen.
export function reconcileBends(points:Vector3[],groups:Uint32Array[]) {
  const walls=[rings(groups[2]),rings(groups[6])]
  const original=walls[0].map(row=>row.reduce((p,i)=>p.add(points[i]),new Vector3()).divideScalar(row.length))
  const centers=smooth(original,4)
  const segment=centers.slice(1).map((p,i)=>p.clone().sub(centers[i]))
  const tangent=centers.map((_,i)=>segment[Math.max(0,i-1)].clone().normalize()
    .add(segment[Math.min(i,segment.length-1)].clone().normalize()).normalize())
  const angles=Array.from({length:24},(_,i)=>[Math.cos(i*Math.PI/12),Math.sin(i*Math.PI/12)])
  const frame=smooth(walls[0].map((row,k)=>{
    const t=tangent[k],u=new Vector3(),v=new Vector3()
    row.forEach((index,j)=>{
      u.addScaledVector(points[index],angles[j][0])
      v.addScaledVector(points[index],angles[j][1])
    })
    return u.add(v.cross(t)).addScaledVector(t,-u.dot(t)).normalize()
  }),2)
  const limit=centers.map((_,k)=>{
    if(k===0||k===480) return 1
    const a=segment[k-1],b=segment[k]
    return .82*Math.min(a.length(),b.length())/Math.max(1e-8,2*Math.sin(a.angleTo(b)/2))
  })
  for(let k=1;k<480;k++){
    const t=tangent[k]
    const u=frame[k].clone().addScaledVector(t,-t.dot(frame[k])).normalize(),v=t.clone().cross(u)
    const max=Math.min(limit[k],limit[k-1]*1.12,limit[k+1]*1.12)
    const mean=walls.map(rows=>rows[k].reduce((sum,i)=>sum+original[k].distanceTo(points[i]),0)/24)
    for(let j=0;j<24;j++) {
      const [x,y]=angles[j]
      const radii=walls.map((rows,m)=>.38*points[rows[k][j]].distanceTo(original[k])+.62*mean[m])
      const scale=Math.min(1,max/radii[1])
      for(let m=0;m<2;m++) {
        const r=radii[m]*scale
        points[walls[m][k][j]].copy(centers[k]).addScaledVector(u,x*r).addScaledVector(v,y*r)
      }
    }
  }
}
