import { span, cellCenter, count, lanes, bend, lumenCamera } from './lumen.ts'
import { erythrocyte } from './erythrocyte.ts'
import {
  Color, Vector2, Vector3, PerspectiveCamera, Scene, Group, Mesh,
  InstancedMesh, Object3D, ShaderMaterial, DoubleSide,
  Raycaster, MathUtils, type WebGLRenderer, type Material, type BufferGeometry,
} from 'three'
import { ParametricGeometry } from 'three/examples/jsm/geometries/ParametricGeometry.js'
import type { Frame } from '#player'
import type { cerebral } from './cerebral.ts'
import { bed as corticalBed } from './bed.ts'
import { descent } from './descent.ts'
import { gestures, type Point } from '../gestures.ts'
import { retreat, setView, view } from '../atlas/state.ts'
import { ease } from '../atlas/journey.ts'
import type { Navigation } from '../atlas/camera.ts'
import { edgeIndex, type Transport } from '../../simulation/transport.ts'
import { perivascular } from './glial.ts'
import { objective } from '../micro/lens.ts'
import type { Specimen } from '../micro/specimen.ts'
import { membrane } from '../micro/membrane.ts'
import { noise } from '../texture.ts'
import { particles, seed, scatter } from './particles.ts'
import wall from './wall.glsl?raw'

const bed=edgeIndex('lBrain','lDrain')
const vertex = `
  varying vec3 vPosition, vNormalView, vEye;
  uniform float closure;
  void main(){
    vec3 v=position;
    float y=3.*sin(.027*v.x);
    float a=atan(v.z,v.y-y);
    float t=clamp(mod(a-2.86+.001,6.2831853)/3.671593,0.,1.);
    float reach=smoothstep(108.,217.,abs(v.x));
    float stepA=mix(closure,1.,reach)*(t-.5)*(3.14159265-.53);
    mat2 rot=mat2(cos(stepA),sin(stepA),-sin(stepA),cos(stepA));
    vec2 axis=vec2(y,0.);
    v.yz=rot*(v.yz-axis)+axis;
    vPosition=v;
    vNormalView=normalMatrix*vec3(normal.x,rot*normal.yz);
    vec4 p=modelViewMatrix*vec4(v,1.);
    vEye=p.xyz;
    gl_Position=projectionMatrix*p;
  }`

function vessel(closure:{value:number},interior:{value:number},glass:{value:number}) {
  const group = new Group()
  const size = span
  const angle = (t: number) => 2.86+t*(Math.PI+.53)
  function point(s: number, r: number, a: number, v: Vector3) {
    const x = (s-.5)*size
    const radius = r+.23*Math.sin(x*.28+3*a)+.16*Math.sin(5*a-x*.13)
    v.set(x,radius*Math.cos(a)+bend(x),radius*Math.sin(a))
  }
  function band(inner: number, outer: number, layer: number, color: number[]) {
    const shader = new ShaderMaterial({
      vertexShader: vertex, fragmentShader: noise+wall, side: DoubleSide,transparent:true,forceSinglePass:true,
      uniforms: { layer: { value: layer }, dye: { value: color }, inside: interior, closure,glass },
    })
    const patch = (f: (s: number, t: number, v: Vector3) => void, u: number, v: number) =>
      group.add(new Mesh(new ParametricGeometry(f,u,v),shader))
    if (layer === 1) patch((s,t,v) => point(s,inner,angle(t),v),248,90)
    if (layer === 4) patch((s,t,v) => point(s,outer,angle(t),v),248,72)
    for (const edge of [0,1]) {
      patch((s,t,v) => point(s,inner+(outer-inner)*t,angle(edge),v),248,2)
      patch((s,t,v) => point(edge,inner+(outer-inner)*s,angle(t),v),2,90)
    }
  }
  band(36,38,1,[.99,.58,.47])
  band(38,39,2,[1.,.78,.52])
  band(39,46,3,[.82,.27,.24])
  band(46,49,4,[.87,.53,.47])
  return group
}

