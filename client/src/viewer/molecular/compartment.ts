import { type BufferGeometry,type Color,Group,IcosahedronGeometry,Matrix4,SphereGeometry,Vector3 } from 'three'
import type { Scene } from '../../simulation/molecular/library.ts'
import { ease } from '../atlas/journey.ts'
import { scatter } from '../flow/particles.ts'
import { discPaint,discSurface,erythrocyte } from '../flow/erythrocyte.ts'
import { point,type Slide } from '../micro/slide.ts'
import { bilayerSurface,midplane } from './boundary.ts'
import { brush,contractile,junction,organelle } from './tissue.ts'
import { lysosome,lipidInterface,membraneSkeleton,secretoryGranules } from './cellular.ts'
import { patch } from './organelle.ts'
import { crowding } from './crowding.ts'

const micron=10000
export interface CellFrame {
  axis:Vector3
  transform:Matrix4
  width:number
  length:number
  tint:Color
  wall:BufferGeometry
  neighbors(limit:number):{transform:Matrix4,tint:Color}[]
}
const up=point(0,1,0)

function corpuscles(s:Slide,root:Group,inside:boolean){
  const bed=s.membrane(0x913a44,.32,1,.000089,{
    common:'uniform bool capillary;',
    fragment:'if(capillary&&gl_FrontFacing)discard;',
    color:`
      if(capillary){
        float fibers=fleck(P*vec3(.44,2.32,3.65)+1.32*a+.63*g);
        color=mix(color*(.66+.58*fibers+.17*light),vec3(.059,.031,.042),.46);
      }else{
        float ridge=.5+.5*cos(.0021*P.x+25.*a+13.*b);
        color*=.65+.34*ridge+.21*light;
      }
    `,
  })
  bed.uniforms.capillary={value:false}
  const wall=patch(72,62,(u,v)=>{
    const x=(u-.5)*534000,a=Math.PI*(v-.5)
    const r=54500+1250*Math.cos(.00013*x+14*a)+810*Math.sin(24*a-.00036*x)
    return point(x,r*Math.sin(a),-r*Math.cos(a))
  })
  const lining=s.put(wall,bed)
  lining.matrixAutoUpdate=false
  root.add(lining)
  const scale=new Matrix4().makeScale(micron,micron,micron)
  const relative=new Matrix4()
  const red=discPaint(s,0xc41b2f)
  const cell=erythrocyte(38)
  const cells=s.group(8,red,cell)
  const focus=inside?s.put(cell,s.membrane(0xc42533,.074,1,1.11,{
    ...discSurface,
    common:'uniform float cutDepth; varying float front;',
    vertex:'front=(modelViewMatrix*vec4(p.xyz,0.)).z;',
    fragment:'if(front>cutDepth)discard;',
    color:`
      ${discSurface.color}
      float edge=1.-smoothstep(0.,670.,abs(front-cutDepth));
      float face=fleck(14.*P+vec3(fleck(P)));
      color+=vec3(.28,.026,.012)*rim+vec3(.47,.137,.056)*edge;
      if(!gl_FrontFacing){
        float inner=fleck(4.*P+.43*face);
        color=color*(.43+.42*face)+vec3(.184,.024,.017)*inner;
      }
    `,
  })):undefined
  const interior=inside?crowding(s,true):undefined
  if(interior)root.add(interior.mesh)
  if(focus){
    focus.material.uniforms.cutDepth={value:41000}
    focus.scale.setScalar(micron)
    root.add(focus)
  }
  root.add(cells.mesh)
  const normal=point()
  return (clock:number,span:number,tracked?:CellFrame)=>{
    if(focus){
      const enter=1-ease(span,15000,97000)
      focus.material.uniforms.tint.value.set(tracked?.tint??0xc42533)
      if(tracked){
        normal.copy(tracked.axis).transformDirection(tracked.transform)
        if(normal.z<0)normal.negate()
        normal.lerp(point(.2,.36,.91),enter).normalize()
        focus.quaternion.setFromUnitVectors(up,normal)
        focus.scale.set(tracked.width,tracked.length,tracked.width).multiplyScalar(micron)
      }else focus.rotation.set(1.02+.02*Math.sin(clock),.48,.26)
      focus.material.uniforms.cutDepth.value=39000-41900*enter
      focus.visible=span>6200
      if(interior){
        interior.mesh.quaternion.copy(focus.quaternion)
        interior.mesh.scale.copy(focus.scale)
        interior.update(clock,enter*ease(span,1650,4750))
      }
    }
    cells.reset()
    const local=inside&&tracked
    bed.uniforms.capillary.value=!!local
    bed.uniforms.frequency.value=local?.89:.000089
    lining.geometry=local?local.wall:wall
    lining.matrixWorldNeedsUpdate=true
    red.uniforms.tint.value.setHex(local?0xffffff:0xc41b2f)
    if(local){
      lining.matrix.multiplyMatrices(scale,local.transform)
      if(span>7500)for(const v of local.neighbors(cells.mesh.instanceMatrix.count)){
        const i=cells.mesh.count++
        cells.mesh.setMatrixAt(i,relative.multiplyMatrices(lining.matrix,v.transform))
        cells.mesh.setColorAt(i,v.tint)
      }
      return
    }
    lining.matrix.identity()
    const shift=inside?0:4100*Math.sin(clock*1.14)
    for(const sign of [-1,1])for(let i=0;i<4;i++){
      const x=sign*((inside?72000:29400)+i*52000)+shift
      const tilt=sign*(1.23+.147*Math.sin(clock*.8+i*2.1))
      cells.add(x,3600*Math.cos(i+clock),-4400,micron,micron,micron,.37,i*.42,tilt)
    }
  }
}

