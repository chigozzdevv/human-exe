import { Color,DoubleSide,Mesh,MeshBasicMaterial,Scene,type OrthographicCamera,type WebGLRenderer,type WebGLRenderTarget } from 'three'
import type { Surface } from '../../simulation/surface.ts'
import { ease } from '../atlas/journey.ts'
import { slide,point } from '../micro/slide.ts'
import { microscope } from '../microscope.ts'
import { taper } from '../flow/taper.ts'
import { fraction,particles,seed } from '../flow/particles.ts'
import { windowSection } from './section.ts'
import { circulation } from './plexus.ts'
import { depot } from './depot.ts'
import { gland } from './gland.ts'
import { layers } from './layers.ts'
import { windowAtSkin,type Skin } from './fit.ts'

export function cutaneous(site:Skin){
  const macroscopic=new Scene(),lens=microscope()
  const supply=new Mesh(taper(site.inlet,t=>38e-6+.00064*(1-t)**1.54,128,13,2.6),
    new MeshBasicMaterial({color:0xc7443c,side:DoubleSide,transparent:true}))
  const drain=new Mesh(taper(site.outlet,t=>38e-6+.00069*t**1.54,128,13,-2.6),
    new MeshBasicMaterial({color:0x416797,side:DoubleSide,transparent:true}))
  const dots=particles(104,false,[[.94,.11,.09],[.24,.43,1]])
  const transfer=particles(64,false)
  macroscopic.add(transfer.points)
  const section=windowSection(site.frame,site.outline)
  macroscopic.add(section.tissue,supply,drain,dots.points)
  const s=slide(0x341b21)
  const wall=layers(s)
  const invert=site.frame.clone().invert()
  s.put(supply.geometry.clone().applyMatrix4(invert),s.membrane(0xdd4844,.09,.83,.048))
  s.put(drain.geometry.clone().applyMatrix4(invert),s.membrane(0x497ec2,.13,.78,.044))
  const plexus=circulation(s)
  const field=plexus.network
  const entry=depot(s,field)
  const connections=[new Mesh(taper(field.feed,t=>38-16*t).applyMatrix4(site.frame),supply.material),
    new Mesh(taper(field.drain,t=>25+13*t).applyMatrix4(site.frame),drain.material),
    ...field.branches.map((path,i)=>new Mesh(taper(path,()=>6.6).applyMatrix4(site.frame),i%2?supply.material:drain.material)),
    ...field.bed.map(({path},i)=>new Mesh(taper(path,()=>6.2).applyMatrix4(site.frame),i%2?supply.material:drain.material))]
  macroscopic.add(...connections)
  const coil=gland(s)
  const cold=new Color(0x80bfde),warm=new Color(0xf4bd91)
  const beads=particles(264,false,[[.2,.81,1],[.89,.96,1]])
  s.scene.add(beads.points)
  const p=point()
  const turns=(v:Surface,time:number)=>v.perfused==null?time:v.perfused/680
  function draw(renderer:WebGLRenderer,camera:OrthographicCamera,out:WebGLRenderTarget|null,v:Surface,clock:number) {
    const {weight}=windowAtSkin(v)
    if(weight<.0001)return
    const flow=turns(v,clock)
    const span=camera.top-camera.bottom
    const opacity=weight*(1-ease(span,.16,.31))
    section.material.uniforms.opacity.value=opacity*.78
    supply.material.opacity=drain.material.opacity=opacity*.74
    dots.begin(renderer.domElement.height,renderer.getPixelRatio(),2.1,8,opacity)
    for(let j=0;j<84;j++){
      const t=fraction(seed(j)+flow*.67)
      const path=j%2?site.outlet:site.inlet
      path.getPointAt(t,p)
      dots.add(p,.00021,.76,j%2)
    }
    dots.end()
    transfer.begin(renderer.domElement.height,renderer.getPixelRatio(),3,11,opacity)
    if(v.kind==='patch'||v.kind==='injection')for(let i=0;i<55;i++){
      const u=fraction(seed(i+5)+flow*.62)
      site.outlet.getPointAt(u,p)
      transfer.add(p,.000195,Math.sqrt(v.rate??v.concentration??0))
    }
    transfer.end()
    const saved=renderer.autoClear
    renderer.autoClear=false
    renderer.setRenderTarget(out)
    try{renderer.clearDepth();renderer.render(macroscopic,camera)}
    finally{renderer.autoClear=saved;renderer.setRenderTarget(null)}
  }
  function detail(renderer:WebGLRenderer,camera:OrthographicCamera,out:WebGLRenderTarget|null,v:Surface,clock:number) {
    const local=lens.mount(camera,site.frame,17000)
    wall.uniforms.tint.value.lerpColors(cold,warm,v.kind==='thermal'?ease(v.skin!,13,33):1)
    plexus.flow(turns(v,clock))
    coil.draw(v,renderer.domElement.height,renderer.getPixelRatio())
    entry.draw(v,clock,renderer.domElement.height,renderer.getPixelRatio())
    beads.begin(renderer.domElement.height,renderer.getPixelRatio(),1,12)
    if(v.contact)for(let i=0;i<256;i++) {
      const y=(fraction(seed(i)+clock*.036)-.5)*6000
      const x=67+1621*seed(i+3)+32*Math.sin(y*.0038+i)
      beads.add(p.set(x,y,580*Math.sin(i*2.38+clock*.41)),10+16*seed(7*i),.41,seed(i+4))
    }
    beads.end()
    s.mounted(renderer,out,local,8250,1300)
  }
  return {site,draw,detail,dispose(){
    for(const m of [supply,drain]){m.geometry.dispose();m.material.dispose()}
    for(const m of connections)m.geometry.dispose()
    beads.dispose()
    section.dispose()
    transfer.dispose()
    dots.dispose()
    coil.dispose()
    entry.dispose()
    s.dispose()
  }}
}
