import { DoubleSide, FrontSide, ShaderMaterial, Vector3,type Box3 } from 'three'
import { acinarMotion } from './motion.ts'
import { followChest } from '../heart/motion.ts'
import { lobules, noise } from '../texture.ts'
import {sampleLumen,type parcelField} from '../flow/volume.ts'

export function finish(type:number,core:Vector3,diaphragm:Box3,field:ReturnType<typeof parcelField>['uniforms'],channel:number,medicated:{value:boolean}) {
  const airway=type===2||type===3||type===6
  return new ShaderMaterial({
    transparent:true,side:type<2?FrontSide:DoubleSide,depthWrite:type!==0&&!airway,depthTest:true,
    uniforms:{...field,medicated,channel:{value:channel},openings:{value:[new Vector3(),new Vector3()]},site:{value:new Vector3()},scale:{value:1},center:{value:diaphragm.getCenter(new Vector3())},extent:{value:diaphragm.getSize(new Vector3())},activation:{value:0},kind:{value:type},heart:{value:core},breath:{value:0},opacity:{value:1},span:{value:1},range:{value:1}},
    vertexShader:`
      varying vec3 P,N;
      uniform vec3 heart,site;
      uniform float breath,scale;
      ${followChest}
      ${acinarMotion}
      void main(){
        P=position;
        N=normalMatrix*normal;
        vec3 world=${type===7?'deformAirspace(P,site,heart,breath,scale)':'thorax(P,heart,breath)'};
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:noise+lobules+sampleLumen+`
      varying vec3 P,N;
      uniform float kind,opacity,span,range,activation,channel;
      uniform bool medicated;
      uniform vec3 heart,center,extent,openings[2];
      float thread(float x,float w){
        float width=max(.19,fwidth(x));
        return (1.-smoothstep(w,w+width*.36,abs(sin(x))))*(1.-smoothstep(1.2,3.9,width));
      }
      void main(){
        vec3 n=normalize(N)*(gl_FrontFacing?1.:-1.);
        vec3 pos=P*1000.;
        float depth=abs(gl_FragCoord.z-.5)*range;
        float nearDetail=1.-smoothstep(.013,.062,span);
        float alpha=opacity;
        if(kind==2.)alpha*=mix(.17,.75,smoothstep(.008,.091,span));
        if(kind==6.)alpha*=.76;
        if(kind==3.){
          float distance=min(length(P-openings[0]),length(P-openings[1]));
          float branch=1.-smoothstep(.00288,.00618,distance);
          float local=1.-smoothstep(span*.66,span*1.27,depth);
          alpha*=mix(smoothstep(.002,.014,span)*(1.-nearDetail*(1.-local)),1.31*local,nearDetail*branch);
        }else if(kind==7.)alpha*=1.-smoothstep(max(span*.81,.00131),max(span*1.56,.00188),depth);
        else alpha*=1.-nearDetail*smoothstep(span*.13,span*.66,depth);
        if(alpha<.002)discard;
        float cloud=fleck(pos*.087);
        float f=fleck(pos*.43);
        float grain=fleck(pos*2.44);
        float height=(f-.5)*.12+(grain-.5)*.045;
        float wetness=.48;
        vec3 tint=vec3(.82,.41,.33);
        if(kind==0.){
          vec3 cell=septa(pos*vec3(.078,.070,.078)+.19*cloud+.043*f);
          float width=min(.18,max(.02,fwidth(cell.x)));
          float seam=1.-smoothstep(.015,.044+width,cell.x);
          float detail=1.-smoothstep(.42,1.1,span);
          float hair=thread(cell.x*31.+f*2.6+2.*grain,.04);
          float dark=cell.y*cell.y;
          tint=mix(vec3(.53,.20,.20),vec3(1.,.67,.56),.44*cloud+.26*f+.30*cell.z);
          tint+=vec3(.11,.095,.075)*seam*(.53+.47*detail)-.095*dark;
          tint-=vec3(.022,.043,.054)*hair*detail;
          height+=detail*(seam*.12+.028*hair)-.12*dark;
          wetness=.83;
          alpha*=.68+.34*pow(1.-abs(n.z),1.75);
        }else if(kind==1.){
          vec3 q=(P-center)/extent;
          float dome=smoothstep(.06,.43,q.y);
          vec2 sheet=q.xz-vec2(-.013,.067);
          float rightLeaf=length((sheet+vec2(.105,.064))*vec2(5.81,4.85));
          float leftLeaf=length((sheet-vec2(.116,-.043))*vec2(7.53,6.88));
          float midLeaf=length((sheet-vec2(.022,.081))*vec2(6.64,6.54));
          float edge=min(min(rightLeaf,leftLeaf),midLeaf);
          float central=(1.-smoothstep(.89,1.19,edge+.15*cloud))*smoothstep(.087,.32,q.y);
          float angle=atan(sheet.y+.0001,sheet.x);
          float radial=length(sheet);
          float back=1.-smoothstep(-.27,.09,sheet.y);
          float bend=4.2*sin(5.*angle+.32*cloud)+1.9*cos(9.*angle+1.5*radial);
          float phase=mix(93.*angle+6.*q.y+bend,208.*q.x+3.3*q.y,back*(1.-dome));
          phase+=1.041*cloud+.58*f;
          float ruffle=cos(phase+.28*sin(1.7*phase));
          float strand=thread(phase+grain*.67,.048);
          float fibril=thread(phase*3.12+f,.11);
          float crossing=thread(dot(pos,vec3(.61,-.42,.24))+2.2*cloud+f,.14);
          vec3 tendon=mix(vec3(.43,.329,.296),vec3(.96,.868,.711),.28*cloud+.33*f+.23*crossing+.13);
          vec3 basal=mix(vec3(.298,.077,.094),vec3(.643,.29,.217),.45*cloud+.115*ruffle+.39*f);
          float engaged=(1.-central)*activation;
          tint=mix(basal+vec3(.14,.112,.081)*strand+.067*fibril,tendon,central);
          tint+=engaged*vec3(.119,.079,.056)*(.81+.188*ruffle);
          height+=.054*ruffle+.083*strand+.058*fibril+.041*central*crossing;
          wetness=.47+.36*central;
          alpha*=.186+.58*dome+.132*central+.084*strand+.12*abs(n.y);
        }else if(kind==2.)tint=mix(vec3(.72,.51,.40),vec3(.97,.85,.68),.3+.35*f+.35*cloud);
        else if(kind==3.)tint=mix(vec3(.64,.28,.22),vec3(.95,.63,.51),.37+.41*cloud+.22*f);
        else if(kind==4.)tint=vec3(.13,.34,.57);
        else if(kind==5.)tint=vec3(.81,.14,.12);
        else if(kind==6.)tint=mix(vec3(.61,.33,.25),vec3(.91,.58,.43),f);
        else tint=mix(vec3(.44,.18,.16),vec3(.71,.39,.29),fleck(pos*112.));
        if((kind==3.||kind==6.)&&span<.091){
          float detail=1.-smoothstep(.036,.091,span);
          float pores=fleck(pos*11.9);
          float film=fleck(pos*29.4);
          float mottling=fleck(pos*2.4+.5*cloud);
          tint=mix(tint,tint*(.66+.131*pores+.137*film+.21*mottling)+vec3(.062,-.037,-.026),detail);
          height+=detail*((pores-.5)*.06+(film-.5)*.027+(mottling-.5)*.05);
          wetness=mix(wetness,.72,detail);
        }
        n=gradient(n,height);
        float rim=pow(1.-abs(n.z),2.);
        float direct=dot(normalize(vec3(-.37,.65,.7)),n);
        float glow=highlight(n)*wetness;
        float diffuse=.59+.36*direct+.16*height;
        vec3 scatter=vec3(.145,.043,.034)*max(0.,.35-direct);
        vec3 color=tint*diffuse+glow+.13*rim+scatter;
        if(channel>=0.){
          vec2 cloud=suspended(range,channel);
          vec3 body=medicated?vec3(.995,.724,.343):mix(vec3(.37,.88,.99),vec3(1.,.48,.19),cloud.y);
          float weight=sqrt(cloud.x)*smoothstep(.06,.61,abs(n.z));
          color=mix(color,body,.93*weight);
          alpha+=min(1.,alpha*2.)*(1.-alpha)*weight;
        }
        gl_FragColor=vec4(color,alpha);
      }`,
  })
}
