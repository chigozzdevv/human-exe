const sampleRate = 24000
const block = sampleRate / 100

function wave(samples: Int16Array) {
  const header = new DataView(new ArrayBuffer(44))
  function tag(offset: number, value: string) {
    for (let i = 0; i < value.length; i++) header.setUint8(offset + i, value.charCodeAt(i))
  }
  tag(0, 'RIFF')
  header.setUint32(4, 36 + samples.byteLength, true)
  tag(8, 'WAVEfmt ')
  header.setUint32(16, 16, true)
  header.setUint16(20, 1, true)
  header.setUint16(22, 1, true)
  header.setUint32(24, sampleRate, true)
  header.setUint32(28, sampleRate * 2, true)
  header.setUint16(32, 2, true)
  header.setUint16(34, 16, true)
  tag(36, 'data')
  header.setUint32(40, samples.byteLength, true)
  return new Blob([header, samples.slice()], { type: 'audio/wav' })
}

function envelope(samples: Int16Array) {
  const energy: number[] = []
  for (let i = 0; i < samples.length; i += block) {
    let sum = 0
    for (let j = i; j < Math.min(samples.length, i + block); j++) sum += Math.abs(samples[j])
    energy.push(sum / block)
  }
  return energy
}

// Estimate word onsets and prefer quiet intervals in the actual recording.
export function wordTimes(text: string, seconds: number, energy?: number[]) {
  const weights = text.split(/\s+/).map(word => 1 + Math.min(11, word.length) * .36 + (/[,.!?]$/.test(word) ? .8 : 0))
  const unit = seconds / weights.reduce((a, b) => a + b)
  let elapsed = 0
  return weights.map((weight, i) => {
    const at = elapsed
    elapsed += weight * unit
    if (!energy || i === 0) return at
    const radius = Math.min(.12, unit * Math.min(weights[i - 1], weight) * .4)
    const first = Math.ceil((at - radius) * 100)
    const end = Math.min(energy.length, Math.floor((at + radius) * 100))
    let best = Infinity, start = at
    for (let j = first; j < end; j++) {
      const cost = Math.log(energy[j] + 1) + 2 * Math.abs(j / 100 - at) / radius
      if (cost < best) { best = cost; start = j / 100 }
    }
    return start
  })
}

export function recording(pcm: ArrayBuffer, text: string, seconds: number) {
  if (pcm.byteLength < sampleRate / 2 || pcm.byteLength > 24 * sampleRate || pcm.byteLength % 2) {
    throw Error('Invalid narration audio')
  }
  const samples = new Int16Array(pcm)
  const energy = envelope(samples)
  const audible = (n: number) => n > 50
  const first = Math.max(0, energy.findIndex(audible) - 4)
  const last = energy.findLastIndex(audible)
  if (last < 0) throw Error('Empty narration audio')
  const take = samples.subarray(first * block, (last + 9) * block)
  const duration = take.length / sampleRate
  const times = wordTimes(text, duration - .07, energy.slice(first))
  return fit({ blob: wave(take), duration, speed: 1, times }, seconds)
}

export type Recording = { blob: Blob, duration: number, speed: number, times: number[] }

export function fit(clip: Recording, seconds: number): Recording {
  const pace = clip.duration > 1.25 ? Math.max(.93, Math.min(1, clip.duration / (seconds - .42))) : 1
  const speed = Math.max(pace, clip.duration / (seconds - .12))
  if (speed === clip.speed) return clip
  return { ...clip, speed, times: clip.times.map(t => t * clip.speed / speed) }
}

export function speaker(blocked: () => void) {
  let audio: HTMLAudioElement | undefined
  let source: Blob | undefined
  let url = ''
  let pending = false
  let unlocked = false
  let requested = 0
  let attempt = 0
  let position = 0

  function pause() {
    if (!audio || audio.paused && !pending) return
    attempt++
    pending = false
    audio.pause()
  }

  function reset() {
    pause()
    if (url) URL.revokeObjectURL(url)
    url = ''
    source = undefined
    position = 0
    audio?.removeAttribute('src')
    audio?.load()
  }

  function play(blob: Blob, offset: number, rate: number) {
    if (typeof Audio === 'undefined') { blocked(); return }
    audio ??= new Audio()
    if (source !== blob) {
      reset()
      source = blob
      audio.src = url = URL.createObjectURL(blob)
      audio.preservesPitch = true
    }
    if (pending) return
    if (audio.playbackRate !== rate) audio.playbackRate = rate
    // Slow frames must never rewind words that the listener already heard.
    const rewind = offset < position
    position = offset
    if (audio.ended && !rewind) return audio.currentTime
    if (rewind || audio.paused && Math.abs(audio.currentTime - offset) > .04) audio.currentTime = offset
    if (!audio.paused) return audio.currentTime
    pending = true
    requested = performance.now()
    const token = ++attempt
    void audio.play().then(() => {
      if (token === attempt) unlocked = true
    }).catch(error => {
      if (token === attempt && error.name !== 'AbortError') {
        unlocked = false
        blocked()
      }
    }).finally(() => {
      if (token === attempt) pending = false
    })
  }

  return {
    prime() {
      // Mobile browsers need the same media element to play during a user gesture.
      if (!unlocked && !pending) play(wave(new Int16Array(block * 3)), 0, 1)
    },
    starting(clip: Recording) {
      if (!pending || source !== clip.blob) return false
      if (performance.now() - requested < 1200) return true
      pause()
      blocked()
      return false
    },
    play(clip: Recording, offset: number, rate: number) {
      if (offset * clip.speed >= clip.duration) pause()
      else {
        const start = source !== clip.blob && offset < .12 ? 0 : offset * clip.speed
        const at = play(clip.blob, start, Math.min(4, rate * clip.speed))
        if (at != null) return at / clip.speed
      }
    },
    pause, reset,
  }
}
