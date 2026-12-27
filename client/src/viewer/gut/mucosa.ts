import {
  Color, CylinderGeometry, DoubleSide, FrontSide, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Object3D,
  ShaderMaterial, SphereGeometry, Vector3,type Scene,
} from 'three'
import { ParametricGeometry } from 'three/examples/jsm/geometries/ParametricGeometry.js'
import { scatter,seed } from '../flow/particles.ts'
import { ease } from '../atlas/journey.ts'
import { noise } from '../texture.ts'
import type { Attachment } from '../micro/registration.ts'
import type { Lining } from './lining.ts'

const {sin,cos,PI}=Math

function profile(y:number) {
  const root=52*ease(-y,0,101)
  return 70+4*sin(y*.026)+3*cos(y*.013)-6*ease(y,356,450)+root
}

export function stratum(u:number,v:number,p:Vector3,cut=false){
  const a=(cut?u+.5:2*u)*PI
  const h=Math.min(v,.84)*724-158
  const top=Math.max(0,(v-.84)/.16)*PI/2
  const radius=(profile(h)+12.5)*cos(top)
  const undulation=1+.042*sin(7*a+v*8.9)+.026*sin(5*a-v*21)+.075*cos(2*a+3.1*v)
  const dx=cut?0:3.2*sin(v*3.4)-3.6*v
  const dz=cut?0:4*v*v+3*cos(v*6.9)
  return p.set(dx+radius*sin(a)*undulation,h+75*sin(top),dz+radius*.83*cos(a)*undulation)
}

function lining(front:boolean,distance:{value:number},mount:Attachment) {
  return new ShaderMaterial({
    side:front?DoubleSide:FrontSide,uniforms:{distanceToSite:distance,...mount.uniforms},
    vertexShader:`
      ${mount.common}
      varying vec3 N,P,L;
      varying float depth,tint;
      void main(){
        P=position;
        vec4 p=vec4(P,1.);
        vec3 n=normal;
        tint=.55;
        #ifdef USE_INSTANCING
          p=instanceMatrix*p;
          mat3 basis=mat3(instanceMatrix);
          vec3 scale=vec3(dot(basis[0],basis[0]),dot(basis[1],basis[1]),dot(basis[2],basis[2]));
          n=basis*(normal/scale);
          tint=fract(instanceMatrix[3][0]*.0371);
        #endif
        L=p.xyz;
        ${mount.vertex}
        N=normalMatrix*n;
        vec4 view=modelViewMatrix*p;
        depth=-view.z;
        gl_Position=projectionMatrix*view;
      }`,
    fragmentShader:noise+`
      varying vec3 N,P,L;
      varying float depth,tint;
      uniform float distanceToSite;
      float cells(vec3 p) {
        vec3 s=floor(p);
        float border=1.;
        vec3 f=fract(p);
        for(int k=0;k<8;k++){
          vec3 v=vec3(float(k%2),float((k/2)%2),float(k/4));
          vec3 q=v+s;
          vec3 r=vec3(hash(q),hash(q+1.3),hash(q+4.8));
          border=min(border,length(v-f+(r-.5)*.47));
        }
        return border;
      }
      void main(){
        vec3 n=normalize(N);
        if(n.z<0.)n=-n;
        float mist=smoothstep(-30.,min(1350.,distanceToSite*.93),depth-distanceToSite);
        float ridge=fleck(L*.009)+.53*fleck(L*.031);
        float grain=fleck(L*.119);
        float sharp=1.-smoothstep(.95,5.6,length(fwidth(P)));
        float cell=cells(P*.123+.56*ridge+.15*grain);
        float edge=smoothstep(.51,.72,cell);
        float height=.29*grain+.19*ridge-sharp*.15*edge;
        n=gradient(n,(1.-mist*.89)*height);
        float key=max(0.,dot(n,normalize(vec3(-.44,.65,.61))));
        float rim=pow(1.-abs(n.z),2.);
        float ambient=smoothstep(-50.,527.,P.y);
        vec3 tissue=mix(vec3(.41,.087,.116),vec3(1.,.625,.43),.32*ridge+.19*tint+.15*grain+.17*ambient);
        tissue-=vec3(.043,.071,.056)*edge*sharp;
        vec3 shade=tissue*(.52+.43*key)*(.52+.5*ambient);
        shade+=vec3(.26,.094,.047)*rim;
        shade+=highlight(n)*vec3(.89,.68,.5)*(.78-.5*mist);
        vec3 haze=mix(vec3(.112,.021,.048),vec3(.44,.159,.117),ambient);
        gl_FragColor=linearToOutputTexel(sRGBTransferEOTF(vec4(mix(shade,haze,clamp(mist*.88,0.,1.)),1.)));
      }`,
  })
}

