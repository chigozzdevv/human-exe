import { DoubleSide, FrontSide, Mesh, ShaderMaterial, type Scene } from 'three'
import type { Body } from '#player'
import { ease } from '../atlas/journey.ts'
import { noise } from '../texture.ts'
import type { Muscle, Unit } from './fit.ts'
import { applyPose, attach, poseUniforms, stepShader, type Posture } from './joints.ts'

const tissues={bone:0,meniscus:1,cartilage:2,ligament:3,muscle:4}
type Surface=Unit['details'][number]

function layer(unit:Unit,part:Surface,body:Body){
  const {material,key,geometry}=part
  const muscle=material==='muscle',bone=material==='bone'
  attach(body,geometry,key)
  const shader=new ShaderMaterial({
    transparent:true,side:muscle||bone?FrontSide:DoubleSide,depthWrite:!muscle,
    defines:{LOWER_BODY:1},
    uniforms:{...poseUniforms(),center:{value:unit.knee},amount:{value:0},kind:{value:tissues[material]},work:{value:0}},
    vertexShader:`
      ${stepShader}
      uniform vec3 center;
      uniform float work,kind;
      varying vec3 n,p;
      void main(){
        n=normalMatrix*normal;
        p=(position-center)*1000.;
        vec3 q=position;
        if(kind==4.)q+=normal*(.0018*work*smoothstep(55.,128.,abs(p.y)));
        stepLeg(q,n);
        gl_Position=projectionMatrix*viewMatrix*vec4(q,1.);
      }`,
    fragmentShader:noise+`
      uniform float kind,amount,work;
      varying vec3 p,n;
      void main() {
        float h=abs(p.y);
        bool shell=kind==4.;
        float alpha=amount*(1.-smoothstep(shell?290.:105.,shell?398.:203.,h));
        if(alpha<.003)discard;
        float coarse=fleck(.14*p);
        float grain=fleck(p*1.17);
        float fibers=fleck(p*vec3(1.43,.091,1.75)+.51*coarse);
        float fiber=pow(1.-abs(fibers*2.-1.),4.);
        vec3 axis=normalize(n);
        if(axis.z<0.)axis=-axis;
        vec3 normal=gradient(axis,kind<2.5?.17*coarse+.031*grain:.39*fibers+.23*fiber);
        float light=dot(normal,normalize(vec3(-.64,.76,.55)));
        float rim=pow(1.-max(0.,normal.z),2.);
        vec3 color=vec3(.89,.769,.63)*(.94+.09*grain+.13*coarse);
        float spec=.61;
        if(kind==1.)color=vec3(.50,.653,.659)*(.87+.17*coarse);
        if(kind==2.){color=vec3(.81,.878,.857);spec=1.1;}
        if(kind==3.)color=vec3(.93,.77,.566)*(.82+.27*fiber+.18*grain);
        if(shell) {
          color=mix(vec3(.34,.075,.066),vec3(.846,.215,.143),.35*fiber+.32*coarse+.27*fibers+.1*work);
          color+=vec3(.23,.19,.17)*pow(max(0.,coarse-.21),3.);
          alpha*=.29+.46*rim+.27*smoothstep(51.,118.,h);
        }
        color*=.68+.37*light;
        color+=spec*highlight(normal)+rim*vec3(.14,.16,.18);
        gl_FragColor=vec4(color,alpha);
      }`,
  })
  shader.forceSinglePass=true
  const mesh=new Mesh(geometry,shader)
  mesh.frustumCulled=false
  mesh.renderOrder=muscle?4:bone?0:1
  return {mesh,side:unit.side,material}
}

export function articulation(scene:Scene,muscle:Muscle){
  const body=muscle.id.endsWith('female')?'female':'male'
  const detail=muscle.legs.flatMap(leg=>leg.details.map(part=>layer(leg,part,body)))
  for(const {mesh} of detail)scene.add(mesh)
  return {
    animate(stance:Posture,load:number,span:number,knee:number) {
      const visible=load*ease(span,.069,.142)
      for(const {mesh,material,side} of detail) {
        const sleeve=material==='muscle'
        const amount=visible*(sleeve?.8:knee*(material==='bone'?.77:.93))
        mesh.visible=amount>.001
        if(!mesh.visible)continue
        const m=mesh.material
        applyPose(m,stance)
        m.uniforms.amount.value=amount
        m.uniforms.work.value=stance?.transforms[side==='l'?1:5].y??0
      }
    },
    dispose(){for(const {mesh}of detail)mesh.material.dispose()},
  }
}
