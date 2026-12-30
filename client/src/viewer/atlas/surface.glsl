varying vec2 vUv;
uniform float reveal,cranium,aperture;
uniform sampler2D organMap,organDepth;
uniform sampler2D outlineMap,solidMap,outlineDepth,solidDepth;
uniform vec2 pixel;
uniform float temperature,expose,chest,tracing,isolate,span,opacity,cut,quality,cell,stageHeight,shift,range,unit;
uniform vec2 sceneSize;

float sat(float v){return clamp(v,0.,1.);}
float hash(vec2 p){vec3 p3=fract(p.xyx*vec3(.1031,.1030,.0973));p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
float sq(float x){return x*x;}
float spot(vec2 q,vec2 r){vec2 a=q/r;return exp(-dot(a,a));}
float oid(vec4 info){return floor(info.b*64.+.5);}
vec3 unpackN(vec4 info){
 vec2 xy=info.xy*2.-1.;
 return normalize(vec3(xy,sqrt(max(.001,1.-dot(xy,xy)))));
}
vec3 ground(vec2 uv){
 vec2 p=(uv-.5)*vec2(sceneSize.x/sceneSize.y,1.);
 p.y-=shift;
 float floorY=p.y+stageHeight*.503;
 float feet=(1.-cell)*(1.-smoothstep(1.08,1.52,stageHeight));
 float soft=spot(vec2(p.x,floorY-.005),vec2(.335,.095));
 float contact=spot(vec2(abs(p.x)-.046*stageHeight,floorY),vec2(.039,.005))+.57*spot(vec2(p.x,floorY),vec2(.126,.012));
 float pool=spot(vec2(p.x,floorY),vec2(.248,.033));
 vec3 tone=vec3(.025,.033,.044);
 tone+=vec3(.071,.085,.094)*spot(p-vec2(0.,.10),vec2(.58,.59));
 tone+=vec3(.091,.108,.118)*spot(p-vec2(-.006,.15),vec2(.234,.326));
 tone+=vec3(.022,.024,.023)*spot(p-vec2(.09,.31),vec2(.47,.295));
 tone+=feet*(vec3(.08,.091,.10)*soft+vec3(.042,.041,.039)*pool);
 tone*=1.-feet*(.22*pool+.49*contact);
 return tone;
}
float occlusion(sampler2D buffer,vec2 uv,float d,float rBase){
 float count=mix(9.,24.,quality);
 float s=0.,w=0.;
 float spin=hash(floor(gl_FragCoord.xy))*.49;
 mat2 rot=mat2(-.737369,.67549,-.67549,-.737369);
 vec2 dir=vec2(cos(spin),sin(spin));
 for(int i=0;i<24;i++){
  if(float(i)>=count)break;
  float fractR=(float(i)+.5)/count;
  float r=min(rBase*unit,span*.096)*(.025+.975*fractR*fractR);
  vec2 p=uv+dir*pixel*sceneSize.y*r/span;
  float dz=(d-texture2D(buffer,p).x)*range;
  s+=sat((dz-.06*unit)/(r+abs(dz)))*(1.-smoothstep(14.*unit,45.*unit,dz));
  w+=1.;
  dir=rot*dir;
 }
 return clamp(1.-s/w*2.05,.23,1.);
}
float streak(vec3 reflection, vec3 direction, float width, float lengthX){
 vec3 tangent=normalize(cross(direction, vec3(.16,1.,.08)));
 vec3 up=cross(tangent,direction);
 float x=dot(reflection,tangent),y=dot(reflection,up);
 float v=sq(x/lengthX)+sq(y/width);
 return smoothstep(.15,.7,dot(reflection,direction))*exp(-v);
}
vec3 tissue(float id){
 if(id==2.)return vec3(.74,.50,.46);
 if(id==3.)return vec3(.96,.736,.566);
 if(id==4.)return vec3(1.,.85,.659);
 if(id==5.)return vec3(.26,.726,.786);
 if(id==6.)return vec3(.99,.484,.269);
 if(id==7.)return vec3(1.,.675,.22);
 if(id==8.)return vec3(1.,.285,.22);
 if(id==9.)return vec3(.83,.258,.324);
 if(id==10.)return vec3(.96,.478,.352);
 if(id==11.)return vec3(1.,.89,.77);
 if(id==12.)return vec3(.77,.54,.56);
 if(id==13.)return mix(vec3(1.,.754,.438),vec3(.36,.765,.84),tracing);
 if(id==14.)return vec3(.80,.30,.286);
 if(id==15.)return vec3(.78,.794,.79);
 if(id==16.)return vec3(.944,.846,.697);
 if(id==17.)return vec3(.791,.32,.255);
 if(id==18.)return vec3(.991,.813,.577);
 if(id==19.)return mix(vec3(.37,.30,.40),vec3(.25,.517,.751),smoothstep(.17,.79,span));
 if(id==20.)return mix(vec3(.749,.235,.215),vec3(.94,.24,.174),smoothstep(.17,.79,span));
 if(id==21.)return vec3(.722,.206,.18);
 if(id==22.)return vec3(.883,.507,.465);
 if(id==23.)return vec3(.649,.24,.216);
 if(id==24.)return vec3(1.,.724,.623);
 if(id==25.)return vec3(.934,.62,.471);
 if(id==26.)return vec3(.83,.43,.355);
 if(id==27.)return vec3(.884,.836,.734);
 if(id==28.)return vec3(.89,.584,.365);
 if(id==29.)return vec3(.79,.37,.325);
 if(id==30.)return vec3(.92,.56,.45);
 if(id==31.)return vec3(.97,.775,.626);
 if(id==32.)return vec3(.365,.473,.287);
 if(id==33.)return vec3(.91,.626,.439);
 if(id==34.)return vec3(.678,.253,.231);
 if(id==35.)return vec3(.52,.176,.232);
 if(id==36.)return vec3(.957,.74,.441);
 if(id==37.)return vec3(.98,.872,.754);
 if(id==38.)return vec3(.679,.695,.384);
 return vec3(.941,.695,.638);
}
vec3 tissueLight(vec4 info,float d,float occ,vec2 uv){
 vec3 n=unpackN(info);
 float id=oid(info);
 vec3 base=tissue(id);

 if(cut<92.&&abs(info.a-.56)<.025){
  float inside=0.;
  vec2 stepUV=pixel*max(1.,sceneSize.y/850.);
  inside+=step(.5,abs(oid(texture2D(solidMap,uv+vec2(stepUV.x,0.)))-id));
  inside+=step(.5,abs(oid(texture2D(solidMap,uv-vec2(stepUV.x,0.)))-id));
  inside+=step(.5,abs(oid(texture2D(solidMap,uv+vec2(0.,stepUV.y)))-id));
  inside+=step(.5,abs(oid(texture2D(solidMap,uv-vec2(0.,stepUV.y)))-id));
  float edge=min(1.,inside*.6);
  if(id==21.) {
    vec2 p=(uv-.5)*vec2(sceneSize.x/sceneSize.y,1.)*span*1000.;
    float r=length(p*vec2(1.,1.28));
    float fold=sin(.22*p.y+.25*p.x)+.6*sin(.55*p.x-.03*p.y)+.41*cos(.66*p.y);
    float strand=sin(1.8*r+3.1*fold+1.4*sin(.3*p.x))*.5+.5;
    float capillary=pow(max(0.,sin(.55*r+1.8*fold)),12.);
    float pore=hash(floor(p*2.2));
    vec3 tissue=mix(vec3(.42,.114,.122),vec3(.76,.308,.22),.33+.34*strand+.22*pore);
    tissue*=.95+.1*sin(.066*p.y+.32*fold)+.14*uv.y-.16*capillary;
    return tissue+.14*edge;
  }
  float diffuse=.84+.19*uv.y-.07*uv.x;
  return mix(base,vec3(1.,.91,.84),.11)*diffuse*(1.-.17*edge);
 }
 float micro=info.a>=.6&&info.a<.995?info.a-.805:0.;
 base*=vec3(1.)+micro*vec3(.69,1.64,1.32);
 float key=dot(n,vec3(-.54,.71,.452));
 float diffuse=pow(sat(.5+.5*key),1.42);
 float rim=pow(1.-n.z,3.);
 float fill=max(dot(n,vec3(.85,-.31,.42)),0.);
 float spec=pow(sat(dot(n,vec3(-.32,.498,.806))),40.);
 float glint=pow(sat(dot(n,vec3(.78,.22,.584))),28.);
 float dep=smoothstep(-48.*unit,70.*unit,(.5-d)*range);
 vec3 lit=base*(.27+.81*diffuse+.15*fill)+vec3(.195,.161,.138)*spec+vec3(.17,.11,.075)*glint;
 float wrap=sat(.46-.58*key);
 float sideLight=pow(sat(dot(n,normalize(vec3(.77,.31,-.11)))),2.6);
 float bounce=pow(sat(dot(n,normalize(vec3(-.56,-.7,.21)))),3.);
 lit+=sideLight*vec3(.278,.176,.121)+bounce*vec3(.044,.069,.092);
 lit*=mix(vec3(.86,.77,.76),vec3(1.06,1.04,1.),dep);
 lit*=mix(vec3(.31,.18,.19),vec3(1.),occ);
 lit+=vec3(.147,.167,.19)*rim;
 lit+=vec3(.10,.025,.007)*(1.-n.z)*max(0.,-key);
 if(id>=21. || (id>0.&&id<13.)){
   float forward=pow(sat(dot(n,vec3(.68,-.09,.72))),3.1);
   float moist=pow(sat(dot(n,vec3(-.433,.31,.846))),117.);
   float warm=pow(1.-n.z,1.87)*sat(-key+.35);
   lit+=occ*(vec3(.28,.072,.046)*warm+.086*base*forward+vec3(.31,.288,.245)*moist);
   float tissueDepth=(1.-occ)*(.42+.58*wrap);
   vec3 glow=base*vec3(.22,.076,.039)*wrap;
   lit+=glow*(.45+.55*rim)+vec3(.132,.031,.014)*tissueDepth;
   float wetness=sat(.69+micro*1.51);
   vec3 r=reflect(vec3(0.,0.,-1.),n);
   float window=streak(r,normalize(vec3(-.32,.89,.68)),.091,.53);
   lit+=vec3(.246,.225,.201)*window*wetness*occ;
 }
 if(id==19.||id==20.){
   float gloss=pow(sat(dot(n,vec3(-.264,.431,.863))),84.);
   float reflected=pow(sat(dot(n,vec3(.43,-.21,.876))),13.);
   float veil=pow(sat(1.-n.z),1.57);
   vec3 sheen=vec3(.27,.243,.21)*gloss+.072*reflected;
   lit+=occ*(sheen+.18*base*veil+vec3(.067,.023,.023)*fill);
 }
 if(id==13.)lit*=1.21;
 if(id==18.)lit=base*.26+lit*.94;
 if(id==16.)lit*=.91;
 if(cut<92.&&info.a<.5)lit=mix(lit,base*.87,.68);
 if(cut<92.)lit+=vec3(.16,.095,.056)*(1.-smoothstep(.0,.75*unit,abs((.5-d)*range-cut)));
 return lit;
}
void main(){
 vec2 uv=vUv;
 vec3 bg=ground(uv);
 float noise=hash(gl_FragCoord.xy)-.5;
 vec4 top=texture2D(outlineMap,uv);
 vec4 mid=texture2D(solidMap,uv);
 float o=oid(top),m=oid(mid);
 float od=texture2D(outlineDepth,uv).x,md=texture2D(solidDepth,uv).x;
 vec3 color=bg;
 bool glass=o>.5 && opacity<.998 && cut>92.;
 if(m>.5){
  float ao=occlusion(solidDepth,uv,md,9.);
  color=tissueLight(mid,md,ao,uv);
  
 }
 if(o>.5&&od<=md+.00022){
   float ao=occlusion(outlineDepth,uv,od,13.);
   vec3 solid=tissueLight(top,od,ao,uv);
   vec3 n=unpackN(top);
   if(!glass) color=solid;
   else{
    vec3 R=reflect(vec3(0.,0.,-1.),n);
    float rim=pow(1.-n.z,2.8);
    float depth=sat(.48+(.50-od)*4.0);
    float direct=sat(dot(n,vec3(-.49,.79,.368)));
    float band=streak(R,normalize(vec3(-.67,.73,.14)),.075,.63);
    float ceiling=streak(R,normalize(vec3(-.15,.95,-.25)),.21,1.12);
    float crease=streak(R,normalize(vec3(-.48,.31,.84)),.043,.37);
    float right=streak(R,normalize(vec3(.93,.29,-.15)),.14,.55);
    float low=streak(R,normalize(vec3(.74,-.65,.17)),.094,.46);
    vec3 reflected=vec3(.88,.955,1.)*(band*.79+ceiling*.32+crease*.40);
    reflected+=vec3(1.,.81,.62)*(right*.59+low*.44);
    float contour=0.;
    vec2 stepUV=pixel*max(1.,sceneSize.y/800.);
    contour=max(contour,texture2D(outlineDepth,uv+vec2(stepUV.x,0.)).x);
    contour=max(contour,texture2D(outlineDepth,uv-vec2(stepUV.x,0.)).x);
    contour=max(contour,texture2D(outlineDepth,uv+vec2(0.,stepUV.y)).x);
    contour=max(contour,texture2D(outlineDepth,uv-vec2(0.,stepUV.y)).x);
    contour=smoothstep(.24,.6,contour-od);
    float hasInside=step(.5,m);
    float k=smoothstep(0.,.24,opacity);
    float weight=mix(1.,mix(.31,.19,smoothstep(.41,1.74,span)),hasInside);
    vec3 sheen=(vec3(.16,.26,.347)*(.29+.27*depth+.46*direct)+vec3(.56,.72,.85)*rim*.46+reflected)*ao;
    vec3 glassColor=bg*(.51+.29*ao)+sheen*1.1 + vec3(.045,.055,.062)*depth;
    vec3 revealed=mix(color,glassColor,weight*k);
    revealed+=hasInside*k*(rim*.11+reflected*.31)*ao;
    float edge=contour*k;
    revealed=mix(revealed,vec3(.68,.815,.915),edge*.72);
    color=mix(revealed,solid,pow(opacity,1.55));
    if(temperature>0. && o==15.){
      vec3 thermal=mix(vec3(.08,.45,.72),vec3(.94,.52,.29),smoothstep(13.,33.,temperature));
      color=mix(color,thermal*(.4+.36*direct+.21*rim)+reflected*.81,.55*k);
    }
   }
 }
 if(expose>0.){
   float radius=length((uv-.5)*vec2(sceneSize.x/sceneSize.y,1.));
   float portal=1.-smoothstep(.09,.66,radius);
   float close=1.-smoothstep(.16,.74,span);
   float separation=abs((.5-md)*range);
   float depth=smoothstep(.009+.026*span,.054+.073*span,separation);
   float shade=.16+.42*portal+.24*depth;
   float soften=m==21.?.09:mix(.54,.83,depth);
   vec3 ambient=bg*mix(vec3(.61,.65,.71),vec3(.24,.226,.271),close);
   vec3 reflected=vec3(.05,.019,.016)*portal;
   float haze=sat(mix(shade,soften,chest));
   float luminance=dot(color,vec3(.23,.68,.09));
   color=mix(color,vec3(luminance),.24*haze*expose);
   color=mix(color,ambient+reflected,expose*haze);
   color*=1.-expose*close*.32*smoothstep(.27,.87,radius);
 }
 if(reveal>0.){
   vec4 organ=texture2D(organMap,uv);
   float reach=length((uv-.5)*vec2(sceneSize.x/sceneSize.y,1.));
   float radius=.32+.42*reveal+.19*(1.-smoothstep(.083,.232,span));
   float clear=reveal*(1.-smoothstep(radius-.41,radius,reach));
   if(oid(organ)>.5){
     float z=texture2D(organDepth,uv).x;
     vec3 target=tissueLight(organ,z,occlusion(organDepth,uv,z,8.),uv);
     color=mix(color,target,clear);
   }else color=mix(color,bg,.46*clear);
 }
 if(isolate>0.&&m!=24.)color=mix(color,bg,isolate);
 if(cranium>0.){
   vec4 bone=texture2D(organMap,uv);
   if(oid(bone)>.5){
     float d=texture2D(organDepth,uv).x;
     vec3 n=unpackN(bone);
     float edge=pow(1.-n.z,1.76);
     float ao=occlusion(organDepth,uv,d,8.);
     vec3 ivory=tissueLight(bone,d,ao,uv);
     float beneath=1.-.91*smoothstep(.00012,.0012,d-md);
     float density=m==24.?.145:.46;
     vec3 glaze=mix(ivory,vec3(.62,.78,.935)*(.49+.34*n.z+.35*edge),.46);
     color=mix(color,glaze,cranium*beneath*(density+.25*edge));
   }
 }
 float separation=abs((.5-md)*range);
 float defocus=smoothstep(.008+.051*span,.046+.174*span,separation);
 float diffusion=aperture*defocus*(m==21.?1.-chest:1.)*(1.-reveal)*(1.-cranium);
 gl_FragColor=vec4(color+noise*(.005+min(1.,o+m)*.016),aperture>0.?diffusion:1.);
}
