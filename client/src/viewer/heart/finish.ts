import { DoubleSide, ShaderMaterial, Vector3 } from 'three'

const vertexShader=`
  varying vec3 n,local,point;
  varying vec2 fold;
  void main(){
    vec4 p=vec4(position,1.);
    vec3 v=normal;
    #ifdef USE_INSTANCING
      mat3 m=mat3(instanceMatrix);
      v=m*(v/max(vec3(1.e-12),vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2]))));
      p=instanceMatrix*p;
    #endif
    vec4 w=modelMatrix*p;
    n=normalMatrix*v;
    point=w.xyz;
    local=p.xyz*1000.;
    fold=uv;
    gl_Position=projectionMatrix*viewMatrix*w;
  }
`
const fragmentShader=`
  uniform float layer,sideTint,alpha,plane,range;
  uniform vec3 core,eye;
  varying vec3 n,local,point;
  varying vec2 fold;
  float hash(vec3 p) {
    p=fract(p*.1031);
    p+=dot(p,p.yzx+31.1);
    return fract((p.x+p.y)*p.z);
  }
  float grain(vec3 p){
    vec3 i=floor(p),f=fract(p);
    f=f*f*(3.-2.*f);
    vec2 s=mix(vec2(hash(i),hash(i+vec3(0,0,1))),vec2(hash(i+vec3(1,0,0)),hash(i+vec3(1,0,1))),f.x);
    vec2 t=mix(vec2(hash(i+vec3(0,1,0)),hash(i+vec3(0,1,1))),vec2(hash(i+vec3(1,1,0)),hash(i+1.)),f.x);
    vec2 v=mix(s,t,f.y);
    return mix(v.x,v.y,f.z);
  }
  void main(){
    float z=(.5-gl_FragCoord.z)*range;
    float front=dot(point-core,eye);
    bool windowed=plane>1.;
    bool leaflet=layer>1.5&&layer<2.5;
    float cut=windowed ? .011-front : plane-z;
    if(cut<0. && !windowed) discard;
    vec3 normal=normalize(n);
    normal*=normal.z<0.?-1.:1.;
    vec3 e=vec3(0.,0.,1.);
    vec3 key=normalize(vec3(-.43,.74,.57)), fill=normalize(vec3(.75,.47,-.42));
    float a=grain(local*.26);
    float b=grain(local*vec3(2.9,.59,1.7)+a*1.6);
    float fiber=sin(dot(local,vec3(4.8,1.52,2.21))+a*5.+2.*b);
    normal=normalize(normal+vec3(.028*fiber,.081*(b-.5),0.));
    float rim=pow(1.-abs(normal.z),2.7);
    float wrap=clamp(dot(normal,key)*.54+.46,0.,1.);
    float glint=pow(max(0.,dot(reflect(-key,normal),e)),36.);
    float split=pow(max(0.,dot(reflect(-fill,normal),e)),19.);
    vec3 muscle=mix(vec3(.38,.099,.132),vec3(.56,.143,.129),sideTint);
    vec3 lining=mix(vec3(.37,.24,.35),vec3(.64,.202,.156),sideTint);
    vec3 value=layer<.5||layer==3. ? muscle : lining;
    float gloss=.38;
    if(leaflet){
      float seam=smoothstep(.74,1.,fold.x);
      float lip=smoothstep(.78,1.,fold.y);
      float pleat=.5+.5*cos(24.*fold.x+3.*a+2.*fold.y);
      value=mix(vec3(.59,.295,.246),vec3(.92,.729,.625),.41+.38*lip-.29*seam+.14*pleat);
      gloss=.54;
    }
    if(layer==4.)value=vec3(.93,.804,.694);
    float film=.5+.5*sin(2.81*local.z+local.y+3.*a);
    float ridges=smoothstep(.52,.72,grain(local*.71+1.53*b));
    vec3 pigment=value*(.4+.76*wrap)*(.68+.37*a+.19*b+.034*fiber+.08*film+.05*ridges);
    pigment+=vec3(.095,.045,.053)*(1.-wrap);
    pigment+=vec3(.98,.89,.85)*(glint*(gloss+b*.38)+split*.39+rim*.21);
    pigment+=vec3(.29,.124,.09)*(1.-smoothstep(0.,.0013,abs(cut)));
    float opacity=leaflet?.91:1.;
    if(windowed && layer<1.5) {
      float wall=layer>.5 ? .70:.89;
      float window=smoothstep(-.003,.004,-cut);
      opacity=mix(wall,.071+.34*rim,window);
      if(window>.97 && layer<.5) discard;
      if(layer>.5)opacity*=.88;
    }
    gl_FragColor=vec4(pigment,alpha*opacity);
  }
`

export function finish(layer:number,sideTint:number) {
  const surface=new ShaderMaterial({
    side:DoubleSide, transparent:true, depthWrite:true,
    uniforms:{layer:{value:layer},sideTint:{value:sideTint},alpha:{value:1},plane:{value:2},
      range:{value:1},core:{value:new Vector3()},eye:{value:new Vector3()}},
    vertexShader,fragmentShader,
  })
  surface.forceSinglePass=true
  return surface
}
