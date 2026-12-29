import {
  AlwaysStencilFunc, NotEqualStencilFunc, ZeroStencilOp, InvertStencilOp, DepthStencilFormat, UnsignedInt248Type,
  OrthographicCamera, WebGLRenderTarget, Mesh, ShaderMaterial, Vector2, Vector3, DepthTexture, NearestFilter,
  PlaneGeometry, type WebGLRenderer,
} from 'three'
import type { Anatomy, Part } from './assets.ts'
import type { View } from './state.ts'
import { urinaryPart } from '../renal/drainage.ts'
import { visibility } from '../visibility.ts'
import { layer, sectionOrder } from './layers.ts'
import { cardiacOrigin,chestMargin } from '../heart/motion.ts'
import type { Vitals } from '../../simulation/vitals.ts'
import { pulmonaryPart } from '../chest/fit.ts'
import { applyPose,type Posture } from '../muscle/joints.ts'
import { motion } from './tissue.ts'
import surface from './surface.glsl?raw'
import { foregroundLens } from './focus.ts'

function target(stencil = false) {
  const t = new WebGLRenderTarget(2, 2, {
    minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: true, stencilBuffer: stencil,
  })
  t.depthTexture = stencil ? new DepthTexture(2, 2, UnsignedInt248Type) : new DepthTexture(2, 2)
  if (stencil) t.depthTexture.format = DepthStencilFormat
  t.depthTexture.minFilter = t.depthTexture.magFilter = NearestFilter
  return t
}

