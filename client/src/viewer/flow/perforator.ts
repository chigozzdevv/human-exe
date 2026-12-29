import { BufferGeometry,Float32BufferAttribute,Matrix4,ShaderMaterial,Vector3 } from 'three'
import { noise } from '../texture.ts'
import { sampleLumen,type parcelField } from './volume.ts'
import type { VascularModel } from './routes.ts'
import type { cerebralRoute } from './cerebral.ts'
import { enclose,extension } from './plexus.ts'
import { neck,type Area } from './pial.ts'
import { joinWalls } from './seam.ts'

export function* perforator(network:VascularModel,route:ReturnType<typeof cerebralRoute>,trees:Area[]) {
  const cerebral=new Set(network.branches.filter(b=>[b.from,b.to].some(x=>x==='rBrain'||x==='lBrain')).map(b=>b.index))
  const original=network.fluid.geometry
  const triangles=original.index!.array
  const geometry=new BufferGeometry()
  const indices:number[]=[],positions:number[]=[],bindings:number[]=[]
  const from=new Map<number,number>()
  const p=new Vector3()
  const local=route.world.clone().invert()
  for(let i=0;i<network.labels.length;i++) {
    if(!cerebral.has(network.labels[i]))continue
    for(let j=0;j<3;j++) {
      const source=triangles[3*i+j]
      let index=from.get(source)
      if(index===undefined) {
        index=from.size
        bindings.push(network.address.getX(source),network.address.getY(source))
        from.set(source,index)
        const q=route.transform.toBrain(p.fromBufferAttribute(original.attributes.position,source))
        q.applyMatrix4(local).toArray(positions,positions.length)
      }
      indices.push(index)
    }
  }
  geometry.setIndex(indices)
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3))
  geometry.setAttribute('address',new Float32BufferAttribute(bindings,2))
  const {core,paths,zoomRange}=route
  const {inlet}=core.userData.pial
  let wall=geometry
  const collars:BufferGeometry[]=[]
  for(const [k,index] of zoomRange.entries()){
    yield
    const path=k===0?paths[0].slice(0,index+1):paths[0].slice(index)
    const stem=extension(path,k===0,core,inlet[k])
    const cut=joinWalls(wall,stem,false)
    stem.dispose()
    wall.dispose()
    wall=cut.wall
    collars.push(cut.tube)
  }
  yield
  const absolute=new Matrix4().makeScale(1e6,1e6,1e6).multiply(route.world)
  wall.applyMatrix4(absolute)
  const tube=enclose(core,collars,inlet)
  collars.forEach(s=>s.dispose())
  yield
  tube.applyMatrix4(absolute)
  const ends:BufferGeometry[][]=[]
  for(const tree of trees){
    const branches:BufferGeometry[]=[]
    for(const venous of [false,true]){
      yield
      const branch=neck(tree,venous)
      const junction=joinWalls(wall,branch,false)
      wall.dispose()
      branch.dispose()
      wall=junction.wall
      branches.push(junction.tube)
    }
    ends.push(branches)
  }
  const address=wall.attributes.address
  const flow=new Float32BufferAttribute(new Float32Array(address.count*4),4)
  wall.setAttribute('blood',flow)
  const {signal}=network
  function refresh(){
    for(let j=0;j<address.count;j++){
      const t=address.getX(j)
      const i=Math.floor(t),u=t-i
      const product=network.tracer.getX(i)
      if(!u)flow.setXYZW(j,signal.getX(i),signal.getY(i),signal.getZ(i),product)
      else{
        const k=i+1
        flow.setXYZW(j,signal.getX(i)*(1-u)+signal.getX(k)*u,
          signal.getY(i)*(1-u)+signal.getY(k)*u,signal.getZ(i)*(1-u)+signal.getZ(k)*u,product*(1-u)+network.tracer.getX(k)*u)
      }
    }
    flow.needsUpdate=true
  }
  return {wall,tube,refresh,cerebral,ends}
}

export function vesselMaterial(field:ReturnType<typeof parcelField>,bed?:number) {
  const small=bed!=null
  return new ShaderMaterial({
    transparent:true,depthTest:true,depthWrite:true,
    uniforms:{...field.uniforms,alpha:{value:0},clock:{value:0},parent:{value:0},product:{value:0},micro:{value:small},span:{value:1},extent:{value:1}},
    vertexShader:`
      attribute vec4 blood;
      ${small?'':'attribute vec2 address;'}
      flat varying float channel;
      uniform float extent;
      varying vec4 level;
      varying vec3 eyeNormal,rest;
      varying float depth;
      void main(){
        level=blood;
        channel=${small?bed+'.':'address.y'};
        eyeNormal=normalMatrix*normal;
        rest=position;
        vec4 v=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*v;
        depth=gl_Position.z*.5*extent;
      }`,
    fragmentShader:noise+sampleLumen+`
      flat varying float channel;
      varying vec4 level;
      varying vec3 eyeNormal,rest;
      varying float depth;
      uniform float alpha,clock,parent,product,span,extent;
      uniform bool micro;
      void main(){
        float scaled=abs(depth)/max(span,.00045);
        float focus=1.-smoothstep(.53,2.93,scaled);
        float local=1.-smoothstep(.006,.08,span);
        float detail=fleck(rest*.0184);
        float grain=fleck(rest*.056);
        float border=1.-smoothstep(.013,.059,abs(detail-.53));
        vec3 n=gradient(normalize(eyeNormal),local*(.27*grain+.14*border));
        float lit=max(0.,dot(n,normalize(vec3(-.53,.7,.61))));
        float center=abs(n.z);
        float wave=micro?.5+.5*cos(level.x*2416.-clock*3.41):level.x;
        float a=micro?parent:level.y, b=micro?product:level.w;
        vec3 blood=mix(vec3(.147,.27,.47),vec3(.694,.111,.108),level.z);
        vec3 amber=vec3(.97,.62,.26),violet=vec3(.69,.52,.89);
        vec3 dye=mix(amber,violet,b/max(.0001,a+b));
        vec2 ink=suspended(extent,channel);
        float fluid=smoothstep(.19,.91,center);
        vec3 base=mix(blood,dye,(.19+.25*wave)*min(1.,a+b)*fluid);
        base=mix(base,mix(amber,violet,ink.y),.73*ink.x*fluid);
        float fade=micro?.46*level.y:0.;
        vec3 color=base*(.57+.47*lit+.085*wave)+vec3(.47,.42,.39)*highlight(n);
        color+=.041*wave*center+local*(.058*border+.114*(detail-.5)+.074*(grain-.5));
        float opacity=alpha*focus*(1.-fade)*(.71+.23*center);
        if(opacity<.01)discard;
        gl_FragColor=vec4(color,opacity);
      }`,
  })
}
