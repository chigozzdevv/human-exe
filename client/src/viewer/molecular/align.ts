import { Quaternion,Vector3 } from 'three'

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
