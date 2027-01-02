import { neutralLook } from './look.js'
import { S, point } from './layout.js'
import { N, STEP, RUN } from './world.js'
const clamp = (v, l, h) => Math.max(l, Math.min(v, h))
const approach = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-dt * k))
export const radius = 0.27
export function waterline(w) {
  return w.f.water
}
// Use this transform for both portal rays and the player's feet.
export function cross(from, to, p) {
  const up = from.index < to.index,
    lower = up ? from : to,
    entry = (up ? to : from).entry
  const dir = up ? 1 : -1,
    dy = dir * (entry.height - lower.base - N * STEP)
  return {
    x: p.x + dir * (entry.x - lower.ex),
    z: p.z + dir * (entry.z - lower.landing),
    y: p.y + dy,
    ground: p.ground + dy,
  }
}
export function spawn(w, save) {
  const [x, z] = point(w.f.start)
  const p = {
    x,
    z: z + 1.6,
    y: 1.59,
    yaw: 0,
    pitch: -0.054,
    dx: 0,
    dz: 0,
    step: 0,
    bob: 0,
    sway: 0,
    nod: 0,
    inertia: 0,
    sprintLens: 0,
    ground: 0,
    distance: 0,
    elapsed: 0,
  }
  if (save) {
    // Migrate old checkpoints without carrying over puzzle or gate state.
    for (const k of ['x', 'z', 'yaw', 'pitch', 'distance', 'elapsed'])
      if (Number.isFinite(save[k])) p[k] = save[k]
    // Saves from the old open garden can land beyond the walls of the new passage.
    if (w.index === 5 && p.z < w.bottom) {
      p.x = clamp(p.x, w.ex - 0.86, w.ex + 0.86)
      p.z = Math.max(p.z, w.top + 0.3)
    }
    // A previous release may have placed the save inside a new locker or ladder.
    const here = w.rooms['' + Math.round(p.x / S) + Math.round(p.z / S)]
    if (here && w.blocks.some((b) => Math.abs(p.x - b.x) <= b.w && Math.abs(p.z - b.z) <= b.l)) {
      p.x = here.x
      p.z = here.z
    }
    slide(w, p, 0, 0)
  }
  p.ground = floorAt(w, p)
  p.y = 1.59 + p.ground
  p.look = neutralLook(p)
  return p
}
export function checkpoint(w, p) {
  const { x, z, yaw, pitch, elapsed, distance } = p
  return { index: w.index, x, z, yaw, pitch, elapsed, distance }
}
export function floorAt(w, p) {
  if (w.index !== 5 && Math.abs(w.ex - p.x) < 1.4 && p.z < w.bottom)
    return w.base + clamp((w.bottom - p.z) / RUN, 0, N) * STEP
  if (w.entry?.height && Math.abs(p.x - w.entry.x) < 3.2) {
    const t = w.entry.z - p.z
    if (t < 1.6) return clamp(w.entry.height + ((0.62 - t) * STEP) / RUN, 0, w.entry.height)
  }
  for (const s of w.ledges) {
    if (p.x < s.wallX) continue
    const inside = Math.min(s.edge - p.x, s.length - Math.abs(p.z - s.z))
    if (inside > -RUN / 2) return STEP * clamp(inside / RUN + 0.5, 0, s.count)
  }
  if (w.index !== 2) return 0
  for (const s of w.ramps) {
    const x = p.x - s.cx,
      z = p.z - s.cz
    const t = x * s.dx + z * s.dz
    if (Math.abs(t) < 0.36 && Math.abs(x * s.dz - z * s.dx) < s.a) return 0.32 * (0.5 + t / 0.72)
  }
  return w.rooms['' + Math.round(p.x / S) + Math.round(p.z / S)]?.y || 0
}
export function slide(w, p, dx, dz, extent = radius) {
  p.x += dx
  p.z += dz
  for (const b of w.blocks) {
    const x = p.x - b.x,
      z = p.z - b.z
    if (Math.abs(x) > b.w + extent || Math.abs(z) > b.l + extent) continue
    const a = x - clamp(x, -b.w, b.w),
      c = z - clamp(z, -b.l, b.l)
    const len = Math.hypot(a, c)
    if (len >= extent || !len) continue
    p.x += a * (extent / len - 1)
    p.z += c * (extent / len - 1)
  }
}
// World-space variation stays independent of the room grid.
export function growth(x, z) {
  return (
    Math.sin(x * 0.88 + Math.sin(z * 1.11) * 1.32) +
    0.82 * Math.cos(0.82 * z - 0.52 * x) +
    0.47 * Math.sin(z * 1.8 + x * 1.69) +
    0.19 * Math.sin(4.5 * x - 3.85 * z)
  )
}
export function underfoot(w, p, level) {
  if (p.z < w.bottom && w.index === 5) return 'stone'
  if (level > floorAt(w, p) + 0.018) return 'pool'
  if (p.z < w.bottom) return 'stone'
  if (w.index >= 3) return 'grass'
  return 'stone'
}
export function exitLight(w, p) {
  if (w.index !== 5 || Math.abs(w.ex - p.x) > 1.4) return 0
  const t = clamp((w.bottom - p.z - 1.4) / (w.bottom - w.top - 1.64), 0, 1)
  return t * t * (3 - 2 * t)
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
  const level = waterline(w)
  const depth = Math.max(0, level - p.ground)
  const speed = ((sprint ? 3.08 : 1.89) * (1 - 0.32 * depth)) / Math.max(1, Math.hypot(strafe, forward))
  const sn = Math.sin(p.yaw),
    cs = Math.cos(p.yaw)
  const accel = forward || strafe ? 11.2 - 3 * depth : 16
  p.dx = approach(p.dx, (cs * strafe - sn * forward) * speed, accel, dt)
  p.dz = approach(p.dz, (-sn * strafe - cs * forward) * speed, accel, dt)
  const a = p.x,
    b = p.z
  slide(w, p, p.dx * dt, p.dz * dt)
  const travel = Math.hypot(p.x - a, p.z - b)
  p.distance += travel
  p.elapsed += dt
  const last = p.step
  const pace = travel / dt,
    side = ((p.x - a) * cs - (p.z - b) * sn) / dt
  const stairs = (p.z < w.bottom && w.index !== 5) || (w.index === 0 && p.ground > 0.06)
  p.step += travel / (stairs ? 0.635 : 0.79 + 0.15 * clamp((pace - 1.8) * 0.83, 0, 1) - depth * 0.12)
  if (Math.floor(last) !== Math.floor(p.step)) step?.(underfoot(w, p, level))
  p.ground = approach(p.ground, floorAt(w, p), stairs ? 15 : 19, dt)
  // Two support phases per stride. The same contacts drive footsteps and the camera.
  const phi = p.step * Math.PI,
    contact = phi * 2 - 0.48
  const rush = clamp((pace / (1 - 0.32 * depth) - 1.9) / 1.18, 0, 1)
  const longitudinal = -((p.x - a) * sn + (p.z - b) * cs) / dt
  p.inertia = approach(p.inertia, longitudinal, 6.6, dt)
  if (motion > 0) {
    p.sprintLens = approach(p.sprintLens, rush * motion, rush * motion > p.sprintLens ? 4.1 : 7.8, dt)
    const stride = Math.min(1.46, pace / 1.74) * (1 - depth * 0.35) * (1 + 0.12 * rush)
    p.bob = approach(p.bob, stride, pace > 0.15 ? 11 : 14, dt)
    // Sink just after contact, then rise more gradually as the leg extends.
    const lift = -0.034 * Math.cos(contact) - 0.006 * Math.cos(2 * contact) + 0.003 * Math.sin(phi)
    const breath = 0.0027 * Math.sin(p.elapsed * 1.76) * Math.max(0, 1 - 0.7 * p.bob)
    p.y = 1.59 + p.ground + motion * (p.bob * lift + breath)
    const nod = Math.sin(contact) * 0.0084 - Math.cos(contact * 2) * 0.0012
    p.nod = approach(p.nod, (p.bob * nod - (longitudinal - p.inertia) * 0.0075) * motion, 15, dt)
    // The first stance is over the left foot. Lead the lateral spring slightly
    // so the eye crosses the centre line as weight transfers to the next foot.
    const shift = -0.044 * Math.sin(phi + 0.36) * p.bob + 0.007 * side
    p.sway = approach(p.sway, shift * motion, 17, dt)
  } else {
    p.bob = p.sway = p.nod = p.sprintLens = 0
    p.y = 1.59 + p.ground
  }
  if (w.entry && Math.abs(p.x - w.entry.x) < 1.4 && p.z > w.entry.z) return 'back'
  if (Math.abs(p.x - w.ex) < 1.4 && p.z < (w.index === 5 ? w.top : w.landing)) return 'exit'
}
