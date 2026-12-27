import {
  Data3DTexture,LinearFilter,LinearMipmapLinearFilter,Mesh,MirroredRepeatWrapping,PlaneGeometry,RGFormat,
  ShaderMaterial,Vector3,type Camera,type OrthographicCamera,
} from 'three'
import reference from '../../../../data/parameters/nephron.json' with {type:'json'}
import {ease} from '../atlas/journey.ts'
import type {RespiratoryPose} from '../heart/motion.ts'
import {localCamera} from '../micro/registration.ts'
import {noise} from '../texture.ts'
import {unit,type Site} from './site.ts'

const {width,pitchMicrometres,reduction}=reference.tomography
const fieldWidth=width*pitchMicrometres*reduction
const pitch=unit*1e6

export function volume(buffer:ArrayBuffer){
  const values=new Uint8Array(buffer)
  if(values.length!==width**3)throw Error('Incomplete kidney tissue scan')
  const pixels=new Uint8Array(2*values.length)
  for(let i=0;i<values.length;i++){
    const v=values[i]
    if(v>31)throw Error('Invalid kidney tissue sample')
    pixels[2*i]=(v&15)*17
    pixels[2*i+1]=v&16?255:0
  }
  const scan=new Data3DTexture(pixels,width,width,width)
  scan.format=RGFormat
  scan.wrapS=scan.wrapT=scan.wrapR=MirroredRepeatWrapping
  scan.magFilter=LinearFilter
  scan.minFilter=LinearMipmapLinearFilter
  scan.generateMipmaps=true
  scan.needsUpdate=true
  return scan
}

function section(scan:Data3DTexture,detail:boolean){
  const u=new Vector3(),v=new Vector3(),o=new Vector3(),back=new Vector3()
  const strength={value:1}
  const material=new ShaderMaterial({
    depthWrite:false,depthTest:detail,transparent:true,
    uniforms:{scan:{value:scan},u:{value:u},v:{value:v},o:{value:o},back:{value:back},strength,
      width:{value:fieldWidth}},
    vertexShader:`
      uniform vec3 u,v,o;
      varying vec3 sectionAt;
      varying vec2 xy;
      void main(){
        xy=position.xy;
        sectionAt=o+position.x*u+position.y*v;
        gl_Position=vec4(position.xy,1.,1.);
      }
    `,
    fragmentShader:noise+`
      uniform highp sampler3D scan;
      uniform float strength,width;
      uniform vec3 back;
      varying vec3 sectionAt;
      varying vec2 xy;
      void main(){
        vec3 p=sectionAt;
        float stepSize=max(1.,length(fwidth(p)));
        float lod=max(0.,log2(stepSize*.084));
        float contrast=1.-smoothstep(4.,34.,stepSize);
        vec3 q=p/width;
        float halo=smoothstep(.20,.437,length(q));
        vec3 wave=.115*sin(q.yzx*3.13+.89*sin(q.zxy*1.79))+.021*sin(q.zxy*7.12);
        vec3 tc=q+.5+smoothstep(.36,1.26,length(q))*wave;
        float scale=1.-smoothstep(50.,420.,stepSize);
        vec3 base=vec3(.043,.006,.016);
        float f=0.;
        {
          vec3 march=back*(7.4/width);
          vec3 rim=normalize(cross(back,abs(back.y)>.86?vec3(1.,0.,0.):vec3(.26,1.,.31)))*(.0064);
          for(int i=0;i<8;i++){
            vec3 at=tc+float(i)*march;
            vec2 data=textureLod(scan,at,lod).rg;
            float h=textureLod(scan,at+rim,lod).x;
            float light=clamp(.52+1.26*(data.x-h),0.,1.);
            float wall=smoothstep(.29,.735,data.x);
            float border=smoothstep(.32,.695,h);
            float edge=abs(border-wall);
            vec3 tissue=mix(vec3(.078,.014,.028),vec3(.461,.144,.086),wall);
            tissue=mix(tissue,vec3(.251,.042,.074)+data.x*.086,data.y*.64*(1.-halo));
            tissue*=.32+.74*light+.23*wall;
            tissue+=edge*light*vec3(.31,.21,.143);
            float alpha=(.047+.44*wall+.088*edge)*(1.-f);
            base+=alpha*tissue*exp(-.17*float(i));
            f+=alpha;
          }
        }
        float granule=fleck(p*.026)*contrast;
        float coarse=fleck(.0038*p)+.41*fleck(.0017*p);
        float radial=dot(xy,xy);
        vec3 interstitium=vec3(.109,.023,.039)*(.84+.45*coarse+.20*granule);
        vec3 color=mix(base,interstitium,.153+.233*halo+.29*smoothstep(5.,21.,stepSize));
        color*=.53+.255*granule+.17*coarse;
        color*=1.-.26*min(1.5,radial);
        gl_FragColor=vec4(color,strength*scale);
        #include <colorspace_fragment>
      }`,
  })
  const mesh=new Mesh(new PlaneGeometry(2,2),material)
  mesh.frustumCulled=false
  mesh.renderOrder=detail?-127:4.5
  function align(camera:Camera,distance:number){
    const m=camera.matrixWorld
    const projection=camera.projectionMatrix.elements
    const depth=projection[15]===0?distance:1
    u.setFromMatrixColumn(m,0).multiplyScalar(pitch*depth/projection[0])
    v.setFromMatrixColumn(m,1).multiplyScalar(pitch*depth/projection[5])
    back.setFromMatrixColumn(m,2).negate().normalize()
    const offset=Math.min(131,52+v.length()*.54)
    o.set(0,0,-distance).applyMatrix4(m).multiplyScalar(pitch)
    o.addScaledVector(back,offset)
    o.addScaledVector(u,projection[15]===0?projection[8]:-projection[12])
    o.addScaledVector(v,projection[15]===0?projection[9]:-projection[13])
  }
  return {mesh,strength,align,dispose(){
    mesh.removeFromParent()
    mesh.geometry.dispose()
    material.dispose()
  }}
}

export function parenchyma(buffer:ArrayBuffer){
  const scan=volume(buffer)
  const lens=localCamera(unit)
  const field=section(scan,false),sample=section(scan,true)
  function show(parent:OrthographicCamera,site:Site,pose:RespiratoryPose,weight:number){
    const span=parent.top-parent.bottom
    const intensity=weight*(1-ease(span,.006,.028))
    field.mesh.visible=intensity>.001
    if(!field.mesh.visible)return
    const {camera,distance}=lens.align(parent,site,pose)
    field.align(camera,distance)
    field.strength.value=intensity
  }
  return {mesh:field.mesh,sample,show,dispose(){field.dispose();sample.dispose();scan.dispose()}}
}
