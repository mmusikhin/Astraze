// The controller owns yaw and pitch. Only the rendered view has follow-through.
const angleTime = 0.045
const stopTime = 3 * angleTime
const neckRate = 34

function axis(angle) {
  return { angle, offset: 0, remaining: 0, speed: 0, acceleration: 0 }
}

export function neutralLook({ yaw, pitch }) {
  return { pan: axis(yaw), tilt: axis(pitch), bank: 0, side: 0, lift: 0 }
}

function follow(a, angle, dt, strength, decay, spring) {
  const delta = angle - a.angle
  const turn = delta / dt
  a.angle = angle
  if (!strength || (!delta && !a.remaining && Math.abs(a.speed) + Math.abs(a.acceleration) < 1e-5)) {
    a.speed = a.acceleration = a.offset = a.remaining = 0
    return 0
  }

  if (delta) {
    // Reserve a small part of the actual turn, keeping most of it immediate.
    // A small reversal must move the view in the new direction on this frame.
    const change = (a.offset + turn * angleTime * 0.16 * strength) * (1 - decay)
    const correction = a.offset * delta > 0 && Math.abs(change) > Math.abs(delta) * 0.4 ? delta * 0.4 : change
    const limit = 0.01 * strength
    a.offset = Math.max(-limit, Math.min(limit, a.offset - correction))
    a.remaining = stopTime
  } else if (a.remaining) {
    // Cubic ease-out starts at the filter's release speed and reaches the
    // exact raw angle with zero velocity. Use elapsed time even on uneven frames.
    const left = Math.max(0, a.remaining - dt)
    a.offset *= (left / a.remaining) ** 3
    a.remaining = left
  }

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
  l.bank = pan * 0.0105
  l.side = pan * 0.016
  l.lift = tilt * 0.009
}
