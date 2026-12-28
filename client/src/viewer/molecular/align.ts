import { Quaternion,Vector3 } from 'three'
import type { Difference } from '../../simulation/molecular/changes.ts'
import type { Structure } from '../../simulation/molecular/library.ts'

function dominant(matrix:number[][]){
  const basis=matrix.map((row,i)=>row.map((_,j):number=>i===j?1:0))
  for(let n=0;n<48;n++){
    let i=0,j=1
    for(let a=0;a<4;a++)for(let b=a+1;b<4;b++)
      if(Math.abs(matrix[a][b])>Math.abs(matrix[i][j])){i=a;j=b}
    if(Math.abs(matrix[i][j])<1e-10)break
    const angle=.5*Math.atan2(2*matrix[i][j],matrix[j][j]-matrix[i][i])
    const c=Math.cos(angle),s=Math.sin(angle)
    function turn(row:number[]){
      const a=row[i],b=row[j]
      row[i]=c*a-s*b
      row[j]=s*a+c*b
    }
    for(const row of matrix)turn(row)
    for(const row of basis)turn(row)
    for(let k=0;k<4;k++){
      const a=matrix[i][k],b=matrix[j][k]
      matrix[i][k]=c*a-s*b
      matrix[j][k]=s*a+c*b
    }
  }
  let best=0
  for(let i=1;i<4;i++)if(matrix[i][i]>matrix[best][best])best=i
  const [w,x,y,z]=basis.map(row=>row[best])
  return new Quaternion(x,y,z,w).normalize()
}

export function register(before:Vector3[],after:Vector3[],pairs:number[][]){
  const left=new Vector3(),right=new Vector3()
  for(const [i,j] of pairs){
    left.add(before[i])
    right.add(after[j])
  }
  left.divideScalar(pairs.length)
  right.divideScalar(pairs.length)
  const cross=Array.from({length:3},()=>[0,0,0])
  for(const [i,j] of pairs){
    const a=after[j].clone().sub(right)
    const b=before[i].clone().sub(left)
    for(let x=0;x<3;x++)for(let y=0;y<3;y++)cross[x][y]+=a.getComponent(x)*b.getComponent(y)
  }
  // Horn's quaternion fit preserves the handedness of each deposited conformer.
  const [[a,b,c],[d,e,f],[g,h,i]]=cross
  const rotation=dominant([
    [a+e+i,f-h,g-c,b-d],
    [f-h,a-e-i,b+d,c+g],
    [g-c,b+d,-a+e-i,f+h],
    [b-d,c+g,f+h,-a-e+i],
  ])
  for(const position of after)position.sub(right).applyQuaternion(rotation).add(left)
  return rotation
}

export function faceChanges(models:Structure[],layouts:Vector3[][],changes:Difference[]){
  const pairs=layouts.flatMap((positions,k)=>{
    const focus=new Set([...changes[k-1]?.second??[],...changes[k]?.first??[]])
    const heavy=positions.map((_,i)=>models[k].atoms[i][0]!=='H')
    const edges=models[k].bonds.filter(([a,b])=>focus.has(a)&&focus.has(b))
    return positions.flatMap((p,i)=>{
      if(!heavy[i])return []
      return positions.flatMap((q,j)=>{
        if(i===j||heavy[j]&&j<i)return []
        const marked=focus.has(i)||focus.has(j)
        if(!heavy[j]&&!marked)return []
        const delta=p.clone().sub(q)
        const squared=delta.lengthSq()
        const bond=edges.some(([a,b])=>a===i&&b===j||a===j&&b===i)
        return [{delta,squared,bond,weight:heavy[j]?marked?2.8:.147:.31}]
      })
    })
  })
  const forward=new Vector3(0,0,1),eye=forward.clone(),best=forward.clone()
  let score=Infinity
  for(let i=0;i<192;i++){
    const z=1-i/214
    const r=Math.sqrt(1-z*z)
    eye.set(r*Math.sin(2.4*i),r*Math.cos(2.4*i),z)
    let loss=2.4*(1-z)
    for(const {delta,squared,bond,weight} of pairs){
      const depth=delta.dot(eye)**2
      if(bond){
        const ratio=depth/squared
        loss+=10*ratio+50*Math.max(0,ratio-.39)
      }
      loss+=weight*Math.max(0,1.23-squared+depth)
      if(loss>=score)break
    }
    if(loss<score){best.copy(eye);score=loss}
  }
  const rotation=new Quaternion().setFromUnitVectors(best,forward)
  for(const positions of layouts)for(const p of positions)p.applyQuaternion(rotation)
}