function chromatin(s:Slide,root:Group){
  const spool=s.group(590,s.membrane(0x926795,.16,1,.077),new SphereGeometry(1,9,7))
  const strand=s.membrane(0x6fc0bd,.14,1,.052,{color:'color*=.71+.35*rim;'})
  root.add(spool.mesh)
  for(let j=0;j<8;j++){
    const points:Vector3[]=[]
    for(let i=0;i<64;i++){
      const t=i-32,u=t*.136+j*2.4
      const x=181*t,y=(j-3.5)*728+399*Math.sin(u)+374*Math.cos(u*.73)
      const z=-814-465*Math.cos(.234*t+j)-127*Math.sin(t*.58)
      spool.add(x,y,z,45,29,44,0,0,0,j%2?0xf5bab2:0xc496ed)
      for(let k=0;k<18;k++){
        const v=k/17
        const a=Math.PI*(3.36*v-.68)
        points.push(point(x+51*Math.cos(a),y+49*(v-.5),z+51*Math.sin(a)))
      }
    }
    root.add(s.line(points,9.4,strand,points.length,5).mesh)
  }
}

function filaments(s:Slide,root:Group,membrane:boolean){
  const fiber=s.membrane(0x457f87,.18,1,.014,{
    color:`
      float t=.49+.51*cos(.23*P.x+.047*P.z);
      color*=.62+.21*rim+.18*t;
    `,
  })
  const coat=s.membrane(0xb9755e,.11,1,.023,{
    color:'color*=.68+.37*rim+.25*light;',
  })
  const tubules=s.group(36,coat,new SphereGeometry(1,22,14))
  root.add(tubules.mesh)
  for(let i=0;i<21;i++){
    const path=Array.from({length:41},(_,j)=>{
      const x=502*(j-20)
      const z=-410-238*(i%11)+187*Math.sin(.0015*x+4*i)
      const y=membrane?midplane(x,z)-215-175*(i%16)+128*Math.sin(x*.002+i):
        (i%2?-1:1)*(287+i*191)+346*Math.sin(x*.001+i)+.18*x*Math.cos(i*7)
      return point(x,y,z)
    })
    root.add(s.line(path,30+6*scatter(i*73),fiber,84,7).mesh)
  }
  for(let i=0;i<36;i++){
    const x=18200*(scatter(i+191)-.5)
    const z=-630-2980*scatter(i+27)
    const r=210+362*scatter(i+699)
    const y=membrane?midplane(x,z)-r-874-3190*scatter(i+79):(i%2?-1:1)*(1260+3510*scatter(i+457))
    tubules.add(x,y,z,r,r,r*.92,i,i*.43)
  }
}

