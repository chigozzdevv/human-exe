import { Color, CylinderGeometry, Group, Matrix4, InstancedMesh, Object3D, Quaternion, SphereGeometry, Vector3,
  type WebGLRenderer,type WebGLRenderTarget } from 'three'
import type { BindingSite } from '../../simulation/sites.ts'
import type { Frame } from '#player'
import { slide,point,type Slide } from './slide.ts'

const elements:Record<string,number>={N:0x7199f8,O:0xd83843,CL:0x91bf63,S:0xebe398,F:0x82bf9a,FE:0xd94b25}

function orient(points:Vector3[]) {
  const axis=point()
  const stride=Math.max(1,Math.ceil(points.length/85))
  let best=-Infinity
  for(let i=0;i<160;i++) {
    const n=point().setFromSphericalCoords(1,Math.acos(1-2*(i+.5)/160),2.39996*i)
    let score=0
    for(let j=0;j<points.length;j+=stride) for(let k=0;k<j;k+=stride){
      const a=points[j],b=points[k],dz=a.dot(n)-b.dot(n)
      const r=a.distanceToSquared(b)-dz*dz
      score-=Math.exp(-r/1.33)
    }
    if(score>best){best=score;axis.copy(n)}
  }
  return new Quaternion().setFromUnitVectors(axis,point(0,0,1))
}

function basis(points:Vector3[]) {
  const [origin,a,b]=points
  const axis=a.clone().sub(origin).normalize()
  const normal=b.clone().sub(origin).cross(axis).normalize()
  const tangent=normal.clone().cross(axis)
  return new Matrix4().makeBasis(axis,tangent,normal).setPosition(origin)
}

export function align(source:Vector3[],target:Vector3[]) {
  return basis(target).multiply(basis(source).invert())
}

