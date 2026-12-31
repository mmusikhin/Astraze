// Movement and saves use the raw aim. Only the displayed yaw and pitch ease.
const responseTime = 0.027
const stopTime = 5 * responseTime
const maxOffset = 0.015

function axis(angle) {
  return { angle, offset: 0, remaining: 0 }
}

export function neutralLook({ yaw, pitch }) {
  return { pan: axis(yaw), tilt: axis(pitch) }
}

function follow(a, angle, dt, weight, response) {
  const delta = angle - a.angle
  a.angle = angle
  if (delta) {
    // At constant input the view accelerates towards the mouse speed. Limit
    // how much of a reverse input can be spent catching up to the old target.
    const change = (a.offset + delta * weight) * response
    const reversing = a.offset * delta > 0
    a.offset -= reversing && Math.abs(change) > Math.abs(delta) * 0.6 ? delta * 0.6 : change
    a.remaining = stopTime
  } else if (a.remaining) {
    // Match the filter's initial release speed, then reach zero speed and the
    // exact input angle at a fixed deadline, including on uneven frames.
    const left = Math.max(0, a.remaining - dt)
    a.offset = left ? a.offset * (left / a.remaining) ** 5 : 0
    a.remaining = left
  }
}

// Integrate once per frame before rendering either the scene or its reflection.
export function updateLook(p, dt, strength) {
  const { pan, tilt } = p.look
  if (!(dt > 0)) return
  if (!strength) {
    pan.angle = p.yaw
    tilt.angle = p.pitch
    pan.offset = tilt.offset = pan.remaining = tilt.remaining = 0
    return
  }

  // Share one gain between axes so a diagonal gesture stays straight. Gently
  // bound the angle reserved for smoothing so fast flicks stay responsive.
  const distance = Math.hypot(p.yaw - pan.angle, p.pitch - tilt.angle)
  const speed = distance / dt
  const reserve = maxOffset * Math.tanh((speed * responseTime * 0.84) / maxOffset)
  const weight = distance ? (strength * reserve) / distance : 0
  const response = -Math.expm1(-dt / responseTime)
  follow(pan, p.yaw, dt, weight, response)
  follow(tilt, p.pitch, dt, weight, response)
}