function redCells() {
  const geometry = erythrocyte(24)
  const front={value:0}, range={value:100}
  const material=membrane(new Color(0x531922),front,range,0xc51a33,.117,1,.86,{
    local:true,
    color:`
      float face=abs(dot(n,normalize(vec3(.3,.26,.75))));
      color*=vec3(1.03,.77,.74)*(.74+.33*face);
      color+=vec3(.158,.009,.012)*rim+vec3(.267,.112,.068)*gleam;
      color+=vec3(.028,.002,.006)*fleck(24.*P);
    `,
  })
  const dummy = new Object3D()
  const cells = new InstancedMesh(geometry,material,count*lanes.length)
  cells.frustumCulled = false
  const pigment=new Color()
  for(let i=0;i<count*lanes.length;i++) {
    cells.setColorAt(i,pigment.set(0xfff5f8).multiplyScalar(.76+.32*scatter(i)))
  }
  const move = (seconds:number, distance:number, inside:number,scale:number) => {
    front.value=Math.max(0,distance*(1-inside)-24)
    range.value=78+44*inside
    for (let j=0; j<lanes.length; j++) {
      for(let k=0;k<count;k++) {
        const i=j*count+k
        cellCenter(dummy.position,j,k,seconds)
        const wobble=Math.sin(1.08*seconds+i*17.5)
        const r=(.955+.067*seed(i*7))*scale
        dummy.scale.set(r*(1+.047*wobble),r*.99,r*(1-.047*wobble))
        dummy.rotation.set(i*.765+seconds*.43,i*1.47+seconds*.16+.14*wobble,j*4.07+seconds*.31)
        dummy.updateMatrix()
        cells.setMatrixAt(i,dummy.matrix)
      }
    }
    cells.instanceMatrix.needsUpdate = true
  }
  return { cells, move }
}

const neutral = () => ({ yaw:0, pitch:0, zoom:1, dx:0, dy:0 })
const { clamp } = MathUtils
const layers = ['Endothelium','Elastic lamina','Smooth muscle','Outer connective tissue']

