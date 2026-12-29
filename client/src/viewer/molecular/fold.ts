import { InstancedBufferAttribute,Matrix4,Quaternion,SphereGeometry,Vector3 } from 'three'
import { registerLigand } from './isolation.ts'
import { atomFrame } from './aim.ts'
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
  const aim=atomFrame(model,positions,landmarks)
  return {positions,rotate,pivot,chain,backbone,radius,reach,site,ligand,landmarks,aim}
}

export function fold(s:Slide,model:Protein,space:ReturnType<typeof proteinSpace>,omitLigand=false) {
  const {positions,chain,reach,landmarks,aim}=space
  const eye={value:forward.clone()},aperture={value:0},proximity={value:0}
  const common='uniform vec3 site; uniform vec3 eye; uniform float aperture,proximity,permeation; varying vec3 anchor;'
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
  const uniforms={eye,aperture,proximity,permeation:{value:0},site:{value:space.site.clone()}}
  const hues=[0x4184aa,0x34a392,0x8e90cd,0x6685b2,0x58a09f]
  const material=hues.map(tint=>{
    const silk=s.membrane(tint,.062,1,.24,{
      common,vertex,fragment:clip+`
        if(length(local)<aperture*${Math.min(23,space.ligand+2.85).toFixed(3)})discard;
      `,
      color:`
        color*=(.54+.76*light)*(1.-.51*permeation);
        color+=vec3(.084,.14,.18)*rim;
      `,
    })
    Object.assign(silk.uniforms,uniforms)
    return silk
  })
  for(const [i,path] of chain.entries())s.put(ribbon(path),material[i%material.length])
  const bound=model.count+(model.context??0)
  const accent=landmarks??model.atoms.map((_,i)=>aim.ids.includes(i))
  function layer(from:number,to:number,tint:number,material:string) {
    const surface={
      common:common+'varying float focus,attached;',
      attributes:'attribute vec2 focal;',
      vertex:vertex+'focus=focal.x;attached=focal.y;',
      fragment:`
        if((attached<.5||proximity<.15)${landmarks?'&&focus<.5':''}){
          ${material}
          vec3 offset=anchor-site;
          float front=dot(offset,eye);
          if(front>.39&&length(offset-front*eye)<proximity*(2.41+.46*front))discard;
        }
      `,
      color:`
        ${landmarks?'color*=mix(1.-aperture*.44,1.+aperture*.29,focus);':''}
        color*=mix(1.-proximity*(.55-.31*attached),1.+proximity*.32,focus);
        color+=vec3(.16,.81,.73)*rim*rim*proximity*focus;
        color*=1.-permeation*(.21+.36*smoothstep(1.9,6.,length(anchor-site)));
      `,
    }
    const group=atoms(s,model,positions,tint,from,to,surface,{accent,bonded:aim.bonded})
    Object.assign(group.material.uniforms,uniforms)
    return group
  }
  const wall=layer(bound,positions.length,0x467b8b,clip)
  const primary=model.count&&!omitLigand?layer(0,model.count,0xe7a452,''):undefined
  if(primary)registerLigand(primary.balls,model,new Matrix4().makeRotationFromQuaternion(space.rotate))
  const ligand=primary?.root
  if(model.context&&!omitLigand)layer(model.count,bound,0x9a6650,'if(dot(anchor,eye)>0. && aperture>.15)discard;')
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
      const tip=accent[a]&&accent[b]?aim.center:a>=bound?positions[a]:b>=bound?positions[b]:point()
      tips.setXYZ(marker.mesh.count,tip.x,tip.y,tip.z)
      const p=point().lerpVectors(positions[a],positions[b],.25+.5*i/(n-1))
      marker.add(p.x,p.y,p.z,r)
    }
    return marker.mesh
  }
  if(aim.pair?.kind==='nearest')links.push([aim.pair.a,aim.pair.b])
  const contacts=markers(links,0xeac786,5,.071)
  const metal=markers(coordination,0x64c9de,8,.098)
  return (direction:Vector3,cut:number,near:number,permeation=0,center?:Vector3)=>{
    eye.value.copy(direction)
    proximity.value=near
    uniforms.site.value.copy(space.site).lerp(aim.center,near)
    const channel=permeation>.01
    uniforms.permeation.value=permeation
    if(channel&&center)uniforms.site.value.copy(center)
    aperture.value=cut
    if(ligand)ligand.visible=!channel
    if(contacts)contacts.visible=cut>.47&&!channel
    if(metal)metal.visible=cut>.28
    wall.root.visible=cut>.008
  }
}
