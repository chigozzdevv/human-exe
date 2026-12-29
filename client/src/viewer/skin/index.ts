import { Color,Mesh,ShaderMaterial,Scene,type OrthographicCamera,type WebGLRenderer,type WebGLRenderTarget } from 'three'
import type { Surface } from '../../simulation/surface.ts'
import { ease } from '../atlas/journey.ts'
import { slide,point } from '../micro/slide.ts'
import { microscope } from '../microscope.ts'
import { attenuation,density,fraction,particles,seed } from '../flow/particles.ts'
import { parcelField,sampleLumen } from '../flow/volume.ts'
import { local,type Concentrations } from '../../simulation/regional.ts'
import { windowSection } from './section.ts'
import { circulation } from './plexus.ts'
import { depot,depotCenter } from './depot.ts'
import { gland } from './gland.ts'
import { adiposeLayer,adiposeSite } from './adipose.ts'
import { layers } from './layers.ts'
import { matchRim,windowAtSkin,type Skin } from './fit.ts'

export function cutaneous(site:Skin){
  const macroscopic=new Scene(),lens=microscope()
  const volume=parcelField(2800,.001),light=parcelField(720,1000)
  const range={value:1},strength={value:1}
  const inlet=site.inlet.width,outlet=site.outlet.width
  function channel(index:number,tint:number,attached=false){
    return new ShaderMaterial({
      transparent:true,
      uniforms:{...volume.uniforms,range,strength,tint:{value:new Color(tint)},channel:{value:index}},
      vertexShader:`
        ${attached?'attribute float junction;':''}
        varying float weight;
        varying vec3 N;
        void main(){
          weight=${attached?'junction':'1.'};
          N=normalMatrix*normal;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader:sampleLumen+`
        varying float weight;
        varying vec3 N;
        uniform vec3 tint;
        uniform float strength,range,channel;
        void main(){
          vec3 n=normalize(N);
          float edge=pow(1.-abs(n.z),2.);
          vec2 sampleAt=suspended(range,channel);
          float dye=sampleAt.x*(1.-edge);
          vec3 light=normalize(vec3(-.42,.59,.79));
          float specular=pow(max(dot(n,normalize(light+vec3(0.,0.,1.))),0.),27.);
          vec3 color=tint*(.51+.49*dot(n,light));
          color=mix(color,mix(vec3(.41,.026,.037),vec3(.97,.58,.19),sampleAt.y),dye);
          color+=edge*vec3(.17,.093,.077)+.21*specular;
          gl_FragColor=vec4(color,strength*weight*(.79+.17*edge+.19*dye));
          #include <colorspace_fragment>
        }`,
    })
  }
  const s=slide(0x341b21,true,.71)
  const wall=layers(s)
  const invert=site.frame.clone().invert()
  const plexus=circulation(s,light)
  function join(enter:boolean){
    const route=enter?plexus.network.feed:plexus.network.drain
    const index=plexus.transport.paths.findIndex(section=>section.path===route)
    const {sides,tint,alpha}=plexus.transport.paths[index]
    const branch=enter?site.inlet:site.outlet
    const link=branch.tube(sides).applyMatrix4(invert)
    const end=plexus.sections[index].geometry
    matchRim(link,end,enter,sides)
    s.put(link,plexus.lining(enter?0:1,tint,alpha))
    const mounted=link.clone().applyMatrix4(site.frame)
    const wall=(enter?site.arterial:site.venous).fit(mounted,enter,sides)
    mounted.dispose()
    const mesh=new Mesh(wall,channel(enter?0:1,tint,true))
    return {mesh,link,end,enter,sides}
  }
  const seams=[join(true),join(false)]
  const fat=adiposeSite(plexus,seams)
  const tissue=adiposeLayer(s,fat)
  const [supply,drain]=seams.map(s=>s.mesh)
  const section=windowSection(site.frame,site.outline)
  macroscopic.add(section.tissue,supply,drain)
  const entry=depot(s,plexus)
  const connections=plexus.sections.map(({geometry},i)=>
    new Mesh(geometry.clone().applyMatrix4(site.frame),channel(i+2,plexus.transport.paths[i].tint)))
  macroscopic.add(...connections)
  const coil=gland(s)
  const cold=new Color(0x80bfde),warm=new Color(0xf4bd91)
  const beads=particles(264,true,[[.2,.81,1],[.89,.96,1]],undefined,true)
  s.scene.add(beads.points)
  const p=point()
  const turns=(v:Surface,time:number)=>v.perfused==null?time:v.perfused/680
  const q=point()
  function shared(v:Surface,flow:number,blood:Concentrations|undefined,detail:boolean){
    const field=detail?light:volume
    function add(d:number,r:number,alpha:number,dye:number,channel:number){
      if(detail)field.add(q.copy(p).applyMatrix4(invert),d*1e6,r*1e6,alpha,dye,channel)
      else field.add(p,d,r,alpha,dye,channel)
    }
    field.begin()
    for(let j=0;j<84;j++){
      const t=fraction(seed(j)+flow*.67)
      const path=j%2?site.outlet:site.inlet
      path.getPointAt(t,p)
      const r=(j%2?outlet:inlet)(t)
      add(.86*r,r,.68,0,j%2)
    }
    if(v.kind==='adipose'&&v.concentration){
      const strength=attenuation(v.concentration)
      plexus.transport.perfuse(flow+.017,p,(p,r,id,i)=>{
        if(i%4||!fat.channels.has(id))return
        const weight=density(strength,i)
        if(detail)field.add(p,4.6,r,weight,1,id)
        else field.add(q.copy(p).applyMatrix4(site.frame),4.6e-6,r*1e-6,weight,1,id)
      })
    }
    if(blood&&(v.kind==='patch'||v.kind==='injection')){
      const sample=local(blood,site.venous.branch.index,site.venous.t)
      const end=attenuation(sample.parent)
      const start=attenuation(v.rate??v.concentration??sample.parent)
      for(let i=0;i<55;i++){
        const u=fraction(seed(i+5)+flow*.67)
        site.outlet.getPointAt(u,p)
        const r=outlet(u)
        add(1.1*r,r,start+(end-start)*u,1,1)
      }
    }
  }
  function draw(renderer:WebGLRenderer,camera:OrthographicCamera,out:WebGLRenderTarget|null,v:Surface,clock:number,blood?:Concentrations) {
    const {weight}=windowAtSkin(v)
    if(weight<.0001)return
    const flow=turns(v,clock)
    const span=camera.top-camera.bottom
    const opacity=weight*(1-ease(span,.16,.31))
    section.material.uniforms.opacity.value=opacity*.78
    strength.value=opacity
    range.value=camera.far-camera.near
    shared(v,flow,blood,false)
    plexus.transport.perfuse(flow,p,(p,r,id)=>{
      volume.add(q.copy(p).applyMatrix4(site.frame),7.6e-6,r*1e-6,.67,0,id)
    })
    entry.draw(v,clock,(p,d,r,w,id)=>volume.add(q.copy(p).applyMatrix4(site.frame),d*1e-6,r*1e-6,w,1,id))
    volume.resolve(renderer,camera,out)
    const saved=renderer.autoClear
    renderer.autoClear=false
    renderer.setRenderTarget(out)
    try{renderer.clearDepth();renderer.render(macroscopic,camera)}
    finally{renderer.autoClear=saved;renderer.setRenderTarget(null)}
  }
  function detail(renderer:WebGLRenderer,camera:OrthographicCamera,out:WebGLRenderTarget|null,v:Surface,clock:number,blood?:Concentrations) {
    const local=lens.mount(camera,site.frame,17000)
    wall.uniforms.tint.value.lerpColors(cold,warm,v.kind==='thermal'?ease(v.skin!,13,33):1)
    const flow=turns(v,clock)
    const span=local.top-local.bottom
    plexus.flow(flow,local.far-local.near,v.kind==='adipose'&&span<640?fat.center:undefined)
    shared(v,flow,blood,true)
    coil.draw(v,renderer,local,out)
    entry.draw(v,clock,(p,d,r,w,id)=>light.add(p,d,r,w,1,id),renderer.domElement.height,renderer.getPixelRatio())
    light.resolve(renderer,local,out)
    beads.begin(renderer.domElement.height,renderer.getPixelRatio(),1,12)
    if(v.contact)for(let i=0;i<256;i++) {
      const y=(fraction(seed(i)+clock*.036)-.5)*6000
      const x=67+1621*seed(i+3)+32*Math.sin(y*.0038+i)
      beads.add(p.set(x,y,580*Math.sin(i*2.38+clock*.41)),10+16*seed(7*i),.41,seed(i+4))
    }
    beads.end()
    tissue.draw(v,clock,renderer.domElement.height,renderer.getPixelRatio())
    const target=v.kind==='adipose'?fat.center:v.kind==='injection'?depotCenter:undefined
    const depth=target?Math.max(48,Math.min(span,1800)):1300
    const focal=target?-p.copy(target).applyMatrix4(local.matrixWorldInverse).z:8744
    s.mounted(renderer,out,local,focal-.38*depth,depth)
  }
  return {site,seams,field:fat,cells:tissue.sites,scene:s.scene,camera:s.camera,draw,detail,dispose(){
    for(const m of [supply,drain,...connections]){m.geometry.dispose();m.material.dispose()}
    light.dispose()
    beads.dispose()
    section.dispose()
    volume.dispose()
    coil.dispose()
    entry.dispose()
    tissue.dispose()
    s.dispose()
  }}
}