export function arteriole(renderer: WebGLRenderer, active: () => boolean, redraw: () => void, nav: Navigation) {
  const canvas = renderer.domElement
  const scene = new Scene()
  const camera = new PerspectiveCamera(40,1,.2,2200)
  const closure = { value:0 }, interior = { value:0 }
  const specimen = new Group()
  const glass={value:0}
  const shell=vessel(closure,interior,glass)
  const glia=perivascular()
  specimen.add(glia.group)
  const optics=objective()
  const background=new Color(),insideColor=new Color(0x38111c)
  let passage:ReturnType<typeof corticalBed>|undefined
  function mount(head:ReturnType<typeof cerebral>,neuron?:Specimen){
    if(!head.sampled||passage?.head===head)return
    passage?.dispose()
    passage=corticalBed(head,neuron)
    specimen.add(passage.root)
  }
  const { cells, move } = redCells()
  const plasma = particles(480)
  const spark = new Vector3()
  specimen.add(shell,cells,plasma.points)
  scene.add(specimen)
  const saved = [neutral(),neutral(),neutral()]
  let mode = 0
  const reset = () => { saved[mode] = neutral(); redraw() }
  function pan(x: number,y: number) {
    const s = saved[mode]
    s.dx = clamp(s.dx-x/(canvas.clientHeight*s.zoom),-.68,.68)
    s.dy = clamp(s.dy-y/(canvas.clientHeight*s.zoom),-.62,.62)
  }
  function magnify(factor: number,p?: Point) {
    nav.manual()
    const s = saved[mode]
    const next = clamp(s.zoom*factor,.72,5)
    if (p) pan(p.x*(s.zoom/next-1),p.y*(s.zoom/next-1))
    s.zoom = next
    redraw()
  }
  const ray = new Raycaster()
  function identify(p: Point | null) {
    if (!p) return nav.hint(null)
    ray.setFromCamera(new Vector2(2*p.x/canvas.clientWidth,-2*p.y/canvas.clientHeight),camera)
    const hit = ray.intersectObjects([cells,shell],true)[0]
    if (!hit) return nav.hint(null)
    const label = hit.object === cells ? 'Red blood cell' : mode === 1 ? layers[0]
      : layers[(hit.object as Mesh<BufferGeometry,ShaderMaterial>).material.uniforms.layer.value-1]
    nav.hint(p,label)
  }
  const detach = gestures(canvas,{
    active, reset, zoom:magnify, hover:identify, pick:identify,
    pan(x,y) { nav.manual(); pan(x,y); redraw() },
    rotate(x,y) {
      nav.manual()
      const s = saved[mode]
      s.yaw+=x
      s.pitch=clamp(s.pitch+y,-1.32,1.32)
      redraw()
    },
    focus(p) { magnify(1.8,p) },
    key(k) {
      if (k==='Escape') retreat()
      else if (k===' ') setView({moving:!view().moving})
      else return false
      return true
    },
  })

  const eye = new Vector3(), target = new Vector3(), side = new Vector3(), up = new Vector3()
  function draw(depth: number,time: number,width: number,height: number,frame?:Frame,tracer?:Transport,head?:ReturnType<typeof cerebral>,neuron?:Specimen) {
    const pose=frame?.pose
    const course=frame&&tracer&&head?descent(head,frame,depth,width/height):undefined
    if(course)mount(head!,neuron)
    if(passage)passage.root.visible=!!course
    mode = clamp(Math.round(depth)-2,0,2)
    const base=lumenCamera(depth,width/height,eye,target)
    const {wall,closure:aperture,zoom}=base
    const origin=course?.reverse?0:base.origin
    const inside=course?(1-course.opening)*base.enter:base.inside
    const playback = pose && { ...pose,dx:pose.panX??0,dy:pose.panY??0 }
    const project = (key: keyof ReturnType<typeof neutral>) =>
      playback ? playback[key] : origin*saved[0][key]+inside*saved[1][key]+wall*saved[2][key]
    const yaw = project('yaw'), pitch = project('pitch')
    let rayLength = eye.distanceTo(target)
    side.copy(eye).sub(target).normalize()
    up.setFromSphericalCoords(1,Math.acos(clamp(side.y,-1,1))-pitch,Math.atan2(side.x,side.z)+yaw)
    if (depth<=2) eye.copy(target).addScaledVector(up,rayLength)
    else target.copy(eye).addScaledVector(up,-rayLength)
    camera.position.copy(eye)
    camera.lookAt(target)
    camera.fov = 40+36*inside+5*wall
    camera.zoom = project('zoom')*zoom
    if(course){
      camera.fov=course.fov
      camera.zoom=project('zoom')
      camera.quaternion.copy(course.orientation)
      camera.rotateY(yaw)
      camera.rotateX(-pitch)
      rayLength=course.span*.5/Math.tan(camera.fov*Math.PI/360)
      camera.position.set(0,0,rayLength).applyQuaternion(camera.quaternion).add(course.center)
      camera.near=Math.max(.15,rayLength-course.span*(3-1.65*course.detail))
      camera.far=rayLength+Math.max(500,course.span*5)
    }else{
      camera.near=.2
      camera.far=2200
    }
    camera.setViewOffset(width,height,project('dx')*height*camera.zoom,project('dy')*height*camera.zoom,width,height)
    camera.updateProjectionMatrix()
    specimen.rotation.z = .14*origin
    glass.value=course?.opening??0
    closure.value=course?1:aperture
    shell.visible=!course||!course.reverse&&course.opening<1
    if(course)passage!.refresh(renderer,camera,course,time,tracer!)
    interior.value = inside
    const resolve=course?.reverse?1-ease(course.span,640,1750):1
    cells.visible=resolve>.02
    if(cells.visible)move(time,rayLength,inside,Math.sqrt(resolve))
    plasma.begin(canvas.height,renderer.getPixelRatio(),7,27,resolve)
    if (tracer&&resolve>.01) {
      const parent=1-Math.exp(-16*tracer.levels[bed])
      const metabolite=tracer.field?1-Math.exp(-16*tracer.field.products[bed]):0
      for(let i=0;i<480;i++) {
        const r=33.6*Math.sqrt(seed(i))
        const angle=i*2.114
        const x=(seed(i*7)*span+42*(1-r*r/1296)*time)%span-span/2
        spark.set(x,r*Math.sin(angle)+bend(x),r*Math.cos(angle))
        const violet=i%4===0
        plasma.add(spark,3.1,violet?metabolite:parent,Number(violet))
      }
    }
    plasma.end()
    background.setHex(0x141724).lerp(insideColor,inside)
    renderer.setClearColor(background,depth<1.79&&!course?closure.value:1)
    const focus=course?.span??rayLength*2*Math.tan(camera.fov*Math.PI/360)
    const around=course?course.opening*(1-ease(course.center.x,170,470))*(1-ease(course.span,600,1200)):origin
    glia.update(rayLength,focus,around*ease(depth,1.72,1.96))
    try {
      if(depth<1.79&&!course)renderer.render(scene,camera)
      else optics.draw(renderer,null,scene,camera,focus/camera.zoom,rayLength)
    } finally { renderer.setClearColor(0,0) }
  }
  function dispose() {
    detach()
    optics.dispose()
    passage?.dispose()
    const geometries = new Set<BufferGeometry>(), materials = new Set<Material>()
    specimen.traverse(o => {
      if (o instanceof Mesh) { geometries.add(o.geometry); materials.add(o.material) }
    })
    plasma.dispose()
    cells.dispose()
    geometries.forEach(g => g.dispose())
    materials.forEach(m => m.dispose())
  }
  function clear(){
    passage?.dispose()
    passage=undefined
    for(let i=0;i<3;i++)saved[i]=neutral()
  }
  return {scene,camera,draw,mount,dispose,zoom:magnify,clear,optics}
}