function neighbors(scene:Scene,distance:{value:number},liningField:Lining,mount:Attachment) {
  const surface=lining(false,distance,mount)
  const patch=new Mesh(new ParametricGeometry((u,v,p)=>stratum(u,v,p,true),48,80),lining(true,distance,mount))
  const field=new InstancedMesh(new ParametricGeometry(stratum,19,24),surface,liningField.neighbors.length)
  field.frustumCulled=false
  const floor=new ParametricGeometry((u,v,p)=>{
    const x=(u-.5)*4450,z=(v-1)*2450+510
    const slope=71*sin(x*.0053+z*.008)+23*cos(x*.033+z*.012)+27*sin(z*.035+x*.015)
    const d=Math.hypot(x,z*.91)
    const near=ease(d,90,341)
    const y=-54+slope*(.17+.83*near)-4800*ease(z,-66,434)-38*Math.exp(-((d-107)**2)/1614)
    p.set(x,y,z)
  },293,148)
  const tissue=new Mesh(floor,lining(true,distance,mount))
  tissue.material.transparent=true
  tissue.material.depthWrite=false
  tissue.renderOrder=-10
  scene.add(tissue,field,patch)
  let last=-1
  return (fill:number)=>{
    if(fill===last)return
    liningField.detail(fill,(i,m)=>field.setMatrixAt(i,m))
    field.instanceMatrix.needsUpdate=true
    last=fill
  }
}

function lamina(scene:Scene) {
  const membrane=new ShaderMaterial({
    side:DoubleSide,
    vertexShader:`
      varying vec3 P,N;
      void main(){
        N=normalMatrix*normal;
        P=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(P,1.);
      }`,
    fragmentShader:noise+`
      varying vec3 P,N;
      void main(){
        float waves=fleck(P*.052)+.72*fleck(P*.29);
        float bundles=sin(.78*P.x+.13*P.y+waves*4.)*sin(.95*P.y+.39*P.x+waves*7.);
        float fibers=smoothstep(.15,.74,bundles)*.21+.58*waves;
        float grit=fleck(.59*P);
        vec3 n=gradient(normalize(N),.76*fibers+.24*grit);
        if(n.z<0.)n=-n;
        float light=max(0.,dot(n,normalize(vec3(-.44,.66,.59))));
        float recede=smoothstep(-104.,-2.,P.z);
        vec3 tissue=mix(vec3(.27,.043,.114),vec3(.96,.47,.26),.64*fibers+.135*grit);
        tissue*=(.43+.21*light+.33*recede)*(.6+.4*smoothstep(-830.,-42.,P.y));
        tissue+=highlight(n)*.42;
        gl_FragColor=linearToOutputTexel(sRGBTransferEOTF(vec4(tissue,1.)));
      }`,
  })
  function section(s:number,y:number,p:Vector3){
    const depth=ease(y,373,489)
    const basal=ease(-y,0,183)
    const x=s*(profile(y)-10.3+basal*(402-y*.36))
    const z=-48+42*depth+47*(1-depth)*Math.abs(s)**2.55+2.65*sin(x*.19+y*.11)+2.05*cos(y*.22-x*.15)
        -4900*ease(-y,793,1802)
        -basal*(55-21*sin((x-y)*.023)-26*cos(x*.013+y*.008)+27*sin(y*.03)+46*ease(-y,260,630))
    p.set(x,y,z)
  }
  const mesh=new ParametricGeometry((u,v,p)=>{
    const s=sin((u-.5)*PI)
    const y=v>.36?-148+(v-.36)/.64*(598+49.5*sin(u*PI)):-148-2440*((.36-v)/.36)**1.34
    section(s,y,p)
  },108,199)
  const basal=new ParametricGeometry((u,v,p)=>{
    const side=u<.5?-1:1
    const top=450
    const height=-101+Math.min(.43,u,1-u)*551/.43
    const a=(u-.5)/.14*PI
    const w=profile(height)-12.3+2.3*v
    const z=6+4*v+1.13*sin(272*u)
    if(u<.43||u>.57)p.set(side*w,height,z)
    else p.set(w*sin(a),top+(47.4+v*2.6)*cos(a),z)
  },600,3)
  scene.add(new Mesh(mesh,membrane),new Mesh(basal,new MeshStandardMaterial({color:0xe8957d,roughness:.43,side:DoubleSide})))
  const cells=new InstancedMesh(new SphereGeometry(1,13,10),new MeshStandardMaterial({roughness:.48,color:0xffffff}),592)
  const obj=new Object3D(),color=new Color()
  for(let i=0;i<cells.count;i++){
    const x=(scatter(i*7+3)-.5)*1.89
    const y=i>=232?-Math.pow(scatter(i*11+7),1.31)*1512:4+(451+34*Math.sqrt(1-x*x))*scatter(i*19+2)
    const r=(1.27+2.66*scatter(i*37+17))*(1+1.42*ease(-y,17,438))
    section(x,y,obj.position)
    const long=i%3===0
    obj.scale.set(r*(long?.51:.81),r*(long?2.31:1.18),r*.64)
    obj.rotation.z=2.7*scatter(i+553)
    obj.updateMatrix()
    cells.setMatrixAt(i,obj.matrix)
    color.set(long?0xda716c:0x853358).multiplyScalar(.73+.69*scatter(i*13))
    cells.setColorAt(i,color)
  }
  scene.add(cells)
}

