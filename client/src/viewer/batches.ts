import { Box3,BufferAttribute,type BufferGeometry,Matrix4,type Frustum } from 'three'

const block=384*3
const cache=new WeakMap<BufferGeometry,{
  position:BufferAttribute,index:BufferAttribute,version:number,select:ReturnType<typeof partition>
}>()

function partition(source:BufferGeometry,positions:Float32Array,index:Uint16Array|Uint32Array) {
  const boxes:Box3[]=[]
  for(let start=0;start<index.length;start+=block) {
    const end=Math.min(start+block,index.length)
    let lx=Infinity,ly=Infinity,lz=Infinity,hx=-Infinity,hy=-Infinity,hz=-Infinity
    for(let at=start;at<end;at++) {
      const i=index[at]*3,x=positions[i],y=positions[i+1],z=positions[i+2]
      lx=Math.min(lx,x);ly=Math.min(ly,y);lz=Math.min(lz,z)
      hx=Math.max(hx,x);hy=Math.max(hy,y);hz=Math.max(hz,z)
    }
    const box=new Box3()
    box.min.set(lx,ly,lz)
    box.max.set(hx,hy,hz)
    boxes.push(box)
  }
  const matrix=new Matrix4()
  const world=boxes.map(box=>box.clone())
  return (frustum:Frustum,pose:Matrix4)=>{
    if(!matrix.equals(pose)){
      matrix.copy(pose)
      for(let i=0;i<boxes.length;i++)world[i].copy(boxes[i]).applyMatrix4(matrix)
    }
    // Bridge small gaps to keep draw calls low without reordering translucent faces.
    let first=-1,last=0
    for(let i=0;i<world.length;i++){
      if(!frustum.intersectsBox(world[i]))continue
      if(first===-1)first=i
      else if(i-last>7){
        source.addGroup(first*block,(last-first)*block,0)
        first=i
      }
      last=i+1
    }
    if(first===-1)return true
    if(first===0&&last===boxes.length)return false
    source.addGroup(first*block,Math.min(index.length,last*block)-first*block,0)
    return true
  }
}

export function batches(geometry:BufferGeometry) {
  const index=geometry.index,p=geometry.attributes.position
  if(!index||index.count<block*24||geometry.groups.length||geometry.drawRange.start||geometry.drawRange.count<index.count||
    !(p instanceof BufferAttribute)||p.itemSize!==3||p.normalized||!(p.array instanceof Float32Array)||
    !(index.array instanceof Uint16Array||index.array instanceof Uint32Array))return
  const prior=cache.get(geometry)
  const version=p.version+index.version
  if(prior?.index===index&&prior.position===p&&prior.version===version)return prior.select
  const select=partition(geometry,p.array,index.array)
  cache.set(geometry,{index,position:p,version,select})
  return select
}
