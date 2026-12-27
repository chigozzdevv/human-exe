import type { OrthographicCamera } from 'three'
import type { Lens } from '#events'
import type { Pose } from '#player'
export function orient(camera: OrthographicCamera, lens: Lens, pose: Pose, aspect: number) {
  const [x, y, z, span, yaw, pitch] = lens
  const height = span / (pose.zoom * Math.min(1, aspect / 0.86))
  const angle = yaw + pose.yaw
  const tilt = pitch + pose.pitch
  const distance = 10 * Math.cos(tilt)
  camera.position.set(x + distance * Math.sin(angle), y + 10 * Math.sin(tilt), z + distance * Math.cos(angle))
  camera.lookAt(x, y, z)
  const xShift = (pose.panX ?? 0) * height * pose.zoom
  const yShift = -(pose.panY ?? 0) * height * pose.zoom
  camera.top = yShift + height / 2
  camera.bottom = yShift - height / 2
  camera.left = xShift - height * aspect / 2
  camera.right = xShift + height * aspect / 2
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
  return height
}

export function scaleBar(span: number, height: number, units: number, unit: string) {
  const perPixel = span * units / height
  const base = 10 ** Math.floor(Math.log10(perPixel * 92))
  const size = ([5, 2, 1].find(n => n * base <= 92 * perPixel) ?? 1) * base
  return { width: size / perPixel, label: Number(size.toPrecision(2)) + ' ' + unit }
}
