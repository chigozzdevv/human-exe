import { Float32BufferAttribute, Vector3, BufferGeometry, Mesh, type Matrix4, type Object3D } from 'three'
import fits from '../../../../data/parameters/tract.json' with {type:'json'}
import type { Body } from '#player'
import { meshData,trim } from '../flow/collar.ts'
import { ease } from './journey.ts'
import { fitClavicle } from './clavicle.ts'

const vertebrae=new Set(['spine_cervical','spine_thoracic','spine_lumbar','spinal_cord'])
const thorax=new Set(['ribs_l','ribs_r','intercostals_l','intercostals_r'])

export function posterior(y:number,curve:number[][]) {
  const j=curve.findIndex(row=>row[0]>y)
  if(j<1)return 0
  const [a,u]=curve[j-1],[b,v]=curve[j]
  return u+(v-u)*(y-a)/(b-a)
}

function oralFloor(p:Vector3,body:Body){
  const [x,y]=fits[body].mouth
  const weight=(1-ease(Math.abs(p.x-x*.001),.0098,.018))*(1-ease(p.z,.047,.0574))
  const base=y*.001-.031-.34*Math.max(0,.020-p.z)
  p.y-=weight*.81*Math.max(p.y-base,0)
}

// The female atlas closes the back of the oral cavity across the shared pharyngeal passage.
function openPharynx(g:BufferGeometry,matrix:Matrix4){
  const q=new Vector3()
  const {points,index}=trim(meshData(g),p=>{
    q.copy(p).applyMatrix4(matrix)
    if(Math.abs(q.y-1.429)>.042)return 2
    return Math.hypot((q.x+.0015)/.014,(q.y-1.429)/.019,(q.z+.007)/.014)-1
  })
  const pos=new Float32Array(points.length*3)
  for(const [i,p]of points.entries())p.toArray(pos,3*i)
  g.deleteAttribute('normal')
  g.setAttribute('position',new Float32BufferAttribute(pos,3))
  g.setIndex(index)
}

// Both source meshes sit on the right of the midline and have different lateral spans.
function breast(p:Vector3,side:number){
  const x=side>0?(p.x+.038)*.71:(p.x+.059)*1.04
  const y=(p.y-1.198)*.70
  const depth=side>0?.076+.04*x+.005*ease(y,.007,.025):.077-.22*x
  p.set(side*(.069+x),1.193+y,depth-.32*y-4*y*y+(p.z-.077)*.47)
}

// Ease the left anterior intercostal sheet around the upper bronchial branches.
function intercostal(p:Vector3){
  const distance=Math.hypot((p.x-.09)/.026,(p.y-1.228)/.035,(p.z-.003)/.029)
  const weight=Math.exp(-distance*distance)
  p.z+=.009*weight
  p.y+=.005*weight
}

export function registerFrame(body:Body,key:string,geometry:BufferGeometry,matrix:Matrix4) {
  const collar=key==='clavicle_l'||key==='clavicle_r'
  if(body==='female'&&collar)return fitClavicle(body,key,geometry,matrix)
  if(key==='skin'&&body==='female')return openPharynx(geometry,matrix)
  const shin=key.startsWith('lower_leg_'),knee=key.startsWith('patella_')
  const upper=key.startsWith('femur_'),foot=/^foot_[lr]$/.test(key)
  const female=body==='female',side=key.endsWith('_l')?1:-1
  const gland=female&&key.startsWith('breast_'),heart=female&&key==='heart'
  const elbow=!female&&key==='forearm_l'
  if(!vertebrae.has(key)&&!thorax.has(key)&&!shin&&!knee&&!upper&&!foot&&!gland&&!heart&&!collar&&!elbow&&key!=='tongue')return
  const hip=new Vector3(side*(female?.082:.087),female?.848:.892,female?-.036:-.022)
  const dome=new Vector3(side*(female?.132:.075),female?.064:.061,female?-.016:-.029)
  const source=geometry.getAttribute('position')
  const target=new Float32BufferAttribute(new Float32Array(source.count*3),3)
  const p=new Vector3()
  for(let i=0;i<source.count;i++){
    p.fromBufferAttribute(source,i).applyMatrix4(matrix)
    const taper=thorax.has(key)?(1-ease(Math.abs(p.x),.039,.104))*(1-ease(p.z,-.024,.014)):1
    if(key==='tongue')oralFloor(p,body)
    else if(collar){
      const w=1-ease(Math.abs(p.x),.016,.041)
      p.x+=side*.002*w
      p.y+=.0045*w
    }
    else if(elbow)p.z-=.00125*(1-ease(Math.hypot(p.x-.212,p.y-1.125,p.z+.039),.006,.020))
    else if(gland)breast(p,side)
    else if(heart)p.y+=.00125*(1-ease(Math.hypot(p.x+.021,p.y-1.180,p.z-.022),.005,.018))
    else if(upper)p.lerp(hip,.14*(1-ease(p.distanceTo(hip),.027,.052)))
    else if(foot){
      const w=ease(p.y,dome.y-.026,dome.y-.001)*(1-ease(p.distanceTo(dome),.024,.051))
      p.lerp(dome,w*.12)
      p.y-=.0022*w
      if(female)p.z+=.002*w
      if(female&&side<0){
        p.y-=.0018*w
        p.x+=.002*w
      }
    }
    else if(knee)p.z+=.002
    else if(shin)p.y-=.00125*ease(p.y,.1,.425)
    else {
      p.z-=taper*posterior(p.y*1000,fits[body].back)*.001
      if(female&&key==='intercostals_l')intercostal(p)
    }
    target.setXYZ(i,p.x,p.y,p.z)
  }
  matrix.identity()
  geometry.setAttribute('position',target)
  geometry.deleteAttribute('normal')
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
}

