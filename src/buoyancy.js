import { slide } from './play.js'
import { S } from './layout.js'

export function floatBody(x, z, phase) {
  return { x, z, anchorX: x, anchorZ: z, dx: 0, dz: 0, turn: phase, spin: 0, lean: 0, phase, open: 1 }
}

// Water drag, a weak restoring current and a soft displacement ahead of the swimmer.
// Keep the body on the water even during a long frame or a direct head-on impact.
export function drift(body, w, p, t, dt) {
  const b = body,
    count = Math.max(1, Math.ceil(dt * 120)),
    h = Math.min(0.1, dt) / count
  const cx = Math.round(b.anchorX / S) * S,
    cz = Math.round(b.anchorZ / S) * S
  for (let k = 0; k < count; k++) {
    const x = b.x - p.x,
      z = b.z - p.z,
      dist = Math.hypot(x, z)
    const nx = dist > 0.001 ? x / dist : Math.cos(b.phase),
      nz = dist > 0.001 ? z / dist : Math.sin(b.phase)
    const compression = Math.max(0, 0.84 - dist)
    const closing = (p.dx - b.dx) * nx + (p.dz - b.dz) * nz
    const impact = Math.min(19, compression * (42 + Math.max(0, closing) * 14))
    const tangent = p.dx * nz - p.dz * nx
    b.dx += h * ((b.anchorX - b.x) * 0.56 + nx * impact + 0.058 * Math.cos(0.64 * t + b.phase) - 2.15 * b.dx)
    b.dz += h * ((b.anchorZ - b.z) * 0.56 + nz * impact + 0.058 * Math.sin(0.53 * t + b.phase) - 2.15 * b.dz)
    b.spin += h * (tangent * compression * 1.72 + 0.026 * Math.cos(t * 0.56 + b.phase) - 1.21 * b.spin)
    b.lean += h * (0.013 * impact - 2.7 * b.lean)
    b.turn += h * b.spin
    const drag = Math.max(1, Math.hypot(b.dx, b.dz) / 1.95)
    b.dx /= drag
    b.dz /= drag
    if (Math.abs(b.x - cx) > 2.43 && b.dx * (b.x - cx) > 0) b.dx *= -0.1
    if (Math.abs(b.z - cz) > 2.43 && b.dz * (b.z - cz) > 0) b.dz *= -0.1
    slide(w, b, b.dx * h, b.dz * h, 0.485)
  }
  return b
}
