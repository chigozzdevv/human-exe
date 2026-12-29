import { projectTissue, type RespiratoryPose } from '../heart/motion.ts'
import { noise } from '../texture.ts'
import { sampleLumen } from '../flow/volume.ts'
import { Color, DoubleSide, FrontSide, ShaderMaterial, Vector3, Vector4, type DataTexture } from 'three'

export const uniforms=(pose:RespiratoryPose)=>({
  ...pose.uniforms,
  bolus:{value:new Vector3()},solid:{value:0},release:{value:0},lumen:{value:0},impact:{value:0},splash:{value:new Vector3()},
  sections:{value:null as DataTexture|null},phase:{value:0},distention:{value:0},level:{value:0},strength:{value:0},
  dark:{value:new Color()},light:{value:new Color()},aperture:{value:0},reach:{value:0},contents:{value:0},mixing:{value:0},amount:{value:0},
  lens:{value:new Vector4()},reveal:{value:0},focusPoint:{value:new Vector3()},openFold:{value:0},opacity:{value:.3},clarity:{value:0},
})

export const wallVertex=`${projectTissue}
  attribute vec4 axis;
  #ifdef MENISCUS
    attribute vec4 rim;
    varying float surface;
    uniform float reach,contents;
  #endif
  #if ORGAN < 2
    attribute vec3 peristalsis;
  #endif
  #if ORGAN == 1
    attribute vec3 expand;
  #endif
  uniform float phase,distention,aperture,solid;
  uniform vec3 bolus,focusPoint;
  #if ORGAN >= 2
    uniform highp sampler2D sections;
    vec4 basis(int j) {
      ivec2 dims=textureSize(sections,0);
      float key=distention*float(dims.y/2-1);
      int row=min(int(key),dims.y/2-2);
      ivec2 uv=ivec2(j%dims.x,2*row+j/dims.x);
      return mix(texelFetch(sections,uv,0),texelFetch(sections,uv+ivec2(0,2),0),key-float(row));
    }
  #endif
  varying vec3 world,vN,rest,radial;
  varying float station;
  void main(){
    vec3 p=position,n=normal,center=axis.xyz;
    float q=axis.w;
    #ifdef MENISCUS
      float lead=reach*960.-(q-36.)*4.;
      float wavelet=sin(q*.89-3.*phase);
      float depth=(contents+.14*contents*(1.-contents)*wavelet)*smoothstep(0.,4.,lead);
      surface=smoothstep(depth-.08,depth+.038,rim.w);
      n=mix(normalize(position-center),normal,surface);
      p=mix(rim.xyz,position,min(1.,depth/max(.00001,rim.w)));
      p=mix(p,center,.012);
    #endif
    vec3 d=p-center;
    #if ORGAN < 2
      p+=peristalsis;
    #endif
    #if ORGAN >= 2
      if(q<=276.||q>277.){
        int r=int(floor((q<=276.?4.*(q-36.):961.+2.*(q-277.))+.5))*3;
        vec4 x=basis(r),y=basis(r+1),z=basis(r+2);
        mat3 twist=mat3(x.xyz,y.xyz,z.xyz);
        center=vec3(x.w,y.w,z.w);
        n=twist*n;
        d=twist*d;
        p=center+d;
      }
    #endif
    #if ORGAN == 2
      float contract=1.-solid*(1.-smoothstep(.012,.025,distance(center,bolus)));
    #endif
    #if ORGAN == 1
      p+=distention*expand;
    #endif
    #if ORGAN == 2
      float wave=.5+.5*sin(q*.75-phase*2.7);
      float freeWall=smoothstep(.0039,.009,distance(p,focusPoint));
      p-=d*contract*.16*wave*wave*wave*freeWall*smoothstep(36.,39.,q)*(1.-smoothstep(272.,276.,q));
    #endif
    world=p;
    rest=position*1000.;
    radial=p-center;
    station=q;
    vN=normalMatrix*n;
    gl_Position=projectTissue(p);
  }`

const aperture=`
  uniform vec4 lens;
  uniform float reveal;
  float occlusion(){
    vec2 relative=(gl_FragCoord.xy-.5*lens.xy)/lens.y;
    float radius=length(relative);
    float plane=(.5-gl_FragCoord.z)*lens.w;
    float cut=clamp(.066*lens.z,.00035,.013);
    float nearFace=smoothstep(cut,cut+min(.017,.19*lens.z),plane);
    float circle=1.-smoothstep(.24,.624,radius);
    float detail=1.-smoothstep(.012,.069,lens.z);
    float within=1.-smoothstep(.15,.65,abs(plane)/lens.z);
    float clear=mix(nearFace*circle,1.-within*(1.-nearFace*circle),detail);
    #if ORGAN == 3
      clear=max(clear,1.-smoothstep(.16,.27,lens.z));
    #endif
    return clear*reveal;
  }
`

