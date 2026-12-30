import { asset } from './materials.js'
const sections = {
  stone: [0, 0.3, 0.6, 0.934, 1.2],
  pool: [1.13, 2.4, 3.46, 4.46, 5.46, 6.47, 7.53, 8.52],
  grass: [0.18, 1.27, 2.4, 3.47, 4.58, 5.72, 6.82, 8.06],
}
const rand = () => Math.random() - 0.5
const gain = (ctx, to, value) => {
  const g = ctx.createGain()
  g.gain.value = value
  g.connect(to)
  return g
}
export class Acoustics {
  constructor() {
    this.tracks = {}
    this.buffers = {}
    this.level = 0
    this.volume = 0.7
    this.last = 0
    this.paused = true
  }
  start() {
    if (this.ctx) {
      this.ctx.resume()
      return
    }
    if (!window.AudioContext) return
    const c = (this.ctx = new AudioContext())
    const limiter = c.createDynamicsCompressor()
    limiter.threshold.value = -10
    limiter.ratio.value = 5
    limiter.connect(c.destination)
    this.master = gain(c, limiter, this.volume)
    this.fx = gain(c, this.master, 0.83)
    const ir = c.createBuffer(2, Math.floor(c.sampleRate * 2.9), c.sampleRate)
    for (let i = 0; i < 2; i++) {
      const channel = ir.getChannelData(i)
      for (let j = 0; j < channel.length; j++)
        channel[j] = j < 1200 ? 0 : rand() * Math.exp(-j / (c.sampleRate * 0.52))
    }
    const room = c.createConvolver()
    room.buffer = ir
    this.send = gain(c, room, 0.45)
    room.connect(this.master)
    this.fx.connect(this.send)
    const noise = (this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate))
    const data = noise.getChannelData(0)
    for (let j = 0; j < data.length; j++) data[j] = rand()
    for (const name of ['steps', 'pool', 'sun', 'grass', 'garden', 'tile']) this.fetch(name)
    c.resume()
  }
  async fetch(name) {
    const c = this.ctx
    try {
      const data = await fetch(asset('./' + name + '.ogg'))
      const buffer = await c.decodeAudioData(await data.arrayBuffer())
      if (name === 'steps' || name === 'grass' || name === 'tile') {
        this.buffers[name] = buffer
        return
      }
      // A short equal-power overlap blends the field recording across its loop point.
      const overlap = Math.floor(c.sampleRate * (name === 'sun' ? 4 : 2))
      for (let i = 0; i < buffer.numberOfChannels; i++) {
        const a = buffer.getChannelData(i),
          n = a.length - overlap
        for (let j = 0; j < overlap; j++) {
          const t = (j / overlap) * Math.PI * 0.5
          a[n + j] = a[n + j] * Math.cos(t) + a[j] * Math.sin(t)
        }
      }
      const node = c.createBufferSource()
      node.buffer = buffer
      node.loop = true
      node.loopStart = overlap / c.sampleRate
      const filter = c.createBiquadFilter()
      filter.type = 'lowpass'
      const bus = gain(c, this.master, 0)
      node.connect(filter)
      filter.connect(bus)
      node.start()
      this.tracks[name] = { node, filter, bus }
      this.mix()
    } catch {
      console.warn('Audio unavailable for ' + name)
    }
  }
  mix() {
    if (!this.ctx) return
    const now = this.ctx.currentTime,
      i = this.level
    const enclosed = i === 5 && this.inside
    const amounts = {
      pool: [0.61, 0.46, 0.23, 0.012, 0, 0],
      garden: [0, 0, 0, 0, 0, enclosed ? 0 : 0.12],
      sun: [0.11, 0.13, 0.16, 0.15, 0.157, 0.21],
    }
    this.master.gain.setTargetAtTime(this.volume, now, 0.04)
    this.send.gain.setTargetAtTime([0.68, 0.56, 0.29, 0.23, 0.28, enclosed ? 0.32 : 0.05][i], now, 0.41)
    for (const [name, { filter, node, bus }] of Object.entries(this.tracks)) {
      filter.frequency.setTargetAtTime(
        name === 'sun' ? [490, 865, 1630, 2300, 7600, enclosed ? 2800 : 15000][i] : 14500,
        now,
        0.8,
      )
      bus.gain.setTargetAtTime(amounts[name][i] * (this.paused ? 0.22 : 1), now, this.paused ? 0.28 : 0.65)
      if (name === 'sun') node.playbackRate.setTargetAtTime([0.61, 0.69, 0.79, 0.89, 0.954, 1][i], now, 2)
    }
  }
  tone(hz, vol, duration, delay = 0, end = hz, pan = 0) {
    if (!this.ctx) return
    const c = this.ctx,
      t = c.currentTime + delay,
      s = c.createOscillator()
    const pos = c.createStereoPanner()
    pos.pan.value = pan
    pos.connect(this.fx)
    const env = gain(c, pos, 0)
    s.frequency.setValueAtTime(hz, t)
    s.frequency.exponentialRampToValueAtTime(end, t + duration)
    env.gain.setValueAtTime(0, t)
    env.gain.linearRampToValueAtTime(vol, t + 0.006)
    env.gain.exponentialRampToValueAtTime(0.0001, t + duration)
    s.connect(env)
    s.start(t)
    s.stop(t + duration + 0.01)
  }
  friction(hz, vol, duration, delay = 0) {
    if (!this.ctx) return
    const c = this.ctx,
      t = c.currentTime + delay
    const source = c.createBufferSource()
    source.buffer = this.noise
    const eq = c.createBiquadFilter()
    eq.type = 'bandpass'
    eq.frequency.value = hz
    eq.Q.value = 1.5
    const env = gain(c, this.fx, 0)
    env.gain.setValueAtTime(0, t)
    env.gain.linearRampToValueAtTime(vol, t + 0.014)
    env.gain.exponentialRampToValueAtTime(0.0001, t + duration)
    source.connect(eq)
    eq.connect(env)
    source.start(t, Math.random() * 0.15)
    source.stop(t + duration)
  }
  step(type) {
    if (!this.ctx) return
    const c = this.ctx,
      water = type === 'pool',
      dry = type === 'stone'
    const buf = this.buffers[water ? 'steps' : dry ? 'tile' : 'grass']
    if (buf) {
      const picks = sections[type]
      this.last = (this.last + 1 + Math.floor(Math.random() * (picks.length - 1))) % picks.length
      const s = c.createBufferSource()
      s.buffer = buf
      const t = c.currentTime,
        duration = water ? 0.58 : dry ? 0.115 : 0.37
      const g = gain(c, this.fx, water ? 0.58 : dry ? 0.64 : 0.5)
      g.gain.setTargetAtTime(0, t + duration * 0.62, duration * 0.095)
      s.playbackRate.value = (dry ? 0.945 : 1) + rand() * 0.113
      s.connect(g)
      s.start(t, picks[this.last], duration)
      s.stop(t + duration)
    }
    if (!dry) this.tone(138 + rand() * 22, water ? 0.049 : 0.08, 0.14, 0.032, 53)
  }
  action(index, i, ok, open) {
    if (index === 2) {
      this.friction(1470, 0.32, 0.13)
      this.tone(94, 0.108, 0.2, 0.04, 48)
      this.friction(290, 0.46, 1.8, 0.14)
      this.tone(49, 0.078, 2.4, 0.15, 113)
      this.friction(670, 0.14, 1.5, 0.46)
    } else if (index === 0) {
      for (let j = 0; j < 5; j++) {
        this.friction(860, 0.14, 0.24, j * 0.13)
        this.tone(440 - j * 34, 0.031, 0.18, j * 0.13, 204)
      }
      this.friction(230, 0.29, 1.7)
    } else {
      this.friction(1520, 0.23, 0.13)
      this.tone(ok ? 685 : 240, 0.071, 0.32, 0.052, ok ? 672 : 157)
    }
    if (open) {
      this.friction(236, 0.47, 1.56, 0.25)
      this.tone(83, 0.097, 1.34, 0.32, 51)
      this.friction(810, 0.23, 0.24, 1.27)
    }
  }
  cue(p, g) {
    const x = g.x - p.x,
      z = g.z - p.z,
      dist = Math.hypot(x, z)
    const pan = (x * Math.cos(p.yaw) - z * Math.sin(p.yaw)) / (dist + 0.01)
    this.tone(783, 0.032, 0.91, 0, 761, pan)
    this.tone(1566, 0.018, 0.65, 0.09, 1549, pan)
  }
}
