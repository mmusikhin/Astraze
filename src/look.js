// The controller owns yaw and pitch. Only the rendered view has follow-through.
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

  // Integrate a short exponential response to the frame's angular travel.
  // Most of the input is direct. Cap the remaining angle even on a flick.
  const tail = a.offset * decay - turn * 0.02 * (1 - decay) * 0.45 * strength
  const limit = 0.011 * strength
  a.offset = Math.max(-limit, Math.min(limit, tail))

  // Critical damping for the slower movement of the neck. No overshoot at rest.
  const target = Math.max(-12, Math.min(12, turn))
  const error = a.speed - target
  const slope = a.acceleration + 32 * error
  a.speed = target + (error + slope * dt) * spring
  a.acceleration = (a.acceleration - 32 * slope * dt) * spring
  return Math.tanh(a.speed / 3) * strength
}

// Sample once per displayed frame, regardless of pointer event rate, physics
// substeps, reflections or stair previews.
export function updateLook(p, dt, strength) {
  const l = p.look
  if (!(dt > 0)) return
  const decay = Math.exp(-dt / 0.02)
  const spring = Math.exp(-32 * dt)
  const pan = follow(l.pan, p.yaw, dt, strength, decay, spring) * Math.cos(p.pitch)
  const tilt = follow(l.tilt, p.pitch, dt, strength, decay, spring)
  l.bank = pan * 0.016
  l.side = pan * 0.024
  l.lift = tilt * 0.013
}