function faceCell(secretory:boolean) {
  const g=new CylinderGeometry(.615,.52,1,12,12)
  const pos=g.attributes.position
  for(let i=0;i<pos.count;i++) {
    const q=pos.getY(i)
    const scale=secretory?.59+.58*Math.exp(-((q-.22)**2)/.057):1+.11*cos(6*q-.21)
    pos.setXYZ(i,pos.getX(i)*scale,q-.053*Math.exp(-((q+.5)**2)/.005)+.02*sin(3*pos.getZ(i)),pos.getZ(i)*scale)
  }
  g.computeVertexNormals()
  return g
}

function cytoplasm(goblet=false){
  return new ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`
      varying vec3 N,P,tint;
      void main(){
        P=position;
        tint=instanceColor;
        N=normalMatrix*mat3(instanceMatrix)*normal;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:noise+`
      varying vec3 N,P,tint;
      void main(){
        vec3 n=normalize(N);
        float f=fleck(P*6.24),grain=fleck(P*17.4),h=P.y+.5;
        float rim=pow(1.-abs(n.z),1.44);
        float direct=max(0.,dot(n,normalize(vec3(-.68,.72,.53))));
        float apical=smoothstep(.87,1.,h);
        vec3 color=tint*(.7+.22*direct+.13*f+.065*grain);
        color+=.14*rim+highlight(n)*.72;
        color+=apical*vec3(.13,.096,.09);
        gl_FragColor=linearToOutputTexel(sRGBTransferEOTF(vec4(color,${goblet?'.33':'.42'}+.19*rim+.27*apical)));
      }`,
  })
}

function enterocytes(scene:Scene){
  const cells:{x:number,y:number,z:number,angle:number,width:number,height:number,depth:number,goblet:boolean}[]=[]
  const add=(x:number,y:number,z:number,angle:number,w:number,d:number)=>{
    const i=cells.length
    const goblet=(i%31===4||i%27===0||i%39===7)&&Math.abs(x)>29
    cells.push({x,y,z:z+.59*scatter(i*19),angle,width:w,height:23.1+3.8*scatter(i*13),depth:d,goblet})
  }
  const top=450,radius=65
  for(const s of [-1,1]){
    for(let y=top-4.935;y>-106;){
      const tilt=(profile(y+2)-profile(y-2))*.25
      add(s*profile(y),y,8.3,-s*(PI/2+Math.atan(tilt)),10,15)
      y-=9.87/Math.hypot(1,tilt)
    }
  }
  for(let k=0;k<4;k++){
    const z=13-k*9.1
    for(let j=0;j<23;j++){
      const a=(j-11)*PI/23
      const dx=radius*Math.sin(a)
      const y=top+(62-z*z*.007)*cos(a)+.48*sin(j*1.4+k)
      add(dx,y,z,-a,9.32,9.45)
    }
  }
  const count=cells.filter(c=>c.goblet).length
  const tissue=new InstancedMesh(faceCell(false),cytoplasm(),cells.length-count)
  const goblets=new InstancedMesh(faceCell(true),cytoplasm(true),count)
  tissue.renderOrder=7
  goblets.renderOrder=7
  const nuclei=new InstancedMesh(new SphereGeometry(1,16,13),new MeshStandardMaterial({color:0xab4063,roughness:.38}),cells.length)
  const chromatin=new InstancedMesh(new SphereGeometry(1,8,7),new MeshStandardMaterial({color:0x581f42,roughness:.73}),cells.length)
  const vesicles=new InstancedMesh(new SphereGeometry(1,8,7),new MeshStandardMaterial({color:0xb8e6cf,roughness:.22}),count*28)
  const brush=new InstancedMesh(new CylinderGeometry(.41,.52,1,5),new MeshStandardMaterial({color:0xffc9a1,roughness:.55}),cells.length*132)
  const v=new Vector3(),obj=new Object3D(),mat=new Matrix4(),color=new Color()
  let mature=0,goblet=0,hairs=0
  cells.forEach(({x,y,z,angle,width:w,height:h,depth:d,goblet:secretory},i)=>{
    obj.rotation.set(0,(scatter(i*2)-.5)*.136,angle+(scatter(i*31)-.5)*.076,'ZXY')
    obj.position.set(x,y,z)
    obj.scale.set(1,1,1)
    obj.updateMatrix()
    mat.copy(obj.matrix)
    const at=(a:number,b:number,c:number)=>obj.position.copy(v.set(a,b,c).applyMatrix4(mat))
    obj.scale.set(w,h,d)
    obj.updateMatrix()
    const cell=secretory?goblets:tissue,k=secretory?goblet:mature++
    cell.setMatrixAt(k,obj.matrix)
    if(secretory)color.setRGB(.55,.83,.72)
    else color.setRGB(.92+.08*scatter(i),.46+.17*scatter(23*i),.33+.091*scatter(i+41))
    cell.setColorAt(k,color)
    const base=secretory?-.27:-.216
    at((scatter(i+5)-.5)*1.26,h*base,0)
    obj.scale.set(w*.29,secretory?3:4.9,3.6)
    obj.updateMatrix()
    nuclei.setMatrixAt(i,obj.matrix)
    at(-.55,h*base+.69,2.91)
    obj.scale.set(.67,1,.42)
    obj.updateMatrix()
    chromatin.setMatrixAt(i,obj.matrix)
    if(secretory){
      for(let j=0;j<28;j++){
        const n=i*73+j
        obj.scale.setScalar(.63+.74*scatter(n))
        at((seed(n)-.5)*w*.81,h*(.03+.35*scatter(n*24+5)),(scatter(n+21)-.5)*d*.77)
        obj.updateMatrix()
        vesicles.setMatrixAt(goblet*28+j,obj.matrix)
      }
      goblet++
      return
    }
    for(let j=0;j<132;j++){
      const n=i*132+j
      const length=.74+.63*scatter(n*41)
      at(((j%12-5.5)+.73*scatter(n*13)-.36)*w*.08,h*.5+.38*length,((Math.floor(j/12)-5)+.61*scatter(n*17))*d*.083)
      obj.scale.set(.23,length,.23)
      obj.updateMatrix()
      brush.setMatrixAt(hairs++,obj.matrix)
    }
  })
  brush.count=hairs
  scene.add(tissue,goblets,nuclei,chromatin,vesicles,brush)
  return brush
}

export function mucosa(scene:Scene,distance:{value:number},base:Lining,mount:Attachment){
  const move=neighbors(scene,distance,base,mount)
  lamina(scene)
  const brush=enterocytes(scene)
  return {brush,move}
}
