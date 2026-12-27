import {SphereGeometry} from 'three'
import {scatter,seed} from '../flow/particles.ts'
import {cellular} from '../micro/tissue.ts'
import {point,type Slide} from '../micro/slide.ts'
import type {Lobule} from './lobule.ts'

export function plates(s:Slide,unit:Lobule){
  const walls=s.group(216,s.membrane(0xa85c67,.53,.73))
  const lining=s.group(152,s.membrane(0x57365b,.12))
  const focus=point(),opening={value:0}
  const cells=cellular(s,64,0xbe7155,.435,7,{origin:focus,amount:opening})
  const interior=s.group(64,s.membrane(0x833530,.48,1,1.18))
  const nuclei=s.group(82,s.membrane(0x603553,.5))
  const nucleoli=s.group(160,s.membrane(0x451f38,.18))
  const texture=s.group(2420,s.membrane(0xffffff,.43),new SphereGeometry(1,8,6))
  const bed=cellular(s,1156,0x913933,1,2)
  const deep=s.group(1156,s.membrane(0x6d3244,.28),new SphereGeometry(1,8,6))
  const mitochondria=[0xcc7242,0xae5340,0xc85130,0xe0a267]
  const p=point(),q=point()
  for(let i=0;i<1156;i++){
    const a=i%34-16.5,b=Math.floor(i/34)-16.5
    const x=19.2*a+8*Math.sin(.77*b)+7.2*scatter(i*12)
    const y=18.3*b+6.1*Math.sin(x*.06)+9.3*scatter(i+89)
    const h=Math.min(1,Math.max(Math.abs(x)/99,Math.abs(y)/71))
    const r=Math.hypot(x,y)
    const z=-35+13*scatter(i+43)+h**5*(6+8*Math.sin(i))-.66*Math.max(0,r-115)**1.16
    const height=9+3.21*scatter(i+24)
    bed.add(x,y,z,11.21,11.01,height,.27*Math.sin(i),.39*Math.cos(i),.56*Math.sin(y/68+i*.49))
    deep.add(x+4.8*scatter(i+33)-2,y+1.97*Math.cos(i),z+height-1.37,3.87,3.42,2.44,.24,0,.3*i)
  }
  for(const [i,line] of unit.rows.entries()){
    for(let j=0;j<21;j++){
      const k=i*21+j
      const t=(j+.29)/21
      const r=line.sample(t,p)
      const side=j%2?1:-1,hue=0x875065
      q.copy(p).add(point(0,side*(r-.24),.22*seed(k)))
      walls.add(q.x,q.y,q.z,7.1,.81,2.25,0,.13,.18*Math.sin(k))
      lining.add(q.x,q.y,q.z+1.4,3.1,.79,1.37,0,.13,.18*Math.sin(k),hue)
    }
    if(!i)continue
    for(let j=0;j<9;j++){
      const k=i*9+j
      const x=(j-4)*20.1+4.17*Math.sin(i*2.7)+1.92*Math.cos(1.93*k)
      function surfaceAt(line:typeof unit.rows[number]) {
        const a=line.stations.findIndex(a=>a.p.x>x)
        const {p:u}=line.stations[a-1],{p:v}=line.stations[a]
        return u.clone().lerp(v,(x-u.x)/(v.x-u.x))
      }
      const upper=surfaceAt(line),lower=surfaceAt(unit.rows[i-1])
      const y=(upper.y+lower.y)*.5
      const half=Math.max(4.6,(upper.y-lower.y-10.3)*.5)
      const z=(upper.z+lower.z)*.5
      const slope=line.stations.findIndex(a=>a.p.x>x)
      const tangent=point().subVectors(line.stations[slope].p,line.stations[slope-1].p)
      const lean=.48*Math.atan2(tangent.y,tangent.x)+.13*Math.sin(j*2+i)
      if(i===3&&j===4)focus.set(x+4.45,y-.93,z+7.98)
      cells.add(x,y,z,11.7,half+1.13,9.86,.06*Math.sin(i),.07*Math.cos(k),lean)
      interior.add(x,y,z-2.6,11.47,half+.41,9.04,0,0,lean)
      const twins=scatter(k+39)<.19
      const n=twins?2:1
      for(let h=0;h<n;h++){
        const u=x+(i===3&&j===4?-3:twins?(h?3.55:-3.55):2.3*Math.cos(i*j))
        const v=y+.96*Math.sin(k*1.73)
        const r=twins?3.05:3.66+.42*scatter(k)
        nuclei.add(u,v,z+5.38,r,r*1.07,2.86,.11,0,lean)
        for(let h=0;h<2;h++)nucleoli.add(u+(h?.51:-1.4),v+h*1.36,z+8.08,.49+.35*scatter(k+h),.64,.38)
      }
      for(let l=0;l<54;l++){
        const h=k*57+l,d=seed(h)*2*Math.PI,r=.35+.64*scatter(h+90)
        const tx=x+8.33*r*Math.sin(d),ty=y+half*r*Math.cos(d)
        if(i===3&&j===4&&Math.hypot(tx-focus.x,ty-focus.y)<4.08)continue
        const tint=mitochondria[Math.floor(scatter(h+9)*4)]
        texture.add(tx,ty,z+7.09-.63*r,.29+.18*scatter(h),.4+scatter(h+41),.48,.12,.17,d+2.16*Math.sin(l),tint)
      }
    }
  }
  return {focus,opening}
}