function coat(s:Slide,root:Group){
  const stems=s.group(1380,s.membrane(0x699b95,.17,1,.028),new SphereGeometry(1,7,5))
  const tips=s.group(1380,s.membrane(0xc8a076,.16,1,.057),new IcosahedronGeometry(1,1))
  root.add(stems.mesh,tips.mesh)
  for(let i=0;i<405;i++){
    let x=16500*(scatter(i+80)-.5)
    let z=-95-3490*scatter(i+701)
    if(x*x+z*z<237**2)continue
    let y=midplane(x,z)+14
    const k=1+Math.floor(scatter(i*6+26)*3)
    for(let j=0;j<k;j++){
      const size=54+87*scatter(i+584+43*j)
      const angle=.56*(scatter(i+481*j)-.5)
      const dx=-Math.sin(angle)*size,dy=Math.cos(angle)*size
      stems.add(x+dx,y+dy,z,15,size+5,15,0,0,angle)
      x+=2*dx
      y+=2*dy
      tips.add(x,y,z,24,29,21,angle,.54*i,.18*j)
    }
  }
}

export function compartment(s:Slide,{environment,vicinity}:Pick<Scene,'environment'|'vicinity'>,pivot:Vector3,{plane,radius=0,parent=s.scene}:{plane?:number,radius?:number,parent?:Group|typeof s.scene}){
  const root=new Group()
  root.position.copy(pivot)
  if(plane!=null)root.position.set(0,plane,0)
  const blood=environment==='plasma'||environment==='erythrocyte'
  const update=blood?corpuscles(s,root,environment==='erythrocyte'):undefined
  if(environment==='nucleus')chromatin(s,root)
  const embedded=plane!=null
  if(vicinity==='brush')brush(s,root,embedded,radius)
  if(vicinity==='muscle')contractile(s,root)
  if(vicinity==='endplate'||vicinity==='synapse')junction(s,root,vicinity==='endplate',embedded)
  if(vicinity==='presynaptic')junction(s,root,false,true,true)
  if(vicinity==='internal')organelle(s,root)
  if(vicinity==='redCell')membraneSkeleton(s,root)
  if(vicinity==='vesicle')lysosome(s,root)
  if(vicinity==='secretory'){
    secretoryGranules(s,root,embedded)
    if(!embedded)filaments(s,root,false)
  }
  if(vicinity==='emulsion')lipidInterface(s,root,radius+12)
  if(vicinity==='endothelium'||vicinity==='junction'){
    if(!embedded){
      root.position.y-=radius+39
      bilayerSurface(s,root,0,0xc8755d)
    }
    filaments(s,root,true)
    if(vicinity==='junction'){
      const facing=new Group()
      facing.position.y=86
      root.add(facing)
      bilayerSurface(s,facing,0,0xaa646f)
    }else coat(s,root)
  }
  if(!vicinity&&(environment==='membrane'||environment==='cytosol'))filaments(s,root,embedded)
  if(environment==='membrane'&&!vicinity)coat(s,root)
  if(environment==='extracellular'&&(!vicinity||vicinity==='lumen')){
    const tissue=s.membrane(0xa44a43,.31,1,.007,{
      color:'color*=.67+.16*light+.39*rim;',
    })
    for(const side of [-1,1]){
      const sheet=patch(326,48,(u,v)=>{
        const x=22400*(u-.5),z=-9840*v
        const folds=174*Math.sin(x*.0041+3*v)+82*Math.sin(x*.011+7*v)+49*Math.cos(x*.024+11*v)
        return point(x,side*(1380+.12*Math.abs(x)+folds+211*Math.sin(v*19)),z+39*Math.cos(x*.024))
      })
      root.add(s.put(sheet,tissue))
    }
  }
  parent.add(root)
  return (clock:number,span:number,tracked?:CellFrame,host?:string)=>{
    root.visible=span>(blood?1200:155)&&!(host==='plasma'&&environment==='plasma')
    if(root.visible)update?.(clock,span,tracked)
  }
}
