import {BufferGeometry,Float32BufferAttribute,Quaternion,Vector3,type CatmullRomCurve3} from 'three'
import {ease} from '../atlas/journey.ts'
import type {Slide} from '../micro/slide.ts'
import type {Nephron} from './paths.ts'

export const lumen=3.55
export const basal=6.87
const inner=27.34
const outer=27.82
const pole=.433
const shoulder=Math.PI-.386
const divisions=80
const chamber=72
const neck=15
const length=165

function crossing(path:CatmullRomCurve3){
  let low=0,high=.5
  for(let i=0;i<26;i++){
    const t=(low+high)*.5
    if(path.getPointAt(t).length()<(inner+outer)*.5)low=t
    else high=t
  }
  return path.getPointAt(high)
}

export function urinaryWall({drain,eff,aff}:Pick<Nephron,'drain'|'eff'|'aff'>){
  const mouth=drain.getPointAt(0)
  const axis=crossing(eff).add(crossing(aff)).normalize()
  if(!Number.isFinite(axis.y)||axis.y<.82||mouth.y>=-outer)throw Error('Unregistered urinary pole')
  const north=new Vector3(0,1,0)
  const rotation=new Quaternion().setFromUnitVectors(north,axis)
  const swivel=new Quaternion()
  const centre=new Vector3(),across=new Vector3(),side=new Vector3(),point=new Vector3()
  const coords:number[]=[],layers:number[]=[],index:number[]=[]
  const join=chamber+neck
  const rings=join+length+1
  const stride=divisions*rings
  function connect(a:number,b:number,inward:boolean){
    for(let i=0;i<divisions;i++){
      const j=(i+1)%divisions
      if(inward)index.push(a+i,b+i,a+j,b+i,b+j,a+j)
      else index.push(a+i,a+j,b+i,b+i,a+j,b+j)
    }
  }
  for(const layer of [0,1]){
    const start=layer*stride
    const shell=layer?outer:inner
    const radius=layer?basal:lumen
    const x=shell*Math.sin(shoulder),y=shell*Math.cos(shoulder)
    const bend=y+(x-radius)*Math.tan(shoulder)
    for(let i=0;i<rings;i++){
      const u=Math.min(1,Math.max(0,(i-chamber)/neck))
      const t=Math.max(0,(i-join)/length)
      const theta=pole+(shoulder-pole)*Math.min(1,i/chamber)
      if(i<=chamber)swivel.identity().slerp(rotation,1-ease(theta,pole,1.86))
      else {
        drain.getPointAt(t,centre)
        const tangent=drain.getTangentAt(t)
        across.set(-tangent.y,tangent.x,0).normalize()
        side.crossVectors(tangent,across)
      }
      for(let j=0;j<divisions;j++){
        const a=2*Math.PI*j/divisions
        const c=Math.cos(a),s=Math.sin(a)
        if(i<=chamber){
          point.set(Math.sin(theta)*c,Math.cos(theta),Math.sin(theta)*s).applyQuaternion(swivel).multiplyScalar(shell)
        }else{
          point.copy(centre).addScaledVector(across,c*radius).addScaledVector(side,s*radius)
          if(i<join){
            // The collar follows the tangent of the capsule and ends on the first tubular ring.
            const v=1-u
            point.multiplyScalar(u*u)
            point.x+=c*v*(v*x+2*u*radius)
            point.z+=s*v*(v*x+2*u*radius)
            point.y+=v*(v*y+2*u*bend)
          }
        }
        coords.push(point.x,point.y,point.z)
        layers.push(layer,u,ease(t,0,.023))
      }
      const here=start+i*divisions
      if(i)connect(here-divisions,here,!layer)
    }
  }
  connect(0,stride,false)
  const geometry=new BufferGeometry()
  geometry.setAttribute('position',new Float32BufferAttribute(coords,3))
  geometry.setAttribute('region',new Float32BufferAttribute(layers,3))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return {geometry,axis,pole,inner,outer,divisions,join,rings,stride}
}

export function capsule(s:Slide,model:Nephron,contour:string){
  const fitted=urinaryWall(model)
  const surface=s.membrane(0xd99874,.069,.057,1.41,{
    attributes:'attribute vec3 region;',
    common:'varying vec3 lining;',
    vertex:contour+'lining=region;',
    color:`
      float neck=smoothstep(.0,.76,lining.y)*(1.-lining.z);
      float shell=1.-smoothstep(.0,.24,lining.y);
      float folds=atan(P.z,P.x)*10.+.33*sin(P.y*.91)+.14*b;
      float seam=pow(.5+.5*cos(folds),13.)*neck;
      float cell=.5+.5*cos(folds+3.14);
      float nucleus=smoothstep(.79,.99,cell)*(1.-smoothstep(.09,.31,abs(lining.y-.73)))*neck;
      color*=.78+.16*lining.x+.37*neck+.08*a;
      color=mix(color,vec3(.34,.062,.118),nucleus*.66+seam*.53);
      color+=vec3(.12,.054,.024)*(1.-lining.x)*rim;
      float thin=opacity+rim*.221+gleam*.156;
      float thick=(.069+rim*.245)*(.91+.19*lining.x);
      float alpha=mix(thick,thin,shell)+neck*(.298+.152*b)+.24*seam+.26*nucleus;
    `,opacity:'min(.94,alpha)',
  })
  const wall=s.put(fitted.geometry,surface)
  wall.renderOrder=5
  return {wall,fitted}
}
