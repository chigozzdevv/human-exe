varying vec3 vPosition;
varying vec3 vNormalView;
varying vec3 vEye;
uniform vec3 dye;
uniform float layer;
uniform float inside,glass;
vec2 seed(vec2 p) {
  return fract(sin(vec2(dot(p,vec2(23.6,67.51)),dot(p,vec2(57.44,32.18))))*12542.155);
}
vec2 nearest(vec2 uv) {
  vec2 cell=floor(uv), f=fract(uv);
  float a=9.,b=9.;
  for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++) {
    vec2 k=vec2(float(x),float(y));
    vec2 d=k+.17+.66*seed(cell+k)-f;
    float dist=dot(d,d);
    b=min(b,max(a,dist));a=min(a,dist);
  }
  return vec2(a,b-a);
}
void main(){
  vec3 n=normalize(vNormalView)*(gl_FrontFacing?1.:-1.);
  float x=vPosition.x, angle=atan(vPosition.z,vPosition.y);
  vec2 uv=vec2(x,36.*angle);
  float weave=sin(uv.y*1.5+.7*sin(.48*x)+sin(.18*uv.y-.3*x));
  float rib=sin(uv.x*1.17+1.4*sin(.12*uv.y+.17*x));
  vec2 p=layer<1.5?uv/vec2(27.,8.7):uv/vec2(5.1,32.);
  p+=vec2(.025*weave,.027*rib);
  vec2 cell=nearest(p);
  float joint=1.-smoothstep(.0,.095,cell.y);
  float nucleus=1.-smoothstep(.009,.055,cell.x);
  float grain=fleck(vPosition*1.84);
  float plate=fleck(vPosition*.42+.09*grain);
  float bump=.18*nucleus-.12*joint+.048*weave+.047*grain+.08*plate;
  if(layer>1.5)bump=.085*rib-.055*joint+.045*weave;
  if(layer>3.5)bump=.035*weave+.03*sin(uv.y*2.82+5.*sin(x*.16));
  vec3 tangent=cross(dFdy(vEye),n),bitangent=cross(n,dFdx(vEye));
  float det=dot(dFdx(vEye),tangent);
  vec3 delta=dFdx(bump)*tangent+dFdy(bump)*bitangent;
  n=normalize(n-sign(det)*delta/max(0.00001,abs(det))*.9);
  vec3 viewDir=normalize(-vEye);
  vec3 light=normalize(mix(vec3(-.42,.72,.6),viewDir,inside*.74));
  float direct=.58+.35*max(dot(n,light),0.);
  float spec=pow(max(dot(reflect(-light,n),viewDir),0.),20.);
  float border=pow(1.-abs(dot(n,viewDir)),3.);
  float depth=length(vEye);
  float haze=mix(1.,.09+.9*exp(-depth*.009),inside);
  vec3 tissue=dye*(direct+bump*.46+.15*grain+.11*plate-.19);
  if(layer<1.5)tissue*=1.-.22*nucleus-.12*joint;
  tissue+=vec3(.23,.17,.15)*spec+vec3(.18,.12,.1)*border;
  vec3 hazeColor=mix(vec3(.19,.046,.082),vec3(.28,.06,.087),inside);
  gl_FragColor=vec4(pow(max(vec3(.003),mix(hazeColor,tissue,haze)),vec3(2.15)),1.-glass);
  #include <colorspace_fragment>
}