// The source groups several frontobasal arteries with similarly named pulmonary branches.
export function separateCranial(scene:Object3D){
  const chest=scene.getObjectByName('pulmonary_vessels') as Mesh
  const head=scene.getObjectByName('arteries_head') as Mesh
  if(!chest||!head)throw Error('Missing arterial surface')
  if(chest.userData.regions&&head.userData.regions)return
  const landmark=head.geometry
  if(!landmark.boundingBox)landmark.computeBoundingBox()
  const start=landmark.boundingBox!.clone().applyMatrix4(head.matrixWorld).min.y
  partition([head,chest],[chest,head],(mesh,point)=>mesh===head||point.y>=start?1:0)
}

export function separateCartilage(scene:Object3D){
  const throat=scene.getObjectByName('larynx') as Mesh
  const trachea=scene.getObjectByName('trachea') as Mesh
  if(!throat||!trachea)throw Error('Missing airway reference')
  if(scene.getObjectByName('costal_cartilage'))return
  const airway=trachea.geometry
  if(!airway.boundingBox)airway.computeBoundingBox()
  const mid=airway.boundingBox!.clone().applyMatrix4(trachea.matrixWorld).getCenter(new Vector3())
  // The atlas stores detached costal and laryngeal cartilages together, on opposite sides of the tracheal midpoint.
  const ribs=new Mesh(new BufferGeometry(),throat.material)
  ribs.name='costal_cartilage'
  partition([throat],[throat,ribs],(_,point)=>point.y<mid.y?1:0)
  scene.add(ribs)
}

function partition(sources:Mesh[],targets:Mesh[],classify:(mesh:Mesh,point:Vector3)=>number){
  const target=targets.map(mesh=>({mesh,position:[] as number[],index:[] as number[]}))
  const q=new Vector3()
  for(const mesh of sources){
    const points=mesh.geometry.attributes.position,faces=mesh.geometry.index!.array
    const offset=new Uint32Array(points.count),groups=new Uint8Array(points.count)
    for(let i=0;i<points.count;i++){
      q.fromBufferAttribute(points,i).applyMatrix4(mesh.matrixWorld)
      const group=classify(mesh,q)
      const bucket=target[group]
      groups[i]=group
      offset[i]=bucket.position.length/3
      bucket.position.push(q.x,q.y,q.z)
    }
    for(let i=0;i<faces.length;i+=3){
      const a=faces[i],b=faces[i+1],c=faces[i+2]
      if(groups[a]!==groups[b]||groups[b]!==groups[c])throw Error('Cannot split a joined surface in '+mesh.name)
      target[groups[a]].index.push(offset[a],offset[b],offset[c])
    }
  }
  for(const {mesh,position,index}of target){
    if(!index.length)throw Error('Empty surface in '+mesh.name)
    mesh.geometry.dispose()
    mesh.geometry=new BufferGeometry().setIndex(index)
    mesh.geometry.setAttribute('position',new Float32BufferAttribute(position,3))
    mesh.matrixWorld.identity()
  }
}