const tissueFragment=`
  ${aperture}
  uniform float phase,strength,openFold,opacity;
  uniform vec3 focusPoint;
  varying vec3 world,rest,radial,vN;
  varying float station;
  `+noise+`
  void main(){
    float clear=occlusion();
    #if ORGAN == 3 && defined(INSIDE)
      if(clear>.79)discard;
    #endif
    if(clear>.988)discard;
    vec3 n=normalize(vN);
    vec3 v=rest*.069;
    float mottling=fleck(v)+.42*fleck(3.9*v);
    float pore=fleck(v*13.);
    float ridge=0.;
    float local=1.-smoothstep(.004,.012,distance(world,focusPoint));
    #if ORGAN == 2
      float i=(station-36.)*4.;
      float plica=.5+.5*sin(.916*i+1.42*sin(.19*i)+.97*sin(.062*i)+1.48*(mottling-.5));
      float distal=1.-.64*smoothstep(506.,935.,i);
      ridge=plica*plica*(.62+.38*pore)*distal;
    #elif ORGAN == 3
      float i=(station-277.)*2.;
      ridge=.5+.5*cos(.748*i+.94*sin(.108*i)+.502*sin(.263*i)+1.57*(mottling-.5));
    #elif ORGAN == 1
      ridge=.5+.5*cos(.42*rest.x+.16*rest.y-.29*rest.z+7.5*mottling+1.16*fleck(rest*.027));
    #else
      float angle=atan(radial.z,radial.x);
      ridge=.5+.5*sin(7.*angle+1.3*sin(21.*station)+mottling*3.9);
    #endif
    #ifdef INSIDE
      float relief=1.18*ridge+1.04*mottling+.48*pore;
      vec3 tint=mix(vec3(.274,.069,.078),vec3(.96,.57,.40),.42*ridge+.38*mottling+.13*pore);
      float alpha=.66;
    #else
      float relief=.19*ridge+.56*mottling+.18*pore;
      vec3 tint=mix(vec3(.58,.23,.22),vec3(1.,.73,.56),mottling*.52);
      float alpha=.052+opacity*.36;
    #endif
    float attenuation=1.-smoothstep(.15,.95,length(fwidth(rest))*.3);
    n=gradient(n,relief*attenuation);
    float rim=pow(1.-clamp(abs(n.z),0.,1.),2.7);
    float light=clamp(.55+.52*dot(n,normalize(vec3(-.52,.74,.56))),0.,1.);
    float vein=abs(fleck(v*1.38+fleck(v*2.2)*.43)-.46);
    tint*=mix(vec3(1.),vec3(.86,.55,.56),attenuation*(1.-smoothstep(.003,.039,vein)));
    vec3 color=tint*(.54+.51*light)+vec3(.24,.20,.18)*rim;
    float spec=highlight(n);
    #if ORGAN == 0
      float muscle=.5+.5*cos(1259.*station+7.18*mottling+.68*angle+1.61*pore);
      float strand=.5+.5*cos(41.*angle+10.7*mottling+sin(85.*station));
      float contraction=1.-smoothstep(.002,.006,length(radial));
      color*=.77+.084*muscle+.12*strand+.099*pore;
      color+=vec3(.13,.044,.026)*contraction;
      alpha+=.039*muscle+.062*strand;
      spec*=.53+.28*strand;
    #else
      float thread=.5+.5*sin(37.*mottling+.16*rest.x-.66*rest.z);
      color*=.78+.16*thread+.27*pore;
      spec*=.49+.52*thread;
    #endif
    color+=vec3(.98,.91,.81)*spec;
    #ifndef INSIDE
      alpha+=rim*.56+spec*.54;
      alpha*=1.-.85*local*openFold;
    #else
      alpha*=(.87+.13*light)*(1.-.79*local*openFold);
    #endif
    #if ORGAN == 2
      alpha*=1.-.49*reveal*(1.-smoothstep(.17,.35,lens.z));
      #ifdef INSIDE
        float magnify=(1.-smoothstep(.004,.052,lens.z))*local*reveal;
        float groove=smoothstep(.12,.94,ridge);
        color=mix(color,tint*light*(.56+.29*groove+.34*mottling)+.31*spec,magnify);
        alpha=mix(alpha,.97,magnify);
      #endif
    #endif
    float rimFade=smoothstep(.11,.34,clear)*(1.-smoothstep(.36,.8,clear));
    color+=vec3(.13,.055,.028)*rimFade;
    gl_FragColor=vec4(color,clamp(alpha*strength*(1.-clear),0.,.98));
  }`

