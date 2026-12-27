import {
  BufferGeometry,DoubleSide,Float32BufferAttribute,Group,InstancedMesh,Matrix4,ShaderMaterial,Vector3,
} from 'three'
import { ease } from '../atlas/journey.ts'
import { noise } from '../texture.ts'

function septa(){
  const points:number[]=[],index:number[]=[],rim:number[]=[],centers:number[]=[]
  const corners:Vector3[]=[]
  const normals=[new Vector3(1,0,0),new Vector3(0,1,0),new Vector3(0,0,1)]
  for(const i of [-1,1])for(const j of [-1,1]){
    normals.push(new Vector3(i*.5,j*.5,.5))
    for(let a=0;a<3;a++)for(let b=0;b<3;b++)if(a!==b){
      corners.push(new Vector3().setComponent(a,.5*i).setComponent(b,.25*j))
    }
  }
  // Each pair of neighbouring air spaces shares a single septum.
  for(const along of normals){
    const center=along.clone().multiplyScalar(.5)
    const edge=corners.filter(p=>p.dot(along)===along.lengthSq()/2)
    const u=edge[0].clone().sub(center).normalize(),v=along.clone().cross(u).normalize()
    const angle=(p:Vector3)=>Math.atan2(p.dot(v),p.dot(u))
    edge.sort((a,b)=>angle(a)-angle(b))
    function vertex(p:Vector3,f:number){
      p.toArray(points,points.length)
      center.toArray(centers,centers.length)
      return rim.push(f)-1
    }
    const middle=vertex(center,0)
    let row:number[]=[]
    for(const f of [.71,1]){
      const next=edge.map(p=>vertex(center.clone().lerp(p,f),f))
      for(let j=0;j<edge.length;j++){
        const k=(j+1)%edge.length
        if(!row.length)index.push(middle,next[j],next[k])
        else index.push(row[j],next[j],next[k],row[j],next[k],row[k])
      }
      row=next
    }
  }
  const geometry=new BufferGeometry()
  geometry.setIndex(index)
  geometry.setAttribute('position',new Float32BufferAttribute(points,3))
  geometry.setAttribute('center',new Float32BufferAttribute(centers,3))
  geometry.setAttribute('rim',new Float32BufferAttribute(rim,1))
  return geometry
}

function sheet(pitch:number,scale:number,cells:number){
  const material=new ShaderMaterial({
    transparent:true,depthTest:true,depthWrite:true,side:DoubleSide,forceSinglePass:true,
    uniforms:{pitch:{value:pitch},opacity:{value:0},reach:{value:scale}},
    vertexShader:`
      uniform float pitch;
      attribute float rim;
      attribute vec3 center;
      varying vec3 p,eye;
      varying float seed,edge;
      void main(){
        vec3 origin=instanceMatrix[3].xyz;
        vec3 pos=origin+position;
        vec3 key=fract(8.*(origin+center)*.1031);
        key+=dot(key,key.zyx+31.32);
        seed=fract((key.x+key.y)*key.z);
        vec3 shift=.25*sin(pos.yzx*1.19+.51*cos(pos.zxy))+.19*cos(pos.zxy*1.46);
        vec3 corner=fract(pos*vec3(2.97,4.71,2.27)+pos.yzx*2.23);
        shift+=.143*(corner-.5);
        float bend=(seed-.66)*(1.-rim)*.63;
        vec3 rotated=pos+shift+center*bend;
        rotated.xy=mat2(.835,.55027,-.55027,.835)*rotated.xy;
        rotated.yz=mat2(.767,.6416,-.6416,.767)*rotated.yz;
        rotated.zx=mat2(.901,.4338,-.4338,.901)*rotated.zx;
        p=pitch*rotated;
        edge=rim;
        eye=mat3(modelViewMatrix)*p/length(modelViewMatrix[2].xyz);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        gl_Position.z=.978*gl_Position.w+.02*gl_Position.z;
      }`,
    fragmentShader:noise+`
      uniform float pitch,opacity,reach;
      varying vec3 p,eye;
      varying float seed,edge;
      void main(){
        float extent=length(p);
        float z=eye.z;
        float front=1.-smoothstep(-.086,.13,(z-.029*extent)/pitch);
        float room=smoothstep(183.,314.,extent);
        float base=opacity*room*front*(1.-smoothstep(.74*reach,reach,extent));
        if(base<.01)discard;
        float detail=fleck(p*.012);
        float grain=fleck(p*.184);
        float wave=fleck(p*.059+vec3(detail));
        float border=edge+.267*(detail-.46)+.051*grain;
        float ring=smoothstep(.72,1.02,border);
        float fiber=pow(max(0.,1.-abs(wave*2.-1.)),5.);
        float opening=seed>.58?.39+.27*seed:.046;
        float core=smoothstep(opening-.06,opening+.013,border);
        if(core<.02)discard;
        float lip=exp(-26.*abs(opening+.04-border))+.77*ring;
        float h=.16*fiber+.11*wave+.16*grain+.32*lip+.16*ring;
        vec3 n=normalize(cross(dFdx(eye),dFdy(eye)));
        n=gradient(n,h);
        float light=.53+.35*dot(n,normalize(vec3(-.43,.72,.61)));
        float depth=smoothstep(-3.17,.81,z/pitch);
        vec3 color=mix(vec3(.093,.016,.025),vec3(.47,.148,.103),.31*seed+.33*detail+.21*wave+.26*ring);
        color*=.68+.32*grain-.14*fiber;
        color+=lip*vec3(.21,.095,.06);
        color=color*(.45+.67*light)*(.28+.72*depth)+highlight(n)*.29*depth;
        gl_FragColor=vec4(color,base*core*(.71+.24*ring));
        #include <colorspace_fragment>
      }`,
  })
  const places:Matrix4[]=[]
  for(let i=-cells;i<=cells;i++)for(let j=-cells;j<=cells;j++)for(let k=-cells;k<=cells;k++){
    for(const d of [0,.5]){
      const distance=pitch*Math.hypot(i+d,j+d,k+d)
      if(distance>scale+pitch)continue
      places.push(new Matrix4().makeTranslation(i+d,j+d,k+d))
    }
  }
  const mesh=new InstancedMesh(septa(),material,places.length)
  for(const [i,position]of places.entries())mesh.setMatrixAt(i,position)
  mesh.frustumCulled=false
  mesh.renderOrder=1
  return mesh
}

export function parenchyma(){
  const tissue=new Group()
  tissue.matrixAutoUpdate=false
  const close=sheet(296,2130,7)
  tissue.add(close)
  function update(alpha:number,span:number){
    const opacity=alpha*ease(span,.00036,.00092)*(1-ease(span,.00131,.00314))
    tissue.visible=opacity>.004
    close.material.uniforms.opacity.value=opacity
  }
  return {tissue,update,dispose(){
    close.geometry.dispose()
    close.material.dispose()
    close.dispose()
    tissue.clear()
  }}
}
