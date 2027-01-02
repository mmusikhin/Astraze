// Only the view follows the mouse gradually. Travel and saves use the raw angles.
const maxWindow = 0.135

function axis(angle) {
  return { angle, offset: 0, remaining: 0 }
}

export function neutralLook({ yaw, pitch }) {
  return { pan: axis(yaw), tilt: axis(pitch), samples: [] }
}

// Spread each input over time with the unit-area velocity curve
// 2(1 + 2t)(1 - t)^2. Its remaining fraction is (1 - t)^3(1 + t).
// Integrate that fraction over the actual interval between frames so that
// one long frame and two shorter ones give the same view at constant speed.
function area(t) {
  if (t >= 1) return 0
  return (1 - t) ** 4 * (0.3 + 0.2 * t)
}

export function updateLook(p, dt, strength) {
  if (!(dt > 0)) return
  const { pan, tilt, samples } = p.look
  const dx = p.yaw - pan.angle
  const dy = p.pitch - tilt.angle
  pan.angle = p.yaw
  tilt.angle = p.pitch
  pan.offset = tilt.offset = pan.remaining = tilt.remaining = 0
  const duration = maxWindow * strength
  if (!(duration > 0)) {
    samples.length = 0
    return
  }

  // Reuse expired samples on sustained turns. At 60 Hz a full sweep needs
  // only nine entries, shared by yaw and pitch so diagonals stay straight.
  let free
  while (samples.length && samples[0].age + dt >= duration) free = samples.shift()
  for (const sample of samples) sample.age += dt
  if (dx || dy) {
    const sample = free || {}
    sample.x = dx
    sample.y = dy
    sample.age = 0
    sample.span = dt
    samples.push(sample)
  }
  for (const { x, y, age, span } of samples) {
    const weight = (duration / span) * (area(age / duration) - area((age + span) / duration))
    pan.offset -= x * weight
    tilt.offset -= y * weight
    if (x) pan.remaining = duration - age
    if (y) tilt.remaining = duration - age
  }
}