const fluidFragment=`
  ${aperture}
  ${sampleLumen}
  uniform float release,lumen,clarity;
  #if ORGAN == -1
    varying float mobilityAt;
  #endif
  uniform vec3 bolus;
  uniform float level,phase,strength,aperture,reach,contents,mixing,amount,impact;
  uniform vec3 dark,light,splash,focusPoint;
  uniform float openFold;
  #ifdef MENISCUS
    varying float surface;
  #endif
  varying vec3 world,vN;
  #if ORGAN >= 0
    varying vec3 radial;
    varying float station;
  #endif
  `+noise+`
  void main(){
    float clear=occlusion();
    #ifdef MENISCUS
      clear*=1.-.69*smoothstep(.015,.068,lens.z);
    #endif
    if(clear>.988)discard;
    float wet=1.;
    float head=0.;
    vec3 p=world*1000.;
    #if ORGAN == 1
      if(world.y>level)discard;
      head=1000.*(level-world.y);
    #elif ORGAN == -4
      if(world.y<level)discard;
      wet=smoothstep(0.,.0017,reach)*smoothstep(0.,.087,contents)*smoothstep(0.,.38,aperture);
      if(wet<.005)discard;
    #elif ORGAN == 2
      float x=(station-36.)/240.;
      if(x>reach || contents<.001) discard;
      float wave=sin(station*.89-3.*phase);
      wet=smoothstep(.0,.0017,reach-x)*smoothstep(.0,.087,contents);
      head=length(radial)*2400.*(1.-surface)*contents;
      wet*=1.-.83*openFold*(1.-smoothstep(.004,.012,distance(world,focusPoint)));
      if(wet<.005) discard;
    #endif
    float tick=phase*.69;
    float eddy=fleck(p*.085+vec3(tick,.38*tick,0.));
    float crema=fleck(p*.2+eddy*2.-vec3(.24*tick,tick,.14*tick));
    vec2 offset=(world.xz-splash.xz)*1000.;
    float distanceToJet=length(offset);
    float disturbance=impact*exp(-distanceToJet*.074);
    #if ORGAN == -1
      vec3 normal=normalize(cross(dFdx(p),dFdy(p)));
      normal*=normal.y<0.?-1.:1.;
      float carrier=sin(.72*distanceToJet-phase*13.+2.4*eddy);
      vec2 tilt=offset/max(.001,distanceToJet)*carrier*disturbance*.21;
      tilt+=vec2(sin(p.x*.21-phase*2.2+eddy*2.3),cos(p.z*.38-phase*2.57+crema*1.1))*.048;
      normal.xz+=tilt+vec2(dFdx(eddy),dFdy(eddy))*.077;
      vec3 n=normalize(mat3(viewMatrix)*normal);
    #else
      vec3 n=normalize(vN);
    #endif
    if(n.z<0.) n=-n;
    n=gradient(n,(.55*eddy+.27*crema)*(1.+1.9*disturbance));
    float fresnel=pow(max(0.,1.-abs(n.z)),2.45);
    float foam=.0;
    float pool=0.;
    #if ORGAN == -1
      float bubbles=fleck(p*2.16+vec3(.23*tick,.24*tick,-tick));
      float film=smoothstep(.61,.86,crema)*smoothstep(.28,.62,eddy);
      float edge=1.-smoothstep(.0,.3,mobilityAt);
      foam=clamp(.51*film*mixing+bubbles*disturbance+.18*edge*mixing,0.,.87);
      pool=1.;
    #elif ORGAN == 1
      pool=1.-smoothstep(.0,1.35,head);
    #endif
    #if ORGAN == 2
      float lead=reach-(station-36.)/240.;
      pool=.16+.65*surface+.12*wave;
      foam=.34*(1.-smoothstep(.0,.025,lead))+.11*smoothstep(.4,.68,crema);
    #endif
    float depth=1.-exp(-head*.064);
    float scatter=mix(.14+.54*eddy,.39+.45*eddy,pool);
    vec3 drink=mix(dark,light,scatter*(1.-.68*depth));
    #if ORGAN == 2
      float solute=suspended(lens.w,2.).x;
      float front=smoothstep(.0,.035,reach-x);
      float swirl=.5+.5*cos(1.41*station-3.*phase+3.1*eddy);
      float carried=front*lumen*(.15+.31*swirl*crema);
      drink=mix(drink,vec3(.94,.632,.264),carried+.42*solute);
    #elif ORGAN == 0 || ORGAN == -3
      drink=mix(drink,vec3(.92,.638,.283),.38*suspended(lens.w,0.).x);
    #else
      vec3 delta=(world-bolus)*1000.;
      vec3 axis=vec3(viewMatrix[0].z,viewMatrix[1].z,viewMatrix[2].z);
      float separation=dot(axis,delta);
      vec3 projected=delta-axis*separation;
      float haze=release*exp(-.0009*dot(projected,projected)-.018*abs(separation));
      float plume=smoothstep(.23,.68,eddy*.53+.47*crema)*haze;
      drink=mix(drink,vec3(.978,.832,.58),plume*.69+.46*suspended(lens.w,1.).x);
    #endif
    drink=mix(drink,vec3(1.,.85,.63),foam);
    #if ORGAN == -2 || ORGAN == -3
      vec3 amber=drink*(.85+.16*eddy);
    #else
      vec3 amber=mix(vec3(.52,.38,.22),drink,amount);
    #endif
    amber*=.83+.25*dot(n,normalize(vec3(-.35,.43,.94)));
    float grain=fleck(p*.79+vec3(phase,2.8*phase,phase));
    amber*=.91+.16*grain;
    float ring=pow(max(0.,dot(n,normalize(vec3(.17,.51,.87)))),58.);
    amber+=vec3(1.,.875,.627)*(highlight(n)*(.64+pool)+.136*fresnel+.41*ring+.19*pool);
    #if ORGAN == -1
      vec3 reflected=reflect(vec3(0.,0.,-1.),n);
      float environment=smoothstep(.12,.86,reflected.y+.24*reflected.x);
      float streak=smoothstep(.91,.993,dot(reflected,normalize(vec3(-.68,.51,-.73))));
      amber*=.81+.15*crema+.084*environment;
      amber+=vec3(.186,.218,.25)*fresnel*(.28+environment)+vec3(.365,.323,.265)*streak;
      amber+=edge*vec3(.18,.121,.093)*(.36+.64*light.r);
    #elif ORGAN == 1
      float strata=1.-exp(-.036*head);
      vec3 falloff=exp(-strata*vec3(.23,.42,.52));
      amber*=mix(falloff,vec3(1.),.53*clarity);
      amber+=light*exp(-2.47*head)*.27;
    #endif
    float filmDepth=mix(.77+.2*fresnel,.32+.24*depth+.18*pool+.23*fresnel,clarity);
    #if ORGAN == -3 || ORGAN == -2
      vec3 reflected=reflect(vec3(0.,0.,-1.),n);
      float broad=smoothstep(.42,.99,dot(reflected,normalize(vec3(-.81,.54,.33))));
      float gleam=exp(-94.*pow(abs(reflected.x+.61+.07*reflected.y),2.))*smoothstep(.17,.78,reflected.z);
      float band=max(0.,dot(reflected,normalize(vec3(.74,.18,-.66))));
      float edge=smoothstep(.05,.65,fresnel);
      float film=.18*broad+.37*gleam+.32*pow(band,8.)+.24*edge;
      amber=mix(amber,amber*vec3(.77,.96,1.1)+vec3(.018,.072,.098),.78*clarity);
      amber+=mix(vec3(1.,.79,.55),vec3(.79,.935,1.),clarity)*film;
      filmDepth=min(.96,filmDepth+.23*clarity+.63*film);
    #endif
    gl_FragColor=vec4(amber,strength*wet*(1.-clear)*filmDepth);
  }`

export function finish(shared:ReturnType<typeof uniforms>,region:number,layer:'shell'|'lining'|'liquid') {
  const liquid=layer==='liquid'
  const defines:Record<string,number>={ORGAN:region}
  if(layer==='lining') defines.INSIDE=1
  if(liquid&&region===2)defines.MENISCUS=1
  return new ShaderMaterial({
    uniforms:shared,transparent:true,defines,depthTest:true,depthWrite:layer==='lining'||liquid&&region!==2,side:liquid?DoubleSide:FrontSide,
    vertexShader:region>=0 ? wallVertex : `${projectTissue}
      varying vec3 world,vN;
      #if ORGAN == -1
        attribute float mobility;
        varying float mobilityAt;
      #endif
      void main(){
        #if ORGAN == -1
          mobilityAt=mobility;
        #endif
        world=position;
        vN=normalMatrix*normal;
        gl_Position=projectTissue(position);
      }`,
    fragmentShader:liquid?fluidFragment:tissueFragment,
  })
}
