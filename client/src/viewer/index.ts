import type { ShaderMaterial } from 'three'
import type { Experience, Subject, Lens } from '#events'
import type { Frame, Pose } from '#player'
import type { MeshGroup } from './geometry.ts'
import { Scene, OrthographicCamera, WebGLRenderer, Raycaster, Vector2, Box3 } from 'three'
import { unpack, assemble } from './geometry.ts'
import { orient, scaleBar } from './camera.ts'
import { connect, type VascularModel } from './flow/routes.ts'
import { streams } from './flow/streams.ts'
import { material, accent } from './material.ts'

type DrawResult =
  | { error: string, loading?: never, label?: never }
  | { loading: true, error?: never, label?: never }
  | (ReturnType<typeof scaleBar> & { error?: never, loading?: never })

interface Asset {
  ready: Promise<void>
  group?: MeshGroup<ShaderMaterial>
  vessels?: VascularModel
  failed?: boolean
}

export function createStage(canvas: HTMLCanvasElement, changed: () => void) {
  const scene = new Scene()
  const blood = streams()
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.01, 30)
  const cache = new Map<string, Asset>()
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const context = canvas.getContext('webgl2', { antialias: true, alpha: true, powerPreference: 'low-power' })
  if (!context || !globalThis.DecompressionStream) throw Error('WebGL 2 or gzip decoding unavailable')
  const renderer = new WebGLRenderer({ canvas, context, alpha: true })
  let current: MeshGroup<ShaderMaterial> | undefined
  let lastView: string | null = null, lastEvent: Experience | undefined
  let disposed = false, width = 0, height = 0
  let density = Math.min(devicePixelRatio, 1.75)
  let previous = 0, slow = 0, lastLens: Lens | null = null
  let lastPose: Pose | undefined, bar: ReturnType<typeof scaleBar> | undefined

  function load(id: string): Asset {
    const cached = cache.get(id)
    if (cached) return cached
    const source = document.getElementById('mesh-' + id)
    const ready = unpack(id, source?.textContent ?? undefined)
      .then(parts => {
        if(disposed)return
        const group = assemble(parts,material)
        if (id==='female' || id==='male') record.vessels = connect(id,new Map(group.children.map(m=>[m.name,m])))
        record.group = group
      })
      .catch(() => { record.failed = true })
      .finally(()=>{if(!disposed)changed()})
    const record: Asset = { ready }
    cache.set(id, record)
    return record
  }

  function subjectAt(p: { x: number, y: number }) {
    if (!current || !width || !height) return
    const ray = new Raycaster()
    ray.setFromCamera(new Vector2(p.x * 2 / width, -p.y * 2 / height), camera)
    const hits = ray.intersectObjects(current.children.filter(m => m.visible), false)
    const mesh = (hits.find(hit => hit.object.name !== 'body') ?? hits[0])?.object
    if (!mesh || mesh.name === 'body') return
    const projected = new Box3().setFromObject(mesh).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix)
    const { min, max } = projected
    const extent = Math.max(max.x - min.x, max.y - min.y)
    if (extent >= 1.8 || extent < .001) return
    return { x: (min.x + max.x) * width / 4, y: -(min.y + max.y) * height / 4, zoom: 1.65 / extent }
  }

  function resize() {
    lastLens = null
    width = canvas.clientWidth
    height = canvas.clientHeight
    if (!width || !height) return
    renderer.setPixelRatio(Math.min(density, Math.sqrt(2400000 / (width * height))))
    renderer.setSize(width, height, false)
  }

  function draw(event: Experience, frame: Frame, subject: Subject, now: number): DrawResult {
    if (!event.lens || !event.highlight) return { error: 'No 3D view for this event' }
    const result = load(subject.asset)
    if (result.failed) return { error: subject.source + ' geometry unavailable' }
    if (!result.group) return { loading: true }
    if (current !== result.group) {
      if (current) scene.remove(current)
      current = result.group
      scene.add(current)
      lastView = null
    }
    if (frame.view !== lastView || lastEvent !== event) {
      lastEvent = event
      lastLens = null
      accent(current, frame.view, event.highlight)
      lastView = frame.view
    }
    if (!width || !height) resize()
    if (!width || !height) return { loading: true }
    if (now - previous > 26 && now - previous < 250 && frame.playing) slow++
    else slow = Math.max(0, slow - 1)
    if (slow > 18 && density > 0.8) {
      density = Math.max(0.8, density * 0.75)
      resize()
      slow = 0
    }
    previous = now
    const motion = !reduced.matches && event.motion?.(frame)
    for (const mesh of current.children) {
      if (!mesh.geometry.hasAttribute('delta')) continue
      const weight = mesh.material.uniforms.weight
      const next = motion ? (mesh.name === 'heart' ? motion.heart : motion.lungs) : 0
      if (weight.value !== next) {
        weight.value = next
        lastLens = null
      }
    }
    const lens = event.lens(frame, reduced.matches)
    const previousLens = lastLens
    const circulation = subject.asset === frame.body && event.journey?.sample(frame)
    if (!circulation && bar && lastPose === frame.pose && previousLens && lens.every((v, i) => previousLens[i] === v)) return bar
    const span = orient(camera, lens, frame.pose, width / height)
    renderer.render(scene, camera)
    if (circulation && result.vessels) {
      const strength = frame.view === 'blood' ? 1 : frame.view === 'body' || frame.view === 'wide' ? .76 : .45
      blood.draw(renderer, camera, result.vessels, reduced.matches ? 0 : circulation.seconds, strength, null,
        {levels:circulation.levels,products:circulation.field?.products})
    }
    lastLens = lens
    lastPose = frame.pose
    bar = scaleBar(span, height, subject.units, subject.unit)
    return bar
  }

  const observer = new ResizeObserver(() => { resize(); changed() })
  observer.observe(canvas)
  reduced.addEventListener('change', changed)
  function dispose() {
    disposed=true
    observer.disconnect()
    reduced.removeEventListener('change', changed)
    for (const record of cache.values()) {
      record.vessels?.dispose()
      for (const mesh of record.group?.children ?? []) {
        mesh.geometry.dispose()
        mesh.material.dispose()
      }
    }
    blood.dispose()
    renderer.dispose()
  }
  return { draw, load, dispose, renderer, resize, subjectAt }
}