export function complex(s:Slide,site:Pick<BindingSite,'atoms'|'count'|'bonds'|'trace'|'polar'|'metal'|'shell'>,carbon=0xf4af46,reference?:Vector3[]) {
  const shellGroup=new Group()
  s.scene.add(shellGroup)
  const opening=Math.max(6.45,...site.atoms.slice(0,site.count).map(([,x,y,z])=>Math.hypot(+x,+y,+z)+1.62))
  const eye=point(),expose={value:1}
  function walls(color:number,texture:number,alpha=1) {
    const m=s.membrane(color,texture,alpha,.47,{
      common:'uniform vec3 eye; uniform float expose; varying vec3 center;',
      vertex:`
        center=p.xyz;
        #ifdef USE_INSTANCING
          center=instanceMatrix[3].xyz;
        #endif
      `,
      fragment:`
        float front=dot(center,eye);
        float r=length(center-front*eye);
        float aperture=${opening.toFixed(3)}*(.44+.69*expose);
        float cut=.13+smoothstep(aperture*.57,aperture*1.62,r)*(.88+1.89*expose);
        if(front>cut&&r<aperture+front*.47)discard;
        ${reference?'if(front>4.7+(1.-expose)*18.)discard;':''}
      `,
      color:`
        float radial=smoothstep(4.,18.,length(center));
        color*=mix(vec3(.91,.94,.98),vec3(.57,.75,.84),radial);
        color*=.46+.54*light;
        color+=vec3(.051,.094,.118)*pow(1.-abs(n.z),2.)*(1.2-.67*radial);
      `,
    })
    m.uniforms.eye={value:eye}
    m.uniforms.expose=expose
    return m
  }
  const points=site.atoms.map(([,x,y,z])=>point(+x,+y,+z))
  const matrix=reference?align(points,reference):new Matrix4().makeRotationFromQuaternion(orient(points.slice(0,site.count)))
  const place=(p:Vector3)=>p.applyMatrix4(matrix)
  points.forEach(place)
  const shell=walls(0x326077,.43)
  if(!reference&&site.shell)for(const chain of site.trace){
    const coords=chain.map(p=>place(new Vector3(...p)))
    const {mesh}=s.line(coords,1.18,shell,coords.length*4,12)
    shellGroup.add(mesh)
  }
  const base=s.membrane(0xffffff,.025,1,.32,{
    color:`
      color*=.43+1.26*light*light;
      color+=.197*hue+(.48*gleam+.19*rim)*vec3(.98,.92,.8);
    `,
  })
  const protein=s.group(points.length-site.count,walls(0xffffff,.117),new SphereGeometry(1,12,8))
  const molecule=s.group(site.count,base,new SphereGeometry(1,28,18))
  const neighbors=new Set(site.polar.map(([,j])=>j))
  shellGroup.add(protein.mesh,molecule.mesh)
  const palette:number[]=[]
  for(const [i,p] of points.entries()){
    const code=String(site.atoms[i][0]).toUpperCase()
    const ligand=i<site.count,active=neighbors.has(i)
    const tint=ligand?elements[code]??carbon:active?(code==='O'?0xff6a6a:0x7da4ff)
      :code==='O'?0x985769:code==='N'?0x457694:code==='S'?0xb9a963:0x4f767b
    const core=.798+.585*Math.min(1,Math.max(0,(p.length()-5)*.169))
    const size=(ligand?.541:active?.597:core)*(code==='O'?.895:code==='FE'?1.84:code==='CL'?1.18:1)
    palette.push(tint)
    const group=ligand?molecule:protein
    group.add(p.x,p.y,p.z,size,size,size,0,0,0,tint)
  }
  const cylinder=new CylinderGeometry(1,1,1,10)
  const bars=[base,walls(0x7da0a5,.18)].map(m=>{
    const mesh=new InstancedMesh(cylinder,m,site.bonds.length*4)
    mesh.count=0
    mesh.frustumCulled=false
    shellGroup.add(mesh)
    return mesh
  })
  const node=new Object3D(),up=point(0,1,0),forward=point(0,0,1)
  const color=new Color()
  for(const [a,b,n] of site.bonds){
    const ligand=a<site.count
    const mesh=bars[Number(!ligand)]
    const start=points[a],end=points[b],width=ligand?n===2?.101:.173:.204
    const dir=end.clone().sub(start)
    node.scale.set(width,dir.length()/(ligand?2:1),width)
    dir.normalize()
    node.quaternion.setFromUnitVectors(up,dir)
    const delta=forward.clone().cross(dir)
    if(delta.lengthSq()<.01)delta.crossVectors(up,dir)
    delta.normalize()
    for(const side of ligand&&n===2?[-1,1]:[0])for(const t of ligand?[.25,.75]:[.5]){
      node.position.lerpVectors(start,end,t).addScaledVector(delta,side*.152)
      node.updateMatrix()
      if(ligand)mesh.setColorAt(mesh.count,color.set(palette[t<.5?a:b]).multiplyScalar(.82))
      mesh.setMatrixAt(mesh.count++,node.matrix)
    }
  }
  const metal=s.membrane(0xe56e3e,.08)
  for(const [a,b] of site.metal){
    const {mesh}=s.line([points[a],points[b]],.17,metal,3,10)
    shellGroup.add(mesh)
  }
  const bonds=s.group(site.polar.length*6,s.membrane(0xffe4b1,.02,1,.76,{
    color:'color+=vec3(.69,.54,.32);',
  }),new SphereGeometry(1,9,7))
  for(const [i,j] of site.polar)for(let k=0;k<5;k++){
    const p=point().lerpVectors(points[i],points[j],.26+.12*k)
    bonds.add(p.x,p.y,p.z,.069)
  }
  shellGroup.add(bonds.mesh)
  const span=Math.max(15.4,...points.slice(0,site.count).map(p=>p.length()*2.6))
  return {group:shellGroup,span,eye,walls,expose,points,dispose(){cylinder.dispose()}}
}

export function pocket(site:BindingSite) {
  const s=slide(0x06121b,true)
  const {eye,span,dispose}=complex(s,site)
  const center=point()
  function draw(renderer:WebGLRenderer,out:WebGLRenderTarget|null,frame:Frame,phase:number){
    const swing=phase-.5,yaw=swing*.83,pitch=.126*Math.sin(phase*6.28)
    eye.setFromSphericalCoords(1,Math.PI/2-pitch-frame.pose.pitch,yaw+frame.pose.yaw)
    s.render(renderer,out,frame,center,span*(1+2.95*swing*swing),yaw,pitch)
  }
  return {site,draw,scene:s.scene,camera:s.camera,dispose(){s.dispose();dispose()}}
}
