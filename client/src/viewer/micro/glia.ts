import { SphereGeometry,Vector3 } from 'three'
import type { CorticalTarget } from '../../simulation/molecular/library.ts'
import { ease } from '../atlas/journey.ts'
import type { Anatomy } from '../atlas/assets.ts'
import { capillary as origin,cellSurface } from '../flow/cortex.ts'
import type { Sample } from '../flow/plexus.ts'
import type { Slide } from './slide.ts'
import type { conduit } from './barrier.ts'
import { liningMesh } from './lining.ts'

type Bed=ReturnType<typeof conduit>

function endfeet(s:Slide,bed:Bed) {
  const {section,length}=bed
  const cover=liningMesh(220,44,(u,v,p)=>{
    const a=v*Math.PI
    const w=Math.sin(24.6*u+v*3.4)*Math.sin(v*14.45-2.34*u)
    const t=u*10+.236*Math.sin(v*13.1+u*7.62)
    const seam=Math.exp(-((t-Math.round(t))**2)*540)
    p.copy(section(u*length,a,.662+.116*w-.148*seam))
  })
  const basal=s.membrane(0x609598,.48,1,8.1,{
    color:`
      float m=fleck(1.84*P);
      color*=.65+.21*b+.26*m;
      color+=vec3(.025,.073,.156)*pow(1.-abs(n.z),2.);
    `,
  })
  s.put(cover,basal)
  for(const a of [0,Math.PI]) {
    const edge=liningMesh(220,8,(u,v,p)=>{
      const j=Math.round(a/Math.PI)*44*221+Math.round(u*220)
      p.fromBufferAttribute(cover.attributes.position,j).lerp(section(u*length,a,.254),v)
    })
    s.put(edge,basal)
  }
}

const halo=`
  float core=abs(dot(n,normalize(vec3(.1,-.24,1.))));
  float vesicle=1.-smoothstep(.19,.33,fleck(4.65*p+.12*a));
  float pattern=fleck(p*.32+1.74*b);
  color*=.63+.47*pattern+.27*core+.185*vesicle;
  color+=hue*vec3(.245,.345,.28)*pow(1.-core,2.4)*(.22+.62*g);
`

