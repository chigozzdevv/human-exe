import {Euler,FrontSide,Matrix4,SphereGeometry,type BufferGeometry} from 'three'
import type {Nephron} from './paths.ts'
import {type Slide,point} from '../micro/slide.ts'
import {scatter} from '../flow/particles.ts'
import {capillaryReturn} from './return.ts'
import {basal,capsule,lumen} from './capsule.ts'
import {cells,columns,cutaway,epithelium,exposure,polar,rows,section} from './epithelium.ts'

export function tubule(s:Slide,model:Nephron,efferent:BufferGeometry){
  const {drain}=model
  const relief=`
    float w=smoothstep(0.,8.,-32.-p.y)*(1.-smoothstep(49.,64.,p.x));
    p.xyz+=w*vec3(.21*cos(p.y*.91+p.x*.61)+.13*sin(p.z*1.1+p.x*.813),
      .18*sin(p.x*.47+p.z*.99)+.12*cos(p.y*.8+p.x*.48),
      .27*sin(p.x*.462+p.z*.36)+.18*cos(p.x*.89+p.y));
  `
  const contour={...cutaway,vertex:cutaway.vertex+relief}
  const {wall,fitted}=capsule(s,model,relief)
  const perivascular=s.membrane(0xbc4148,.29,.345,.99,{
    color:`
      float border=1.-smoothstep(.015,.105,abs(fleck(P*.42+a*.271)-.52));
      color*=.78+.31*light+.071*border;
      color+=vec3(.074,.009,.005)+gleam*.25;
    `,
    opacity:'opacity*(.57+1.17*rim+.26*border)',
  })
  perivascular.side=FrontSide
  const distal=capillaryReturn(model,efferent)
  const branches=s.put(distal.geometry,perivascular)
  branches.renderOrder=4
  const epithelial=s.put(epithelium(drain),s.membrane(0xd87451,.31,.748,2.84,{
    ...contour,opacity:'opacity*(.78+.195*rim+.14*g)*(1.-cut)',
    color:`
      color*=.64+.48*light;
      color*=.81+.32*fleck(P*6.29);
      color+=vec3(.122,.029,.013)*pow(1.-abs(n.z),1.5);
      color+=vec3(.032,.009,.008)*pow(g,2.);
    `,
  }))
  epithelial.material.side=FrontSide
  const granules=17,hairs=88
  const nuclei=s.group(cells,s.membrane(0x702942,.23,.922,3.84,{
    ...contour,opacity:'opacity*(1.-cut)',color:'color*=.84+.25*fleck(P*8.64);',
  }),new SphereGeometry(1,17,12))
  nuclei.mesh.renderOrder=2
  const organelles=s.group(cells*granules,s.membrane(0xe09c5b,.17,1,5.4,contour),new SphereGeometry(1,7,5))
  const brush=s.group(cells*hairs,s.membrane(0xd98d5a,.12,1,5,contour),new SphereGeometry(1,5,4))
  const basalCut=section(cells),granuleCut=section(cells*granules),tipCut=section(cells*hairs)
  basalCut.bind(nuclei.mesh.geometry)
  granuleCut.bind(organelles.mesh.geometry)
  tipCut.bind(brush.mesh.geometry)
  const tilt=new Matrix4()
  const angles=new Euler(0,0,0,'ZXY')
  const z=point(),p=point(),r=point()
  const {direction,radial,place}=polar(drain)
  const middle=.5*(lumen+basal)
  for(let i=0;i<rows;i++)for(let j=0;j<columns;j++){
    const k=columns*i+j
    const sector=j+.5
    const weight=exposure(i)
    place(i+.5,sector,middle,p)
    r.copy(radial)
    z.crossVectors(direction,r)
    angles.setFromRotationMatrix(tilt.makeBasis(direction,r,z),'ZXY')
    place(i+.39+.21*scatter(k+49),sector+.14*(scatter(k+17)-.5),middle+.16+.55*scatter(k+1),p)
    basalCut.add(k,r,weight)
    nuclei.add(p.x,p.y,p.z,.69+.22*scatter(k),.58+.17*scatter(18+k),.69+.1*scatter(k+43),
      angles.x,angles.y,angles.z+.57*scatter(k))
    for(let m=0;m<granules;m++){
      const id=k*granules+m
      const q=sector+(m%2?1:-1)*(.27+.139*scatter(id+7))
      place(i+.13+.74*scatter(id+11),q,lumen+.48+2.31*scatter(id),p)
      granuleCut.add(id,r,weight)
      organelles.add(p.x,p.y,p.z,.095,.208+.081*scatter(id+30),.115,angles.x,angles.y,angles.z+1.34*scatter(id+29))
    }
    for(let h=0;h<11;h++)for(let m=0;m<8;m++){
      const id=k*hairs+h*8+m
      const t=i+(h+.14+.72*scatter(id+17))/11
      const q=j+(m+.17+.63*scatter(id+3))/8
      const height=.21+.151*scatter(id+23)
      place(t,q,lumen+.064-height,p)
      z.crossVectors(direction,radial)
      angles.setFromRotationMatrix(tilt.makeBasis(direction,radial,z),'ZXY')
      tipCut.add(id,r,weight)
      brush.add(p.x,p.y,p.z,.051,height,.047,angles.x+.15*(scatter(id+3)-.5),angles.y,angles.z+.25*(scatter(id)-.5))
    }
  }
  function detail(near:number){
    brush.mesh.visible=near>.25
    nuclei.mesh.visible=near>.015
    organelles.mesh.visible=near>.1
  }
  return {detail,wall,fitted,branches,termini:distal.termini,epithelial,nuclei,organelles,brush}
}
