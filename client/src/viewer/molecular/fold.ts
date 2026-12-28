import { InstancedBufferAttribute,Quaternion,SphereGeometry,Vector3 } from 'three'
import { ribbon } from './ribbon.ts'
import { residue,type Protein } from '../../simulation/molecular/library.ts'
import { point, type Slide } from '../micro/slide.ts'
import { atoms,coordinates } from './atoms.ts'

const forward=point(0,0,1),vertical=point(0,1)
export function proteinSpace(model:Protein,reference?:Protein,omitLigand=false) {
  const chain=model.trace.map(row=>row.map(p=>new Vector3(...p)))
  const backbone=chain.flat()
  const centroid=backbone.reduce((v,p)=>v.add(p),point()).divideScalar(backbone.length)
  const normal=model.axis?new Vector3(...model.axis).normalize():undefined
  const rotate=normal?new Quaternion().setFromUnitVectors(normal,vertical):
    centroid.lengthSq()>.1?new Quaternion().setFromUnitVectors(centroid.clone().normalize(),point(0,0,-1)):new Quaternion()
  if(normal){
    const center=centroid.clone().applyQuaternion(rotate)
    rotate.premultiply(new Quaternion().setFromAxisAngle(vertical,Math.atan2(-center.x,-center.z)))
  }
  const positions=coordinates(model).map(p=>p.applyQuaternion(rotate))
  if(reference&&reference!==model){
    const target=proteinSpace(reference)
    const pairs=model.names.flatMap((name,i)=>{
      if(!name.endsWith('.CA'))return []
      const j=reference.names.indexOf(name)
      return j<0?[]:[[positions[i],target.positions[j]]]
    })
    if(pairs.length<3)throw Error('Insufficient shared residues between '+model.id+' and '+reference.id)
    const sin=pairs.reduce((sum,[a,b])=>sum+a.z*b.x-a.x*b.z,0)
    const cos=pairs.reduce((sum,[a,b])=>sum+a.z*b.z+a.x*b.x,0)
    const match=new Quaternion().setFromAxisAngle(vertical,Math.atan2(sin,cos))
    for(const p of positions)p.applyQuaternion(match)
    rotate.premultiply(match)
  }
  const pivot=centroid.applyQuaternion(rotate)
  for(const p of backbone)p.applyQuaternion(rotate)
  const marker=residue(model,omitLigand)
  const landmarks=marker&&model.names.map(name=>name.startsWith(marker.prefix))
  const primary=landmarks?positions.filter((_,i)=>landmarks[i]):positions.slice(0,model.count)
  const site=primary.length?primary.reduce((v,p)=>v.add(p),point()).divideScalar(primary.length):point()
  const reach=Math.max(5,...primary.map(p=>p.length()+1.5))
  const ligand=Math.max(3.86,...primary.map(p=>p.distanceTo(site)+.97))
  const radius=backbone.reduce((d,p)=>Math.max(d,p.distanceTo(pivot)),0)
  return {positions,pivot,chain,backbone,radius,reach,site,ligand,landmarks}
}

export function fold(s:Slide,model:Protein,space:ReturnType<typeof proteinSpace>,omitLigand=false) {
  const {positions,chain,reach,landmarks}=space
  const eye={value:forward.clone()},aperture={value:0}
  const common='uniform vec3 site; uniform vec3 eye; uniform float aperture; varying vec3 anchor;'
  const vertex=`
    #ifdef USE_INSTANCING
      anchor=instanceMatrix[3].xyz;
    #else
      anchor=p.xyz;
    #endif
  `
  const clip=`
    vec3 local=anchor-site;
    float projected=dot(local,eye);
    float d=length(local-eye*projected);
    float gate=aperture*(${Math.min(27,reach*1.12).toFixed(3)}+max(0.,projected)*.48);
    float cut=.435+1.53*smoothstep(2.,6.,d)-.28*aperture;
    if(projected>cut&&d<gate)discard;
  `
  const uniforms={eye,aperture,site:{value:space.site}}
  const hues=[0x4184aa,0x34a392,0x8e90cd,0x6685b2,0x58a09f]
  const material=hues.map(tint=>{
    const silk=s.membrane(tint,.062,1,.24,{
      common,vertex,fragment:clip+`
        if(length(local)<aperture*${Math.min(23,space.ligand+2.85).toFixed(3)})discard;
      `,
      color:`
        color*=.54+.76*light;
        color+=vec3(.084,.14,.18)*rim;
      `,
    })
    Object.assign(silk.uniforms,uniforms)
    return silk
  })
  for(const [i,path] of chain.entries())s.put(ribbon(path),material[i%material.length])
  const bound=model.count+(model.context??0)
  const surface=landmarks?{
    common:common+'varying float focus;',
    attributes:'attribute float focal;',
    vertex:vertex+'focus=focal;',
    fragment:'if(focus<.5){'+clip+'}',
    color:'color*=mix(1.-aperture*.44,1.+aperture*.29,focus);',
  }:{common,vertex,fragment:clip}
  const wall=atoms(s,model,positions,0x467b8b,bound,positions.length,surface,landmarks)
  Object.assign(wall.material.uniforms,uniforms)
  if(model.count&&!omitLigand)atoms(s,model,positions,0xe7a452,0,model.count)
  if(model.context&&!omitLigand){
    const context=atoms(s,model,positions,0x9a6650,model.count,bound,{
      common,vertex,fragment:'if(dot(anchor,eye)>0. && aperture>.15)discard;',
    })
    Object.assign(context.material.uniforms,uniforms)
  }
  const coordination=model.coordination??[]
  const links=model.contacts.filter(([a,b])=>!coordination.some(([i,j])=>i===a&&j===b||i===b&&j===a))
  function markers(pairs:number[][],tint:number,n:number,r:number){
    if(!pairs.length||omitLigand)return
    const geometry=new SphereGeometry(1,9,6)
    const tips=new InstancedBufferAttribute(new Float32Array(n*pairs.length*3),3)
    geometry.setAttribute('partner',tips)
    const ink=s.membrane(tint,.056,1,.65,{
      common,attributes:'attribute vec3 partner;',vertex:'anchor=partner;',fragment:clip,
      color:'color+=vec3(.21,.21,.19);',
    })
    Object.assign(ink.uniforms,uniforms)
    const marker=s.group(n*pairs.length,ink,geometry)
    for(const [a,b] of pairs)for(let i=0;i<n;i++){
      const tip=a>=bound?positions[a]:b>=bound?positions[b]:point()
      tips.setXYZ(marker.mesh.count,tip.x,tip.y,tip.z)
      const p=point().lerpVectors(positions[a],positions[b],.25+.5*i/(n-1))
      marker.add(p.x,p.y,p.z,r)
    }
    return marker.mesh
  }
  const contacts=markers(links,0xeac786,5,.071)
  const metal=markers(coordination,0x64c9de,8,.098)
  return (direction:Vector3,cut:number)=>{
    eye.value.copy(direction)
    aperture.value=cut
    if(contacts)contacts.visible=cut>.47
    if(metal)metal.visible=cut>.28
    wall.root.visible=cut>.008
  }
}