export function surround(s:Slide,sample:Sample,a:Anatomy,bed:Bed) {
  endfeet(s,bed)
  const {cortex}=a
  if(!cortex)return ()=>{}
  const center={value:new Vector3()},radius={value:0},peel={value:0}
  const section='uniform vec3 center; uniform float radius,peel;'
  const crop=`
    if(radius>0.&&distance(P,center)<radius)discard;
  `
  function sculpt(m:ReturnType<Slide['membrane']>){
    Object.assign(m.uniforms,{center,radius,peel})
    return m
  }
  const main=s.membrane(0xda8c61,.26,1,1.06,{
    common:section,fragment:crop+`if(dot(P,P)<246.)discard;`,color:halo,
  })
  const detail=s.membrane(0xda8c61,.26,1,1.06,{
    common:section+'uniform vec3 site;',
    fragment:crop+`if(dot(P,P)>=247.)discard;`,
    color:halo+`
      float hot=1.-smoothstep(.25,2.15,length(P-site));
      float grain=fleck(P*34.14+2.4*b);
      color*=.72+.3*grain;
      color+=vec3(.048,.012,.008)*grain+.163*hot*vec3(1.,.29,.065);
    `,
  })
  detail.uniforms.site={value:cellSurface}
  const neuron=s.put(cortex.full,sculpt(main),true)
  const soma=s.put(cortex.fine,sculpt(detail),true)
  const capillary=s.membrane(0x9f4046,.33,1,1.42,{
    attributes:'attribute float bed;',
    common:'varying float activeBed; uniform vec3 axis,origin;',
    vertex:'activeBed=bed;',
    fragment:`
      if(activeBed>.5&&abs(dot(P-origin,axis))<19.99)discard;
      float depth=dz-near-.38*range;
      if(depth<-max(.35*range,5.))discard;
    `,
    opacity:'smoothstep(-max(.35*range,5.),-max(.16*range,2.8),depth)',
    color:`color*=.62+.32*b+.24*g;`,
  })
  capillary.transparent=true
  capillary.forceSinglePass=true
  capillary.uniforms.axis={value:sample.x.clone().cross(sample.y)}
  capillary.uniforms.origin={value:sample.site}
  const vessels=s.put(a.parts.get('capillaries')!.geometry,capillary,true)
  vessels.renderOrder=1
  const surroundings=[
    ['foot',0x588987,.79],['somata',0x735977,.48],['astrocytes',0x4c888a,.66],['dendrites',0x8c7d96,.42],
    ['axons',0x5c788a,.43],['myelin',0x79a6c5,.48],['afferent',0x8ca7a6,.69],['excitatoryAxon',0x80a6a5,.69],
  ] as const
  const context=surroundings.map(([name,tint,k])=>{
    const material=s.membrane(tint,.28,1,3.21,{
      common:section+'uniform vec3 origin;',
      fragment:crop+`
        float wall=distance(P,origin);
        ${name==='astrocytes'?'if(wall<4.6)discard;':''}
        float d=(dz-near)/range;
        float radius=length(P);
        if(d<.429||radius>30.)discard;
      `,
      color:halo+`
        float illumination=1.-smoothstep(.4,1.2,d);
        color=(color*vec3(.63,.845,.96)+vec3(.005,.024,.048))*(.34+.66*illumination)*${k};
        color*=.67+.21*g;
        color=mix(color,base,smoothstep(21.,30.,radius));
      `,
    })
    material.uniforms.origin={value:origin}
    return s.put(cortex.layers.get(name)!,sculpt(material),true)
  })
  const contacts=s.group(cortex.contacts.length,s.membrane(0xa38fca,.36,1,15.4),new SphereGeometry(1,10,7))
  for(const {post,kind} of cortex.contacts){
    const [x,y,z]=post
    contacts.add(x,y,z,.146,.128,.143,0,0,0,kind===1?0x96dfff:0xffedad)
  }
  const contactParts=['bouton','postsynaptic','excitatoryBouton','excitatoryTarget'].map((name,i)=>{
    const material=s.membrane(i%2?0xda8c61:0x55a5a5,.29,1,26,{
      common:section+'uniform vec3 site;',
      fragment:`
        if(peel>0.&&(dz-near)/range<.35*peel)discard;
        float span=length(P-site);
        if(span>radius+.13)discard;
      `,
      color:halo+`
        float junction=1.-smoothstep(.101,.317,span);
        float grain=fleck(1.37*p+.44*b);
        color+=vec3(.042,.028,.049)*grain+vec3(.266,.155,.057)*junction*(.41+.69*grain);
      `,
    })
    material.uniforms.site={value:i<2?cortex.contact:cortex.junctions.excitatory.contact}
    return s.put(cortex.layers.get(name)!,sculpt(material),true)
  })
  const corridor=s.scene.children.filter(o=>o!==neuron&&o!==soma&&o!==vessels&&!contactParts.some(p=>p===o))
  return (span:number,contact=false,target?:CorticalTarget,phase=0)=>{
    const excited=target==='excitatory'
    const synaptic=target&&target!=='neuron'
    center.value.copy(excited?cortex.junctions.excitatory.contact:cortex.contact)
    radius.value=contact?12:synaptic?1.47*ease(phase,.626,.881):0
    peel.value=contact?1:0
    for(const [i,part] of contactParts.entries())part.visible=radius.value>0&&(i>=2)===excited
    for(const part of corridor)part.visible=!contact
    neuron.visible=vessels.visible=soma.visible=!contact
    for(const part of context)part.visible=!contact&&span<148
    contacts.mesh.visible=!contact&&span<86&&phase<.49
  }
}
