import { Triangle,Vector3,type Mesh,type OrthographicCamera,type WebGLRenderer,type WebGLRenderTarget } from 'three'
import { particles,seed } from './particles.ts'

export function columns(mesh:Mesh) {
  const {index,attributes:{position}}=mesh.geometry
  const lines=new Map<string,{y:number,z:number,hits:number[]}>()
  const [a,b,c,q,v]=Array.from({length:5},()=>new Vector3())
  const step=.0024
  mesh.updateMatrixWorld()
  const count=index?.count??position.count
  const get=(i:number,p:Vector3)=>p.fromBufferAttribute(position,index?.getX(i)??i).applyMatrix4(mesh.matrixWorld)
  for(let i=0;i<count;i+=3){
    get(i,a);get(i+1,b);get(i+2,c)
    const x=a.x,r=b.x,s=c.x
    a.x=b.x=c.x=0
    const top=Math.max(a.y,b.y,c.y)/step,end=Math.max(a.z,b.z,c.z)/step
    for(let j=Math.ceil(Math.min(a.y,b.y,c.y)/step);j<=top;j++)
      for(let k=Math.ceil(Math.min(a.z,b.z,c.z)/step);k<=end;k++){
        q.set(0,j*step,k*step)
        if(!Triangle.getBarycoord(q,a,b,c,v)||v.x<0||v.y<0||v.z<0)continue
        const key=j+' '+k
        if(!lines.has(key))lines.set(key,{y:q.y,z:q.z,hits:[]})
        lines.get(key)!.hits.push(x*v.x+r*v.y+s*v.z)
      }
  }
  const pieces=[]
  for(const {y,z,hits} of lines.values()){
    if(hits.length%2)continue
    hits.sort((a,b)=>a-b)
    for(let i=0;i<hits.length;i+=2){
      const left=hits[i],right=hits[i+1]
      if(right-left>.001)pieces.push({left,right,y,z})
    }
  }
  return pieces
}

export function ventricles(mesh:Mesh) {
  const volume=columns(mesh)
  if(!volume.length)throw RangeError('Ventricular space unavailable')
  const dye=particles(volume.length,false)
  const p=new Vector3()
  function draw(renderer:WebGLRenderer,camera:OrthographicCamera,out:WebGLRenderTarget|null,clock:number,level:number) {
    dye.begin(renderer.domElement.height,renderer.getPixelRatio(),1.7,8.4)
    for(const [i,{y,z,left,right}] of volume.entries()){
      const u=.5+.406*Math.sin(2.54*clock+i*2.4+.33*Math.cos(5.3*clock+i))
      p.set(left+u*(right-left),y,z)
      dye.add(p,.0016,(.27+.67*seed(i))*level)
    }
    dye.end()
    const clear=renderer.autoClear
    renderer.setRenderTarget(out)
    renderer.autoClear=false
    try{renderer.render(dye.points,camera)}finally{renderer.autoClear=clear;renderer.setRenderTarget(null)}
  }
  return {draw,dispose:dye.dispose}
}
