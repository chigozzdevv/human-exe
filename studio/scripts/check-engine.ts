import type { Track } from '../../client/src/simulation/types.ts'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { GLTFLoader, AnimationMixer, LoopOnce, Mesh, type Group, type AnimationClip } from '../../client/scripts/gltf.ts'
import { movement } from '../../client/src/viewer/anatomy.ts'
import { recording } from '../../client/src/simulation/recording.ts'

const read = (path: string) => readFileSync(new URL(path, import.meta.url))
const json = <T>(path: string): T => JSON.parse(read(path).toString('utf8'))
const tracks = (file: string) => json<{ tracks: Track[] }>('../../data/recordings/' + file + '.json').tracks
const exercise = tracks('activities/exercise')
const heart = read('../signals/left-heart.csv').toString().trim().split(/\r?\n/).slice(1).map(line => line.split(',').map(Number))
const clips: Record<string, Track> = {
  breath: tracks('activities/breathing')[0],
  cough: tracks('responses/cough')[0],
  exercise: exercise[0],
  'exercise-vo2max': exercise[1],
}
const channels = {
  heart: ['ventricle_L', 'ventricle_R', 'septum', 'papillary'],
  lungs: ['lung_L', 'lung_R', 'bronchi', 'body'],
}

interface Reference {
  times: number[]
  weights(source: number, i: number): [string, number][]
}

function pulse(track: Track): Reference {
  const run = recording(track)
  const motion = movement(run)
  assert.ok(motion && track.scenario)
  const keys: (keyof typeof channels)[] = track.scenario.startsWith('Exercise') ? ['heart', 'lungs'] : ['lungs']
  return {
    times: run.time,
    weights(source) {
      const motionAtTime = motion({ source, row: run.index(source) })
      return keys.flatMap(key => channels[key].map((id): [string, number] => [id, motionAtTime[key]]))
    },
  }
}

function leftHeart(): Reference {
  const values = [1, 2].map(i => heart.map(row => row[i]))
  const weights = values.map(series => {
    const max = Math.max(...series)
    return series.map(value => (max - value) / (max - Math.min(...series)))
  })
  return {
    times: heart.map(row => row[0]),
    weights(_, i) { return [['ventricle_L', weights[0][i]], ['atrium_L', weights[1][i]]] },
  }
}

function testClip(scene: Group, clip: AnimationClip) {
  const reference = clip.name === 'left-heart' ? leftHeart() : pulse(clips[clip.name])
  const { times, weights } = reference
  assert.equal(clip.duration, times.at(-1))
  assert.equal(clip.tracks.length, weights(0, 0).length)
  let maxError = 0
  const mixer = new AnimationMixer(scene)
  const action = mixer.clipAction(clip).setLoop(LoopOnce, 1)
  action.clampWhenFinished = true
  action.play()
  for (let i = times.length - 1; i >= 0; i--) {
    action.paused = false
    mixer.setTime(times[i])
    for (const [name, expected] of weights(times[i], i)) {
      const mesh = scene.getObjectByName(name)
      assert.ok(mesh instanceof Mesh && mesh.morphTargetInfluences)
      const got = mesh.morphTargetInfluences[0]
      maxError = Math.max(maxError, Math.abs(got - expected))
    }
  }
  mixer.stopAllAction()
  assert.ok(maxError < 0.002, clip.name + ' error ' + maxError)
  console.log(clip.name, clip.duration, times.length, maxError)
}

const loader = new GLTFLoader()
for (const row of json<{ file: string, meshes: string[] }[]>('../exports/manifest.json')) {
  const buffer = read('../../' + row.file)
  const { scene, animations } = await loader.parseAsync(new Uint8Array(buffer).buffer, '')
  const meshes = scene.children.filter((o): o is Mesh => o instanceof Mesh)
  assert.equal(meshes.length, row.meshes.length)
  for (const mesh of meshes) {
    assert.ok(mesh.geometry.index)
    assert.ok(mesh.geometry.index.array instanceof Uint32Array)
    assert.ok(mesh.geometry.attributes.position.array instanceof Float32Array)
    assert.ok(!('isSkinnedMesh' in mesh && mesh.isSkinnedMesh))
    assert.equal(mesh.geometry.index.count % 3, 0)
    assert.ok(mesh.geometry.attributes.normal.array.every(Number.isFinite))
    if (mesh.morphTargetInfluences) {
      assert.ok(mesh.geometry.morphTargetsRelative)
      assert.equal(mesh.morphTargetInfluences.length, 1)
    }
  }
  assert.equal(animations.length, meshes.length === 28 ? 5 : 0)
  console.log(row.file, meshes.length)
  for (const clip of animations) testClip(scene, clip)
}
