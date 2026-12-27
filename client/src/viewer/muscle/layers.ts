import { BufferGeometry,Float32BufferAttribute,SphereGeometry,Vector3 } from 'three'
import { cuff,geometry,type Surface } from '../flow/collar.ts'
import { scatter,seed } from '../flow/particles.ts'
import type { Slide } from '../micro/slide.ts'
import { lobules } from '../texture.ts'
import { resistanceRadius as lumen,resistanceSpan as length } from './connection.ts'
import { mediaRadius } from './resistance.ts'

export function cylinder(radius:number,inside=false){
  const wall:Surface={points:[],index:[]}
  let prev:number[]=[]
  const steps=116
  for(let i=0;i<=steps;i++){
    const x=length*(i/steps-.5)
    const count=i===0||i===steps?12:96
    const ring=Array.from({length:count},(_,j)=>{
      const a=j*Math.PI*2/count
      return wall.points.push(new Vector3(x,radius*Math.cos(a),radius*Math.sin(a)))-1
    })
    if(i)cuff(wall,prev,ring)
    prev=ring
  }
  if(inside)wall.index.reverse()
  return wall
}

function margin(inner:number,outer:number){
  const points:number[]=[],cells:number[]=[]
  for(const side of [1,-1])for(let i=0;i<=256;i++){
    const base=points.length/3,x=length*(i/256-.5)
    points.push(x,side*inner,0,x,side*outer,0)
    if(i)cells.push(base-2,base,base+1,base-2,base+1,base-1)
  }
  const g=new BufferGeometry()
  g.setAttribute('position',new Float32BufferAttribute(points,3))
  g.setIndex(cells)
  g.computeVertexNormals()
  return g
}

export function layers(s:Slide) {
  const pulse={value:0},open={value:0},detail={value:0}
  const coats=[lumen,33.78,mediaRadius,41.4,46]
  const colors=[0xce756d,0xefac66,0xa64548,0x9e6966]
  const common=`uniform float areaChange,opening,detail; varying vec3 rest;`
  function layer(tint:number,roughness:number,cut=false,color=''){
    const mat=s.membrane(tint,roughness,1,.62,{
      common,library:lobules,
      vertex:`
        rest=p.xyz;
        float wave=areaChange*(1.-smoothstep(129.,321.,abs(p.x)));
        p.yz*=sqrt(1.+wave/dot(p.yz,p.yz));
        ${cut?`
          float a=1.57079633*(1.-opening);
          float side=sign(p.y);
          p.z=abs(p.y)*sin(a);
          p.y*=cos(a);
          n=vec3(0.,-side*sin(a),cos(a));
        `:''}
      `,
      fragment:cut?'if(opening<.00001)discard;':`
        if(rest.z>cos(1.57079633*opening)*length(rest.yz))discard;
      `,
      color:color+(cut?`
        if(detail>.0){
          vec3 q=vec3(rest.x,(34.8-abs(rest.y)),rest.z);
          float grain=fleck(q*57.+.29*g);
          float fine=fleck(q*231.+grain);
          float veil=fleck(q*12.1+grain*.53);
          float bubbles=1.-smoothstep(.035,.065,abs(.53-veil));
          float membrane=q.y+.0012*sin(42.*q.x)+.0012*(grain-.5);
          float intensity=1.-smoothstep(.002,.004+.44*fwidth(membrane),abs(membrane));
          float contact=1.-smoothstep(.0003,.0014+.45*fwidth(membrane),abs(abs(membrane)-.002));
          vec3 cytoplasm=vec3(.21,.049,.032)*(.39+.58*fine+.57*veil+.19*bubbles);
          vec3 outsideLayer=vec3(.047,.015,.026)*(.61+.46*fine+.53*grain+.33*bubbles);
          vec3 matrix=mix(cytoplasm,outsideLayer,smoothstep(-.003,.003,membrane));
          matrix=mix(matrix,vec3(.39,.117,.061)*(.78+.42*grain),intensity);
          matrix+=contact*vec3(.214,.109,.058);
          color=mix(color,matrix,detail*detail*(3.-2.*detail));
        }
      `:''),
    })
    mat.uniforms.areaChange=pulse
    mat.uniforms.opening=open
    mat.uniforms.detail=detail
    return mat
  }
  const inner=layer(0xc2766b,.37,false,`
    vec3 cell=septa(rest*vec3(.031,.107,.107)+.046*b);
    float line=1.-smoothstep(.005,.033,cell.x);
    float cortex=smoothstep(.05,.4,cell.y);
    color*=.79+.29*cortex+.15*cell.z-.3*line;
    color+=vec3(.11,.036,.018)*line*(.54+g);
  `)
  const outer=layer(0x905357,.63,false,`
    float fibre=fleck(vec3(rest.x*.19,rest.yz*.91)+b*.43);
    color*=.64+.61*fibre;
  `)
  s.put(geometry(cylinder(lumen,true)),inner)
  s.put(geometry(cylinder(46)),outer)
  const coating=layer(0x633148,.32)
  const nuclei=s.group(676,coating,new SphereGeometry(1,13,9))
  for(let k=0;k<24;k++)for(let i=0;i<28;i++){
    const j=k*28+i
    const x=(k-11.5)*27+6.9*Math.sin(i*4.3)+4.5*(scatter(j)-.5)
    const a=2*Math.PI*(i+.37*seed(j))/28
    const r=lumen-.18
    nuclei.add(x,r*Math.cos(a),r*Math.sin(a),4.2+scatter(j),.51,1.32,a,0,.03*Math.sin(i+k))
  }
  for(let i=0;i<4;i++){
    const cut=i===2?`
      float v=(abs(rest.y)-34.8)/6.6;
      float u=rest.x/5.76+.16*(b-.5)+.26*sin(rest.x*.117)+.42*(a-.5);
      vec2 xy=vec2(fract(u+.5)-.5,v-.5);
      float ring=length(xy*vec2(2.14,2.087));
      float mask=1.-smoothstep(.86,1.,ring);
      float variation=fleck(vec3(floor(u+.5),0.,0.));
      float nucleus=(1.-smoothstep(.19,.34,length((xy+.23*(variation-.5))*vec2(2.41,2.11))+.06*g))*smoothstep(.13,.53,variation);
      vec3 cytoplasm=color*(1.08+.23*b+.165*g);
      color=mix(color*.54+vec3(.11,.063,.018),cytoplasm,mask);
      color+=.058*pow(abs(sin(v*54.+6.*b+3.11*u+1.24*g)),8.)*mask;
      color*=.72+.22*variation+.21*g;
      color=mix(color,vec3(.118,.015,.042)*(.38+1.67*g),nucleus);
      float edge=1.-smoothstep(.027,.086,abs(1.-ring));
      color+=vec3(.168,.089,.053)*edge;
    `:`
      float layer=sin(rest.y*12.+.11*rest.x+1.73*a+b);
      color+=vec3(.13,.094,.041)*layer;
    `
    s.put(margin(coats[i],coats[i+1]),layer(colors[i],i===2?.28:.39,true,cut))
  }
  return (delta:number,amount:number,span:number)=>{
    detail.value=Math.max(0,Math.min(1,Math.log2(8/span)*.42))
    pulse.value=delta
    open.value=amount
  }
}
