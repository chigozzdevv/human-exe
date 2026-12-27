import { CylinderGeometry,DynamicDrawUsage,InstancedMesh,Matrix4,Object3D,Vector3,type Material } from 'three'
import anchors from '../../../../data/parameters/valves.json' with { type:'json' }
import type { Heart } from './surface.ts'
import { valves,type Fit } from './fit.ts'
import type { conduit } from './conduit.ts'

function papilla(){
  const g=new CylinderGeometry(1,1,1,28,24)
  const p=g.attributes.position
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i),t=p.getY(i)+.5
    const angle=Math.atan2(z,x)
    const relief=.08*Math.sin(angle*4+t*2)+.047*Math.sin(angle*9-t*3)
    const r=(1-.52*t+.16*Math.sin(Math.PI*t))*(1-.78*t**11)*(1+relief)
    p.setXYZ(i,(x*r+.27*Math.sin(t*Math.PI)),1.13*t-.10,z*r*.83)
  }
  g.computeVertexNormals()
  return g
}

export function chordae(heart:Heart,fit:Fit,paths:ReturnType<typeof conduit>[],muscle:Material,cord:Material){
  const fan=valves.flatMap(({into},i)=>{
    if(into==null)return []
    const pins=into===1?anchors.tricuspid:anchors.mitral
    const matrix=fit.transforms.get(into)!
    const leaf=paths[i].leaf!
    if(leaf.count!==pins.length)throw Error('Incompatible leaflet count')
    return pins.map(({region,vertex,crownMm},j)=>{
      const wall=heart.patches.find(v=>v.index===into&&v.region===region)
      if(!wall||vertex>=wall.geometry.attributes.position.count)throw Error('Missing papillary insertion')
      const base=new Vector3().fromBufferAttribute(wall.geometry.attributes.position,vertex)
      const crown=new Vector3().fromArray(crownMm).multiplyScalar(.001)
      const radius=base.distanceTo(crown)*.21
      return {matrix,leaf,base,crown,radius,contact:j*leaf.sector}
    })
  })
  const muscles=new InstancedMesh(papilla(),muscle,fan.length)
  const strands=new InstancedMesh(new CylinderGeometry(.68,1,1,8,1,true),cord,fan.length*12)
  for(const mesh of [muscles,strands]){
    mesh.frustumCulled=false
    mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    mesh.renderOrder=2
  }
  const axis=new Vector3(0,1,0),direction=new Vector3(),dummy=new Object3D(),world=new Matrix4()
  const a=new Vector3(),b=new Vector3(),joint=new Vector3(),tip=new Vector3(),root=new Vector3(),mid=new Vector3()
  function shape(start:Vector3,end:Vector3,r:number,center:boolean){
    direction.subVectors(end,start)
    dummy.scale.set(r,direction.length(),r)
    dummy.position.lerpVectors(start,end,center?.5:0)
    dummy.quaternion.setFromUnitVectors(axis,direction.normalize())
    dummy.updateMatrix()
    return dummy.matrix
  }
  function update(){
    let n=0
    for(const [i,{matrix,leaf,base,crown,radius,contact}]of fan.entries()){
      muscles.setMatrixAt(i,world.multiplyMatrices(matrix,shape(base,crown,radius,false)))
      root.copy(crown).applyMatrix4(matrix)
      for(const sign of [-1,1])for(const pair of [0,1]){
        const start=contact+sign*Math.round((.08+.20*pair)*leaf.sector)
        leaf.edge(start,a)
        leaf.edge(start+sign*Math.round(.114*leaf.sector),b)
        mid.lerpVectors(a,b,.5)
        tip.copy(root).addScaledVector(direction.subVectors(a,b),.064*sign)
        joint.lerpVectors(tip,mid,.46+.07*pair)
        strands.setMatrixAt(n++,shape(tip,joint,.000228,true))
        strands.setMatrixAt(n++,shape(joint,a,.000134,true))
        strands.setMatrixAt(n++,shape(joint,b,.000137,true))
      }
    }
    muscles.instanceMatrix.needsUpdate=true
    strands.instanceMatrix.needsUpdate=true
  }
  return {muscles,strands,fan,update,dispose(){
    for(const mesh of [muscles,strands]){
      mesh.geometry.dispose()
      mesh.dispose()
    }
  }}
}