export function compositor(renderer: WebGLRenderer) {
  const region=visibility()
  const shell = target()
  const inner = target(true)
  const organ = target()
  const lens=foregroundLens()
  const screen = new OrthographicCamera(-1, 1, 1, -1, 0, 2)
  const uniforms = {
    outlineMap: { value: shell.texture }, solidMap: { value: inner.texture },
    organMap:{value:organ.texture},organDepth:{value:organ.depthTexture},reveal:{value:0},cranium:{value:0},
    outlineDepth: { value: shell.depthTexture }, solidDepth: { value: inner.depthTexture },
    pixel: { value: new Vector2() }, sceneSize: { value: new Vector2() },
    aperture:{value:0},
    cut: { value: 110 }, opacity: { value: .27 }, cell: { value: 0 }, range: { value: 1 },
    temperature:{value:0},expose:{value:0},chest:{value:0}, tracing: {value:0}, isolate: { value: 0 }, quality: { value: 1 }, stageHeight: { value: .7 }, shift: { value: 0 }, span: { value: 1 }, unit: { value: 1 },
  }
  const screenQuad = new PlaneGeometry(2, 2)
  const panel = new Mesh(screenQuad, new ShaderMaterial({
    vertexShader: 'varying vec2 vUv;void main(){ vUv=uv;gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: surface, depthWrite: false, depthTest: false, uniforms,
  }))
  const cap = new Mesh(screenQuad, new ShaderMaterial({
    uniforms: { id: { value: 0 }, plane: { value: 0 } },
    vertexShader: 'uniform float plane;void main(){gl_Position=vec4(position.xy,plane*2.-1.,1.);}',
    fragmentShader: 'uniform float id;void main(){gl_FragColor=vec4(.5,.5,id/64.,.56);}',
    stencilWrite: true, stencilRef: 0, stencilFunc: NotEqualStencilFunc,
    stencilFail: ZeroStencilOp, stencilZFail: ZeroStencilOp, stencilZPass: ZeroStencilOp,
  }))
  cap.frustumCulled = panel.frustumCulled = false
  renderer.compile(panel,screen)
  const heart = new Vector3()
  function section(parts: Part[], camera: OrthographicCamera, plane: number) {
    // Odd intersection counts behind the plane delimit the tissue of each mesh.
    renderer.autoClear = false
    renderer.clear()
    parts.sort((a, b) => sectionOrder(a.name) - sectionOrder(b.name))
    for (const part of parts) {
      const mat = part.material
      mat.stencilWrite = true
      mat.stencilFunc = AlwaysStencilFunc
      mat.stencilZPass = mat.stencilZFail = InvertStencilOp
      renderer.render(part, camera)
      mat.stencilWrite = false
      cap.material.uniforms.id.value = mat.uniforms.id.value
      cap.material.uniforms.plane.value = plane
      cap.material.uniformsNeedUpdate = true
      renderer.render(cap, screen)
    }
    renderer.autoClear = true
  }

  function paint(model: Anatomy, state: View, camera: OrthographicCamera, elapsed: number, cut: number, moving: boolean, isolate = 0, out: WebGLRenderTarget | null = null, tracing=false,exposure=0,epicardium?:Part,renal=false,respiratory=false,physiology?:Vitals,stance?:Posture,overlays?:Map<string,Part>,chest=0,opening?:{organ:string,weight:number}) {
    const u = uniforms
    const { width, height } = renderer.domElement
    const span = camera.top - camera.bottom
    const range = camera.far - camera.near
    const slice = state.surface === 'slice'
    const plane = slice ? .5 - cut / range : 0
    u.temperature.value=physiology?.temperature??0
    u.expose.value=exposure
    u.chest.value=chest
    u.tracing.value = Number(tracing)
    u.isolate.value = isolate
    u.range.value = range
    u.unit.value = model.scale === 'cortical' ? 1 : .001
    u.quality.value = moving ? 0 : 1
    u.span.value = span
    u.shift.value = -(camera.top + camera.bottom) / (2 * span)
    u.stageHeight.value = (model.box.max.y - model.box.min.y) / span
    u.cell.value = state.focus || model.scale !== 'body' ? 1 : 0
    u.opacity.value = state.opacity / 100 * (model.scale==='body'&&(state.system==='nerves'||state.focus==='spinal_cord')?.43:1)
    u.cut.value = slice ? cut : 110
    u.pixel.value.set(1 / width, 1 / height)
    u.sceneSize.value.set(width, height)
    const pulse = physiology ? {beat:physiology.heart.beat,breath:physiology.lung.breath} : motion(elapsed)
    if(model.vessels) heart.copy(cardiacOrigin(model.vessels))
    const inside: Part[] = [],bones:Part[]=[]
    const cranium=opening?.organ==='skull'&&!slice
    let selected:Part|undefined
    const crop=model.scale==='body'&&!slice&&span<1.23
    if(crop)region.frame(camera)
    try {
      shell.setSize(width, height)
      inner.setSize(width, height)
      if(epicardium) model.root.add(epicardium)
      if(overlays)for(const wall of overlays.values())model.root.add(wall)
      for (const [key, original] of model.parts) {
        original.visible=false
        if(renal && urinaryPart(key) || respiratory && pulmonaryPart(key)) continue
        const mesh=key==='heart' && epicardium ? epicardium : overlays?.get(key)??original
        const bone=cranium&&(key==='skull'||key==='mandible'||key==='teeth')
        const which = bone?'bone':layer(key, model, state)
        mesh.visible=false
        const reveal=opening&&!cranium&&opening.organ===key&&!slice
        if(!which&&!reveal)continue
        const cull=crop&&!(stance&&mesh.geometry.hasAttribute('joints'))
        const rigid=key!=='heart'&&!overlays?.has(key)
        const margin=rigid?chestMargin(pulse.breath):.068
        if(cull&&!region.includes(mesh,margin))continue
        if(reveal)selected=mesh
        mesh.visible = which === 'shell' && state.opacity > 0
        if (which === 'inner') inside.push(mesh)
        if (which === 'bone') bones.push(mesh)
        const m = mesh.material.uniforms
        applyPose(mesh.material,stance)
        m.beat.value = pulse.beat
        m.breath.value = pulse.breath
        m.heart.value = heart
        m.plane.value = plane
        if(cull&&rigid)region.clip(mesh,margin)
      }
      renderer.setRenderTarget(shell)
      renderer.render(model.root, camera)
      if(epicardium) epicardium.visible=false
      if(overlays)for(const wall of overlays.values())wall.visible=false
      for (const mesh of model.parts.values()) mesh.visible = false
      for (const mesh of inside) mesh.visible = true
      renderer.setRenderTarget(inner)
      if (slice) section(inside, camera, plane)
      else renderer.render(model.root, camera)
      u.cranium.value=bones.length&&opening?opening.weight:0
      u.reveal.value=selected&&opening?opening.weight:0
      if(bones.length||u.reveal.value>0){
        organ.setSize(width,height)
        renderer.setRenderTarget(organ)
        if(bones.length){
          for(const mesh of inside)mesh.visible=false
          for(const mesh of bones)mesh.visible=true
          renderer.render(model.root,camera)
        }else if(selected){
          const before=selected.visible
          selected.visible=true
          try{renderer.render(selected,camera)}finally{selected.visible=before}
        }
      }
      const aperture=model.scale==='body'&&!state.focus&&!slice&&state.surface==='glass'
        ?exposure*Math.max(0,Math.min(1,(.74-span)/.46)):0
      u.aperture.value=aperture
      if(aperture>0)lens.field.setSize(width,height)
      renderer.setRenderTarget(aperture>0?lens.field:out)
      renderer.render(panel, screen)
      if(aperture>0)lens.resolve(renderer,screen,out)
    } finally {
      region.restore()
      if(epicardium) epicardium.removeFromParent()
      if(overlays)for(const wall of overlays.values())wall.removeFromParent()
      renderer.autoClear = true
      renderer.setRenderTarget(null)
    }
  }
  function dispose() {
    shell.dispose()
    inner.dispose()
    organ.dispose()
    lens.dispose()
    screenQuad.dispose()
    panel.material.dispose()
    cap.material.dispose()
  }
  return { paint, dispose, inner, panel }
}
