import { PlaneGeometry,SphereGeometry,Vector3,type OrthographicCamera } from 'three'
import { ease } from '../atlas/journey.ts'
import { scatter,seed } from '../flow/particles.ts'
import type { Slide } from '../micro/slide.ts'

function sheet(x:number,z:number,depth:number,fold:number){
  const g=new PlaneGeometry(2*x,2*z,87,72)
  const data=g.attributes.position
  for(let j=0;j<data.count;j++){
    const u=data.getX(j),v=data.getY(j)
    const f=Math.sin(12*u/x+1.6*Math.sin(v*9/z))+.36*Math.sin(23*v/z+14*u/x)
    const h=.4*Math.cos(24*u/x+27*v/z)+.18*Math.sin(67*v/z+29*u/x)
    data.setZ(j,-depth+fold*(.67*f+.44*h))
  }
  g.computeVertexNormals()
  return g
}

const weave=`
  vec3 tissue(vec3 p){
    float wave=1.48*fleck(.73*p)+.31*fleck(3.7*p);
    float grain=fleck(vec3(.46*p.x,1.44*p.y,p.z)+wave);
    float rib=abs(sin(4.81*p.y+.64*p.x+3.16*wave+1.62*grain));
    float fibril=smoothstep(.29,.89,grain);
    float bundle=1.-smoothstep(.03,.76,rib);
    return vec3(wave,grain,bundle*fibril);
  }
`

export function stroma(s:Slide){
  const deep=s.membrane(0x9f3944,.55,.94,.0023,{
    library:weave,
    fragment:`
      vec3 mesh=tissue(P*.0053);
      float sweep=P.y+43.*(mesh.x-.74);
      float muscular=1.-smoothstep(-1084.,-831.,sweep);
    `,
    normal:'gradient(normalize(N),.73*mesh.z+.54*mesh.y)',
    color:`
      float cords=.5+.5*cos(.068*P.x+1.4*a+.55*sin(P.y*.029));
      float mucosa=(1.-muscular)*(1.-smoothstep(-36.,165.,sweep));
      float satin=1.-smoothstep(.04,.43,abs(sin(.025*sweep+2.3*b)));
      color*=.45+.23*mesh.x+.29*mesh.z+.13*g+.087*satin;
      color+=vec3(.14,.03,.009)*cords*mucosa;
      color+=vec3(.09,.032,.015)*mesh.z;
      color*=1.-.73*smoothstep(-37.,224.,sweep);
    `,
  })
  const outer=s.put(sheet(74000,78000,2970,530),deep)
  outer.renderOrder=-22
  const mid=s.membrane(0xc66660,.34,.94,.014,{
    library:weave,
    fragment:`
      vec3 mat=tissue(P*.026);
      float m=P.y+24.*(mat.x-.68)+3.5*mat.z;
      float mucosa=smoothstep(-738.,-652.,m)*(1.-smoothstep(-31.,9.,m));
      float collar=smoothstep(-836.,-801.,m)*(1.-smoothstep(-703.,-681.,m));
      float fiberMask=smoothstep(-2340.,-921.,P.y);
    `,
    normal:'gradient(normalize(N),.84*mat.z+.38*mat.x)',
    color:`
      float layer=abs(sin(.094*m+.013*P.x+.94*b+.8*mat.x));
      float pits=.5+.5*sin(.085*P.x+.9*mat.x+.76*b);
      float inner=.49+.31*mat.z+.19*mat.x+.16*layer;
      color*=inner*(.65+.38*collar+.32*mucosa*pits);
      color+=vec3(.129,.068,.029)*mucosa*(.24+.8*pits)+vec3(.099,.024,.018)*mat.z;
      color*=1.-.71*smoothstep(1.,99.,m);
    `,
    opacity:'opacity*(.42+.56*fiberMask)*(1.-smoothstep(9.,361.,m))',
  })
  const matrix=s.put(sheet(6150,5560,322,87),mid)
  matrix.renderOrder=-17
  const near=s.membrane(0xc36754,.28,.76,.099,{
    library:weave,
    fragment:`
      vec3 tissueField=tissue(P.yxz*vec3(.064,.127,.1));
      float f=tissueField.z;
      float core=length(vec2(P.x*.82,P.y*.97+329.));
    `,
    normal:'gradient(normalize(N),.54*f+.28*tissueField.y)',
    color:`
      color*=.57+.22*g+.34*tissueField.x+.34*f;
      color+=vec3(.23,.123,.078)*f+.09*vec3(.9,.42,.48)*tissueField.y;
    `,
    opacity:'opacity*(1.-smoothstep(220.,612.,core))*(1.-smoothstep(-24.,12.,P.y))',
  })
  const lamina=s.put(sheet(645,869,74,21),near)
  lamina.renderOrder=-14
  const tissue=s.group(1356,s.membrane(0x8e3041,.41,.73,.41),new SphereGeometry(1,8,6))
  for(let i=0;i<1356;i++){
    const m=seed(i+422)
    const x=1530*(scatter(i+741)-.5),y=-1240*scatter(i*71+387),z=-59-196*scatter(i*24+191)
    const r=1.88+m*1.76
    const a=Math.sin(.005*x+.01*y+.49*m)
    tissue.add(x,y,z,r,(1.16+.77*m)*r,.68*r,.95*a,3*m,.93*a,scatter(i+6)>.27?0xab727a:0xffb680)
  }
  tissue.mesh.renderOrder=-11
  const p=new Vector3()
  return (span:number,camera:OrthographicCamera,distance:number)=>{
    p.set(0,0,-distance).applyMatrix4(camera.matrixWorld)
    const away=camera.matrixWorld.elements[10]
    outer.position.z=2970+p.z-.585*span*away
    outer.visible=span>682
    matrix.visible=span<9230&&span>97
    lamina.visible=span<1846
    tissue.mesh.visible=span>87&&span<2750
    mid.uniforms.opacity.value=.96*(1-ease(span,2690,7880))*(1-ease(Math.abs(p.z+322)/span,.68,1.23))
    deep.uniforms.opacity.value=.96*ease(span,681,1330)
    near.uniforms.opacity.value=.84*(1-ease(span,742,1800))
    tissue.mesh.material.uniforms.opacity.value=.89*(1-ease(span,1370,2720))
  }
}
