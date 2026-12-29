import { S, point } from './layout.js'
import { N, STEP, RUN } from './world.js'
const clamp = (v, l, h) => Math.max(l, Math.min(v, h))
const approach = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-dt * k))
export const radius = 0.27
export const verbs = ['Turn valve', 'Take brass key', 'Ring', 'Flip breaker', 'Turn frame']
export const bells = ['Dawn', 'Noon', 'Dusk']
export function clear(w, p) {
  return p.done.length === w.goals.length && p.done.every(Boolean)
}
export function spawn(w, save) {
  const [x, z] = point(w.f.start)
  const p = {
    x,
    z: z + 1.6,
    y: 1.59,
    yaw: 0,
    pitch: -0.054,
    roll: 0,
    dx: 0,
    dz: 0,
    step: 0,
    bob: 0,
    ground: 0,
    open: 0,
    done: w.goals.map(() => false),
    turns: [1, 3, 2],
    distance: 0,
    elapsed: 0,
  }
  if (save) Object.assign(p, save)
  p.open = +clear(w, p)
  p.ground = floorAt(w, p)
  p.y = 1.59 + p.ground
  return p
}
export function checkpoint(w, p) {
  const { x, z, yaw, pitch, done, turns, elapsed, distance } = p
  return { index: w.index, x, z, yaw, pitch, done, turns, elapsed, distance }
}
export function floorAt(w, p) {
  return Math.abs(w.ex - p.x) < 1.4 ? clamp((w.bottom - p.z) / RUN, 0, N) * STEP : 0
}
export function target(w, p) {
  const vx = -Math.sin(p.yaw),
    vz = -Math.cos(p.yaw)
  for (const g of w.goals) {
    if (Math.round(p.x / S) !== Math.round(g.x / S) || Math.round(p.z / S) !== Math.round(g.z / S)) continue
    const dx = g.x - p.x,
      dz = g.z - p.z,
      dist = Math.hypot(dx, dz)
    if (dist > 2.48 || p.done[g.i] || (vx * dx + vz * dz < 0.5 * dist && dist > 0.65)) continue
    return { i: g.i, text: verbs[w.index] + (w.index === 2 ? ' ' + bells[g.i] : '') }
  }
  return null
}
export function act(w, p, i) {
  if (i < 0 || i >= p.done.length || p.done[i]) return ''
  if (w.index === 2 && i !== p.done.indexOf(false))
    return 'Listen for ' + bells[p.done.indexOf(false)] + ' first.'
  if (w.index === 4 && ++p.turns[i] % 4) return 'Turn the rays toward the sky.'
  p.done[i] = true
  if (clear(w, p)) return 'The stairwell is open.'
  return [
    'The flow slows. One valve remains.',
    '',
    'Next, ' + bells[i + 1] + '.',
    'One breaker remains.',
    p.done.filter(Boolean).length + ' of 3 suns aligned.',
  ][w.index]
}
export function slide(w, p, dx, dz) {
  p.x += dx
  p.z += dz
  for (const b of w.blocks) {
    if (b.gate && p.open > 0.76) continue
    const x = p.x - b.x,
      z = p.z - b.z
    if (Math.abs(x) > b.w + radius || Math.abs(z) > b.l + radius) continue
    const a = x - clamp(x, -b.w, b.w),
      c = z - clamp(z, -b.l, b.l)
    const len = Math.hypot(a, c)
    if (len >= radius || !len) continue
    p.x += a * (radius / len - 1)
    p.z += c * (radius / len - 1)
  }
}
export function tick(w, p, keys, dt, motion, step) {
  const strafe = Number(keys.has('KeyD')) - Number(keys.has('KeyA'))
  const forward = Number(keys.has('KeyW')) - Number(keys.has('KeyS'))
  const turn = Number(keys.has('ArrowRight')) - Number(keys.has('ArrowLeft'))
  p.yaw -= turn * dt * 1.77
  p.pitch = clamp(
    p.pitch + (Number(keys.has('ArrowUp')) - Number(keys.has('ArrowDown'))) * dt * 1.32,
    -1.47,
    1.47,
  )
  const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight')
  const level = w.index === 0 ? w.f.water - 0.087 * (Number(p.done[0]) + Number(p.done[1])) : w.f.water
  const speed = ((sprint ? 3.08 : 1.89) * (1 - 0.32 * level)) / Math.max(1, Math.hypot(strafe, forward))
  const sn = Math.sin(p.yaw),
    cs = Math.cos(p.yaw)
  p.dx = approach(p.dx, (cs * strafe - sn * forward) * speed, 15, dt)
  p.dz = approach(p.dz, (-sn * strafe - cs * forward) * speed, 15, dt)
  const a = p.x,
    b = p.z
  slide(w, p, p.dx * dt, p.dz * dt)
  const travel = Math.hypot(p.x - a, p.z - b)
  p.distance += travel
  p.elapsed += dt
  const last = p.step
  p.step += travel / (sprint ? 0.94 : 0.755)
  if (Math.floor(last) !== Math.floor(p.step)) {
    const cell = w.rooms['' + Math.round(p.x / S) + Math.round(p.z / S)]
    step?.(level > p.ground + 0.04 ? 'pool' : cell && w.faces[cell.floor].m === 4 ? 'grass' : 'stone')
  }
  p.ground = approach(p.ground, floorAt(w, p), 22, dt)
  p.bob = approach(p.bob, Math.min(1, travel / (1.65 * dt)), 13, dt)
  p.y =
    1.59 +
    p.ground +
    motion * (Math.sin(p.step * Math.PI * 2) * 0.024 * p.bob + 0.003 * Math.sin(p.elapsed * 2.35))
  p.roll = motion * (-0.011 * strafe + 0.006 * Math.sin(Math.PI * p.step)) * p.bob
  if (clear(w, p)) p.open = Math.min(1, p.open + dt * 0.88)
  if (Math.abs(p.x - w.ex) < 1.4 && p.z < (w.index === 5 ? w.bottom + 0.76 : w.top - 0.22)) return 'exit'
}
