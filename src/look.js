// The controller owns yaw and pitch. Only the rendered view has follow-through.
const angleTime = 0.016
const neckRate = 34

function axis(angle) {
  return { angle, offset: 0, speed: 0, acceleration: 0 }
}

export function neutralLook({ yaw, pitch }) {
  return { pan: axis(yaw), tilt: axis(pitch), bank: 0, side: 0, lift: 0 }
}

function follow(a, angle, dt, strength, decay, spring) {
  const turn = (angle - a.angle) / dt
  a.angle = angle
  if (
    !strength ||
    (!turn && Math.abs(a.offset) < 1e-7 && Math.abs(a.speed) + Math.abs(a.acceleration) < 1e-5)
  ) {
    a.speed = a.acceleration = a.offset = 0
    return 0
  }

  // Keep the angular response faster than the head movement. Even at full
  // strength, at least 72% of a turn from rest is visible in the first frame.
  const tail = a.offset * decay - turn * angleTime * (1 - decay) * 0.28 * strength
  const limit = 0.006 * strength
  a.offset = Math.max(-limit, Math.min(limit, tail))

  // Critical damping for the slower movement of the neck. No overshoot at rest.
  const target = Math.max(-12, Math.min(12, turn))
  const error = a.speed - target
  const slope = a.acceleration + neckRate * error
  a.speed = target + (error + slope * dt) * spring
  a.acceleration = (a.acceleration - neckRate * slope * dt) * spring
  return Math.tanh(a.speed / 2.75) * strength
}

// Sample once per displayed frame, regardless of pointer event rate, physics
// substeps, reflections or stair previews.
export function updateLook(p, dt, strength) {
  const l = p.look
  if (!(dt > 0)) return
  const decay = Math.exp(-dt / angleTime)
  const spring = Math.exp(-neckRate * dt)
  const pan = follow(l.pan, p.yaw, dt, strength, decay, spring) * Math.cos(p.pitch)
  const tilt = follow(l.tilt, p.pitch, dt, strength, decay, spring)
  l.bank = pan * 0.0175
  l.side = pan * 0.026
  l.lift = tilt * 0.015
}
