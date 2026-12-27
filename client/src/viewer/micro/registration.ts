import {Matrix3,Matrix4,OrthographicCamera,Vector3} from 'three'
import {followChest,type RespiratoryPose} from '../heart/motion.ts'

export type Mount={camera:OrthographicCamera,motion:RespiratoryPose,
  carrier?:import('../renal/carrier.ts').CarrierMount,resistance?:import('../muscle/resistance.ts').Resistance,
  gastric?:number,pump?:import('../gland/apical.ts').PumpMount,wall?:import('./window.ts').WallMount}
export type Attachment=ReturnType<typeof localCamera>['attachment']
type Site={world:Matrix4,local:Matrix4}

export function localCamera(unit:number,close=false,thickness=0){
  const camera=new OrthographicCamera()
  camera.matrixAutoUpdate=camera.matrixWorldAutoUpdate=false
  const centre=new Vector3(),target=new Vector3(),p=new Vector3(),q=new Vector3()
  const derivative=new Matrix3(),residual=new Vector3()
  const offset=new Vector3(),delta=new Vector3(),registration=new Matrix4()
  const uniforms={
    tissueToBody:{value:new Matrix4()},bodyToView:{value:new Matrix4()},
    basePoint:{value:centre},offsetHeart:{value:new Vector3()},localPoint:{value:offset},breath:{value:0},correction:{value:0},
  }
  const attachment={
    common:`
      ${followChest}
      uniform mat4 tissueToBody,bodyToView;
      uniform vec3 basePoint,offsetHeart,localPoint;
      uniform float breath,correction;
    `,
    vertex:`
      if(correction>0.) {
        vec3 shift=mat3(tissueToBody)*(p.xyz-localPoint);
        vec3 a=chestOffset(basePoint.xz,offsetHeart,breath);
        vec3 b=chestOffset(basePoint.xz+shift.xz,offsetHeart+shift,breath);
        p.xyz=mix(p.xyz,localPoint+mat3(bodyToView)*(shift+(b-a)),correction);
      }
    `,
    uniforms,
  }
  function align(parent:OrthographicCamera,site:Site,pose:RespiratoryPose){
    const depth=(parent.far+parent.near)*.5
    target.set(0,0,-depth).applyMatrix4(parent.matrixWorld)
    centre.setFromMatrixPosition(site.world)
    if(pose.point(centre,p).distanceToSquared(target)>.00016)centre.copy(target)
    // Invert the respiratory displacement near the tissue before projecting its local axes.
    for(let j=0;j<10;j++){
      residual.subVectors(target,pose.point(centre,p))
      const error=residual.lengthSq()
      if(error<1e-25)break
      for(let i=0;i<3;i++){
        residualAxis(i).toArray(derivative.elements,i*3)
      }
      delta.copy(residual).applyMatrix3(derivative.invert())
      if(!Number.isFinite(delta.lengthSq())||delta.lengthSq()<1e-28)delta.copy(residual)
      for(let scale=1;scale>=.0625;scale*=.5){
        q.copy(centre).addScaledVector(delta,scale)
        if(pose.point(q,p).distanceToSquared(target)<error){
          centre.copy(q)
          break
        }
        if(scale===.0625)centre.add(residual)
      }
    }
    function residualAxis(i:number){
      const step=2e-6
      p.copy(centre).setComponent(i,centre.getComponent(i)+step)
      q.copy(centre).setComponent(i,centre.getComponent(i)-step)
      return pose.point(p,p).sub(pose.point(q,q)).multiplyScalar(.5/step)
    }
    offset.copy(centre).applyMatrix4(site.local)
    for(let i=0;i<3;i++){
      delta.setFromMatrixColumn(site.world,i).multiplyScalar(2)
      p.addVectors(centre,delta)
      q.subVectors(centre,delta)
      pose.point(p,p)
      pose.point(q,q)
      p.sub(q).multiplyScalar(.25).toArray(registration.elements,i*4)
    }
    p.copy(offset).applyMatrix4(registration.setPosition(0,0,0))
    registration.setPosition(q.subVectors(target,p))
    const view=camera.matrixWorldInverse.multiplyMatrices(parent.matrixWorldInverse,registration)
    const span=(parent.top-parent.bottom)/unit
    const distance=Math.max(close?Math.min(1240,span*4+.033):1240,span*1.7,.62*thickness/unit)
    view.elements[14]+=depth
    for(let i=0;i<15;i++)view.elements[i]/=unit
    view.elements[14]-=distance
    camera.matrixWorld.copy(view).invert()
    camera.left=parent.left/unit
    camera.right=parent.right/unit
    camera.top=parent.top/unit
    camera.bottom=parent.bottom/unit
    camera.near=distance*.1
    camera.far=distance*1.9
    camera.updateProjectionMatrix()
    const blend=Math.min(1,Math.max(0,(Math.max(thickness,unit*span)-.000086)/.000195))
    const amount=blend*blend*(3-2*blend)
    uniforms.correction.value=amount
    uniforms.tissueToBody.value.copy(site.world)
    uniforms.bodyToView.value.copy(registration).invert()
    uniforms.offsetHeart.value.subVectors(centre,pose.uniforms.cardiacCenter.value)
    uniforms.breath.value=pose.uniforms.inspiration.value
    // The local tangent alone cannot follow a curved vessel over several millimetres.
    function bend(v:Vector3){
      q.copy(v).applyMatrix4(site.world)
      return pose.point(q,v).applyMatrix4(uniforms.bodyToView.value)
    }
    return {camera,span,distance,bend}
  }
  return {camera,align,attachment}
}
