import {
  type BufferGeometry,CatmullRomCurve3, Curve, FrontSide, InstancedMesh, Mesh, MeshStandardMaterial, Object3D,
  ShaderMaterial, TubeGeometry, Vector3,type Scene,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { erythrocyte } from '../flow/erythrocyte.ts'
import { fraction,scatter } from '../flow/particles.ts'
import { perfusion,type Segment } from '../flow/pressure.ts'
import type { connections } from './return.ts'
import { noise } from '../texture.ts'
import type { registerVillus } from './villus.ts'

type Port=ReturnType<typeof registerVillus>

class Course extends Curve<Vector3>{
  path:CatmullRomCurve3
  lo:number
  hi:number
  constructor(path:CatmullRomCurve3,lo:number,hi:number){
    super()
    this.path=path
    this.lo=lo
    this.hi=hi
  }
  getPoint(t:number,p=new Vector3()){
    return this.path.getPointAt(this.lo+t*(this.hi-this.lo),p)
  }
  override getPointAt(t:number,p=new Vector3()){return this.getPoint(t,p)}
}

type Pipe=Segment&{path:Curve<Vector3>,start:number,radius:number}

export function villousBed(tap:Port) {
  const trunk=tap.capillary
  const joints:Vector3[]=[],edges:Pipe[]=[]
  const angles=[.048,.104,.159,.21,.283,.345,.42]
  const fork=angles.map(t=>joints.push(trunk.getPointAt(t))-1)
  const join=angles.map(t=>joints.push(trunk.getPointAt(1-t))-1)
  const inlet=joints.push(trunk.getPointAt(0))-1
  const outlet=joints.push(trunk.getPointAt(1))-1
  function pipe(a:number,b:number,radius:number,path:Curve<Vector3>){
    edges.push({a,b,path,length:path.getLength(),radius,flow:0,start:a})
  }
  const levels=[0,...angles,.58,...angles.slice(0,-1).reverse().map(t=>1-t),1]
  const main=[inlet,...fork,...join.slice().reverse(),outlet]
  for(let i=1;i<main.length;i++)pipe(main[i-1],main[i],5.65,new Course(trunk,levels[i-1],levels[i]))
  const row:number[][]=[]
  function connect(a:number,b:number,seed:number) {
    const left=joints[a],right=joints[b]
    const mid=left.clone().lerp(right,.5)
    const normal=new Vector3(mid.x,0,mid.z).normalize()
    const axis=new Vector3().subVectors(right,left).normalize().cross(normal)
    const bow=left.distanceTo(right)*.21
    const point=(t:number,n:number)=>left.clone().lerp(right,t).addScaledVector(normal,1.8)
      .addScaledVector(axis,bow*(scatter(n)*1.6-.8))
    pipe(a,b,3.28+.48*scatter(seed),new CatmullRomCurve3([left,point(.32,seed+1),point(.68,seed+2),right]))
  }
  for(let i=0;i<angles.length;i++){
    const start=joints[fork[i]],end=joints[join[i]]
    const ids=[fork[i]]
    for(let j=1;j<6;j++){
      const seed=i*104+j*7
      const t=(j+.39*(scatter(seed)-.5))/6
      const angle=t*Math.PI
      const v=new Vector3(-Math.cos(angle)*(46-4*t+4*scatter(seed+1)),
        start.y+(end.y-start.y)*t+33*(scatter(seed+2)-.5),
        9-(43+scatter(seed+3)*5)*Math.sin(angle))
      ids.push(joints.push(v)-1)
    }
    ids.push(join[i])
    for(let j=1;j<ids.length;j++) {
      if(i>0&&j<6&&((j+i)%2===1||j===4))connect(row[i-1][j],ids[j],i*47+j)
      if((j+i)%4!==0||i===0||i===angles.length-1||!(i%2))
        connect(ids[j-1],ids[j],231+i*17+j)
    }
    row.push(ids)
  }
  const pressure=Float64Array.from(joints,v=>.5-v.x/145)
  const choose=perfusion(edges,pressure,inlet,outlet)
  const byPair=new Map(edges.map(e=>[e.a*joints.length+e.b,e]))
  function route(seed:number){
    const links:Pipe[]=[],time=[0]
    let i=inlet
    while(i!==outlet) {
      const j=choose(i,scatter(seed*397+links.length+101))
      const link=byPair.get(i*joints.length+j)!
      links.push(link)
      time.push(time.at(-1)!+link.length*(link.radius/5.65)**2/Math.max(.023,link.flow))
      i=j
      if(links.length>joints.length)throw Error('Loop in villus capillary bed')
    }
    const duration=time.at(-1)!
    function point(t:number,p=new Vector3()) {
      const z=t*duration
      let i=0
      while(i+1<links.length&&z>time[i+1])i++
      const u=(z-time[i])/(time[i+1]-time[i])
      const link=links[i]
      link.path.getPointAt(link.start===link.a?u:1-u,p)
      return link.radius
    }
    return {links,duration,point}
  }
  return {joints,edges,inlet,outlet,pressure,route}
}

function endothelium(attachment:import('../micro/registration.ts').Attachment){
  return new ShaderMaterial({
    side:FrontSide,depthWrite:false,transparent:true,uniforms:attachment.uniforms,
    vertexShader:`
      ${attachment.common}
      varying vec3 N,P;
      void main(){
        N=normalMatrix*normal;
        P=position;
        vec4 p=vec4(position,1.);
        ${attachment.vertex}
        gl_Position=projectionMatrix*modelViewMatrix*p;
      }`,
    fragmentShader:noise+`
      varying vec3 N,P;
      void main(){
        float cells=fleck(P*.139);
        float membrane=1.-smoothstep(.013,.063,abs(cells-.49));
        vec3 n=gradient(normalize(N),cells*.17+membrane*.13);
        float rim=pow(1.-abs(n.z),1.47);
        float key=max(0.,dot(n,normalize(vec3(-.31,.62,.7))));
        vec3 wall=mix(vec3(.34,.029,.066),vec3(.97,.37,.31),.53*key+.31*cells+.16*membrane);
        gl_FragColor=linearToOutputTexel(sRGBTransferEOTF(vec4(wall+highlight(n)+vec3(.26,.17,.1)*rim,.39+.61*rim+.15*membrane)));
      }`,
  })
}

function branches(scene:Scene,tap:Port){
  const count=984
  const cells=new InstancedMesh(erythrocyte(11),new MeshStandardMaterial({color:0xd4152c,roughness:.41}),count)
  cells.frustumCulled=false
  scene.add(cells)
  const obj=new Object3D(),p=new Vector3()
  const streams=Array.from({length:count},(_,i)=>{
    const outward=i%4!==3
    const curve=outward?tap.outlet:tap.inlet
    const radius=outward?tap.drain:tap.feeder
    const start=(outward?146:68)/curve.getLength()
    const speed=370*(.92+scatter(i+4)*.15)/curve.getLength()
    const a=i*2.39996
    return {outward,curve,radius,start,speed,x:Math.cos(a),y:Math.sin(a),r:Math.sqrt(scatter(i*19+2))}
  })
  return function update(clock:number,bend?:(v:Vector3)=>Vector3){
    for(const [i,s] of streams.entries()){
      const t=fraction((s.outward?clock:-clock)*s.speed+scatter(i*37+3))
      const u=s.start+t*(1-s.start)
      const v=s.outward?u:1-u
      s.curve.getPointAt(v,obj.position)
      s.curve.getPointAt(Math.min(1,v+.001),p)
      obj.lookAt(p)
      const radius=(s.radius(u)-4.32)*s.r
      obj.translateX(radius*s.x)
      obj.translateY(radius*s.y)
      obj.rotateZ(i*2.71+clock*.74)
      obj.rotateX(.44+.8*s.r)
      bend?.(obj.position)
      obj.updateMatrix()
      cells.setMatrixAt(i,obj.matrix)
    }
    cells.instanceMatrix.needsUpdate=true
  }
}

export function circulation(scene:Scene,tap:Port,ports:ReturnType<typeof connections>,attachment:import('../micro/registration.ts').Attachment) {
  const advance=branches(scene,tap)
  const net=villousBed(tap)
  const lining=endothelium(attachment)
  const pipes:BufferGeometry[]=net.edges.filter(e=>!(e.path instanceof Course)).map(edge=>new TubeGeometry(edge.path,21,edge.radius,9))
  pipes.push(new TubeGeometry(tap.capillary,230,5.65,17),ports.into,ports.out)
  for(const pipe of pipes)pipe.deleteAttribute('uv')
  const shell=new Mesh(mergeGeometries(pipes),lining)
  for(const g of pipes)g.dispose()
  shell.renderOrder=4
  scene.add(shell)
  const cells=new InstancedMesh(erythrocyte(19),new MeshStandardMaterial({color:0xe11c35,roughness:.32}),164)
  cells.frustumCulled=false
  const routes=Array.from({length:cells.count},(_,i)=>net.route(i))
  const pivot=new Object3D(),q=new Vector3()
  const approach=Math.min(.11,68/tap.inlet.getLength()),leave=Math.min(.11,146/tap.outlet.getLength())
  scene.add(cells)
  function update(clock:number,bend?:(v:Vector3)=>Vector3){
    advance(clock,bend)
    for(const [i,route]of routes.entries()){
      const t=fraction(scatter(230+i)+clock*370/(route.duration+214))
      const sample=(at:number,p:Vector3)=>{
        if(at<68){tap.inlet.getPointAt(1-approach*(1-at/68),p);return 6.4}
        if(at<68+route.duration)return route.point((at-68)/route.duration,p)
        tap.outlet.getPointAt(leave*(at-68-route.duration)/146,p)
        return 7
      }
      const time=t*(route.duration+214)
      const r=sample(time,pivot.position)
      sample(time+1.4,q)
      pivot.lookAt(q)
      const narrow=Math.min(1,r/4.45)
      pivot.rotateZ(i*1.41+clock*.49)
      pivot.rotateX(.36+.66*narrow+.35*Math.sin(i+clock*2))
      pivot.scale.set(narrow,narrow,1.09)
      bend?.(pivot.position)
      pivot.updateMatrix()
      cells.setMatrixAt(i,pivot.matrix)
    }
    cells.instanceMatrix.needsUpdate=true
  }
  return {update}
}
