import { Matrix4,Vector3,type WebGLRenderer,type WebGLRenderTarget } from 'three'
import type { BindingSite } from '../../simulation/sites.ts'
import { particles } from '../flow/particles.ts'
import { ease } from '../atlas/journey.ts'
import { localCamera,type Mount } from './registration.ts'
import { complex } from './site.ts'
import { bilayer } from './bilayer.ts'
import { slide } from './slide.ts'
import { angstrom } from './apical.ts'

const cache=new WeakMap<BindingSite,ReturnType<typeof fit>>()
export function membraneFrame(site:BindingSite){
  let frame=cache.get(site)
  if(!frame){
    frame=fit(site)
    cache.set(site,frame)
  }
  return frame
}

function fit(site:BindingSite){
  const map=site.membrane
  if(!map)throw Error('Missing receptor membrane topology')
  const raw=site.atoms.map(([,x,y,z])=>new Vector3(+x,+y,+z))
  const outside=new Vector3(),inside=new Vector3()
  for(const [i,helix]of map.helices.entries()){
    for(let k=0;k<4;k++){
      const first=raw[helix[k]],last=raw[helix.at(-1-k)!]
      outside.add(i%2?last:first)
      inside.add(i%2?first:last)
    }
  }
  const scale=1/(4*map.helices.length)
  outside.multiplyScalar(scale)
  inside.multiplyScalar(scale)
  const center=outside.clone().lerp(inside,.5)
  const y=outside.clone().sub(inside).normalize()
  const lateral=new Vector3().crossVectors(y,raw[0]).normalize()
  const x=new Vector3(),z=new Vector3(),d=new Vector3()
  let best=Infinity
  for(let i=0;i<128;i++){
    const dir=lateral.clone().applyAxisAngle(y,2*Math.PI*i/128)
    let score=0
    for(let j=0;j<site.count;j++)for(let k=0;k<j;k++){
      d.subVectors(raw[j],raw[k])
      const distance=d.lengthSq()-d.dot(dir)**2
      score+=Math.exp(-distance/1.17)
    }
    score+=.048*dir.dot(center)
    if(score<best){best=score;z.copy(dir)}
  }
  x.crossVectors(y,z).normalize()
  const rotation=new Matrix4().makeBasis(x,y,z).transpose()
  const ligand=center.clone().negate().applyMatrix4(rotation)
  const reference=raw.slice(0,site.count).map(p=>p.applyMatrix4(rotation))
  const points=site.atoms.map(([,x,y,z])=>({p:new Vector3(+x,+y,+z).sub(center).applyMatrix4(rotation)}))
  const ids=site.names.flatMap((name,i)=>name.endsWith('.CA')?[i]:[])
  const shell=points.filter(({p})=>Math.abs(p.y)<25)
  function occupied(x:number,z:number){
    return shell.some(({p})=>(x-p.x)**2+(z-p.z)**2<5.53**2)
  }
  return {reference,rotation,ligand,points,ids,occupied}
}

export function transmembrane(site:BindingSite) {
  const s=slide(0x100f1d,true,.6)
  const lens=localCamera(angstrom,true)
  const target=membraneFrame(site)
  const drug=complex(s,site,0xffb030,target.reference)
  const update=bilayer(s,target)
  const marker=particles(1,false)
  s.scene.add(marker.points)
  drug.group.position.copy(target.ligand)
  function draw(renderer:WebGLRenderer,out:WebGLRenderTarget|null,mount:Mount,
    region:{world:Matrix4,local:Matrix4,focus:number,marker:Vector3,strength:number}){
    const {camera,distance,span}=lens.align(mount.camera,region,mount.motion)
    drug.eye.setFromMatrixColumn(camera.matrixWorld,2).normalize()
    drug.expose.value=ease(region.focus,.076,.878)
    update(span)
    marker.begin(renderer.domElement.height,renderer.getPixelRatio(),7.5,38)
    marker.add(region.marker,.048*span,region.strength)
    marker.end()
    s.mounted(renderer,out,camera,distance-.38*span,span)
  }
  return {scene:s.scene,camera:s.camera,site,draw,dispose(){marker.dispose();drug.dispose();s.dispose()}}
}
