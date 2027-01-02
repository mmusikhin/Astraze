import test from 'node:test'
import assert from 'node:assert/strict'
import { neutralLook, updateLook } from '../src/look.js'
import { checkpoint, spawn, tick } from '../src/play.js'
import { makeWorld } from '../src/world.js'

function move(p, yaw, pitch, dt, amount = 1) {
  p.yaw += yaw
  p.pitch += pitch
  updateLook(p, dt, amount)
  return p.look
}

const w = makeWorld(0)

test('Look responds in the same frame and settles on the exact input angle', () => {
  for (const fps of [30, 60, 90, 144, 240]) {
    const p = spawn(w)
    const dt = 1 / fps
    const l = move(p, -0.02, 0.008, dt)
    assert.ok(l.pan.offset > 0 && l.pan.offset < 0.02)
    assert.ok(l.tilt.offset < 0 && l.tilt.offset > -0.008)
    assert.ok(Math.abs(l.pan.offset * 0.4 + l.tilt.offset) < 1e-10)
    const save = checkpoint(w, p)
    assert.equal(save.yaw, -0.02)
    assert.equal(save.pitch, -0.054 + 0.008)
    assert.deepEqual(spawn(w, save).look, neutralLook(p))
    for (let i = 0; i < fps; i++) move(p, 0, 0, dt)
    assert.deepEqual(p.look, neutralLook(p))
    assert.deepEqual(checkpoint(w, p), save)
  }
})

test('Constant input eases in on both axes with a visible response in the first frame', () => {
  for (const fps of [30, 60, 120, 144, 240]) {
    const p = spawn(w)
    const dt = 1 / fps
    const speeds = []
    let yaw = p.yaw,
      pitch = p.pitch
    for (let i = 0; i < Math.ceil(0.135 * fps); i++) {
      const { pan, tilt } = move(p, dt * 0.8, -dt * 0.4, dt)
      const dx = p.yaw + pan.offset - yaw
      const dy = p.pitch + tilt.offset - pitch
      assert.ok(Math.abs(dx * 0.5 + dy) < 1e-10)
      speeds.push(dx / (dt * 0.8))
      yaw += dx
      pitch += dy
    }
    assert.ok(speeds[0] > 0 && speeds[0] < 0.27)
    for (let i = 1; i < speeds.length; i++) assert.ok(speeds[i] > speeds[i - 1] && speeds[i] <= 1)
    assert.ok(speeds.at(-1) > 0.99)
  }
})

test('A constant pan, reversal and stop match at 30, 60 and 144 Hz', () => {
  function sweep(fps) {
    const p = spawn(w)
    const poses = []
    for (const speed of [1.5, -2, 0]) {
      for (let i = 0; i < fps / 6; i++) move(p, speed / fps, speed / (2 * fps), 1 / fps)
      const { pan, tilt } = p.look
      poses.push([pan.offset, tilt.offset])
    }
    return poses
  }
  const ref = sweep(60)
  assert.ok(ref[0][0] < 0 && ref[1][0] > 0)
  assert.deepEqual(ref[2], [0, 0])
  for (const fps of [30, 144]) {
    sweep(fps)
      .flat()
      .forEach((value, i) => assert.ok(Math.abs(value - ref.flat()[i]) < 1e-10))
  }
})

test('After release the view keeps turning briefly, slows down and stops exactly on target', () => {
  for (const fps of [30, 60, 120, 144, 240]) {
    const p = spawn(w)
    const dt = 1 / fps
    for (let i = 0; i < fps / 3; i++) move(p, -1.5 * dt, 0.6 * dt, dt)
    const start = p.look.pan.offset
    assert.ok(start / 1.5 > 0.03 && start / 1.5 < 0.05)
    const save = checkpoint(w, p)
    let tail = start,
      rise = -p.look.tilt.offset,
      previous = Infinity
    for (let i = 0; i < Math.ceil(0.135 * fps); i++) {
      const { pan, tilt } = move(p, 0, 0, dt)
      const travel = tail - pan.offset
      assert.ok(travel > 0 && travel < previous)
      assert.ok(pan.offset >= 0 && -tilt.offset >= 0 && -tilt.offset < rise)
      previous = travel
      tail = pan.offset
      rise = -tilt.offset
    }
    assert.ok(tail === 0 && rise === 0)
    assert.deepEqual(checkpoint(w, p), save)
  }
})

test('Wide, slow and fast sweeps build speed and coast down over the same time', () => {
  for (const fps of [30, 60, 120, 144, 240]) {
    const dt = 1 / fps
    for (const rate of [0.08, 1, 2.1, 4.2, 10.5]) {
      const p = spawn(w)
      const advance = (speed) => {
        const before = p.yaw + p.look.pan.offset
        move(p, speed * dt, 0, dt)
        return (p.yaw + p.look.pan.offset - before) / (rate * dt)
      }
      const frames = Math.ceil(0.135 * fps)
      const start = Array.from({ length: frames }, () => advance(rate))
      const stop = Array.from({ length: frames }, () => advance(0))
      assert.ok(start[0] > 0 && start[0] < 0.27 && stop[0] > 0.73)
      if (fps === 60) {
        assert.ok(start[0] < 0.16 && start[2] > 0.45 && start[2] < 0.65)
        assert.ok(start[4] > 0.8 && start[4] < 0.95)
      }
      for (let i = 0; i < frames; i++) {
        assert.ok(Math.abs(start[i] + stop[i] - 1) < 1e-10)
        if (i) assert.ok(start[i] > start[i - 1] && stop[i] < stop[i - 1])
      }
      assert.deepEqual(p.look, neutralLook(p))
    }
  }
})

test('Smoothing shortens with the slider, even on uneven frames', () => {
  let previous = 0
  for (const strength of [0, 0.25, 0.5, 0.75, 1]) {
    const p = spawn(w)
    move(p, 0.7, -0.5, 1 / 60, strength)
    const remaining = () => Math.hypot(p.look.pan.offset, p.look.tilt.offset)
    const initial = remaining()
    if (strength) assert.ok(initial > previous)
    else assert.equal(initial, 0)
    previous = initial
    let time = 0
    for (const dt of [0.008, 0.026, 0.016, 0.018, 0.034, 0.031, 0.015]) {
      const before = remaining()
      move(p, 0, 0, dt, strength)
      time += dt
      assert.ok(remaining() <= before)
      assert.equal(remaining() > 0, time < 0.135 * strength)
    }
    assert.deepEqual(p.look, neutralLook(p))
  }
})

test('Coalesced frames follow the same path through acceleration, reversal and release', () => {
  const a = spawn(w), b = spawn(w)
  for (const [seconds, rate] of [[0.008, 2], [0.041, 2], [0.015, 0], [0.064, -4], [0.066, 0], [0.072, 0]]) {
    move(a, seconds * rate, seconds * rate / 4, seconds)
    for (let i = 0; i < 7; i++) move(b, seconds * rate / 7, seconds * rate / 28, seconds / 7)
    assert.ok(Math.abs(a.look.pan.offset - b.look.pan.offset) < 1e-10)
    assert.ok(Math.abs(a.look.tilt.offset - b.look.tilt.offset) < 1e-10)
  }
  assert.deepEqual(a.look, neutralLook(a))
  assert.deepEqual(b.look, neutralLook(b))
})

test('Reversals brake on the first frame and turn once without a rebound', () => {
  for (const fps of [30, 60, 120, 144, 240]) {
    const p = spawn(w)
    const dt = 1 / fps
    for (let i = 0; i < fps / 3; i++) move(p, -1.5 * dt, 0, dt)
    const limit = p.yaw
    let view = p.yaw + p.look.pan.offset
    let reversed = false
    for (let i = 0; i < Math.ceil(0.2 * fps); i++) {
      move(p, 1.5 * dt, 0, dt)
      const next = p.yaw + p.look.pan.offset
      assert.ok(next >= limit)
      if (!i) assert.ok(next - view > -1.5 * dt)
      if (reversed) assert.ok(next >= view)
      if (next > view) reversed = true
      if (i * dt > 0.04) assert.ok(reversed)
      view = next
    }
    for (let i = 0; i < Math.ceil(0.14 * fps); i++) {
      move(p, 0, 0, dt)
      const next = p.yaw + p.look.pan.offset
      assert.ok(next >= view && next <= p.yaw)
      view = next
    }
    assert.equal(view, p.yaw)
  }
})

test('A quick correction brakes immediately and reaches the corrected target', () => {
  const a = spawn(w), b = spawn(w)
  for (let i = 0; i < 12; i++) {
    move(a, 0.024, 0, 1 / 60)
    move(b, 0.024, 0, 1 / 60)
  }
  move(a, -0.0021, 0, 1 / 60)
  move(b, 0, 0, 1 / 60)
  assert.ok(a.yaw + a.look.pan.offset < b.yaw + b.look.pan.offset)
  for (let i = 0; i < 10; i++) move(a, 0, 0, 1 / 60)
  assert.equal(a.look.pan.offset, 0)
  assert.equal(a.yaw, b.yaw - 0.0021)
})

test('Flicks never overshoot, zero is immediate and arrow turns leave travel unchanged', () => {
  for (const dt of [0.0001, 0.016, 0.1]) {
    const p = spawn(w)
    const l = move(p, -Math.PI, 1.47 - p.pitch, dt, 1)
    assert.ok(l.pan.offset > 0 && l.pan.offset < Math.PI)
    assert.ok(l.tilt.offset < 0 && p.pitch + l.tilt.offset > -0.054)
    move(p, 0, 0, dt, 0)
    assert.deepEqual(p.look, neutralLook(p))
  }
  const a = spawn(w),
    b = spawn(w)
  const keys = new Set(['KeyW', 'ArrowRight', 'ArrowUp'])
  for (let i = 0; i < 96; i++) {
    tick(w, a, keys, 1 / 60, 1)
    tick(w, b, keys, 1 / 60, 1)
    updateLook(a, 1 / 60, 1)
    updateLook(b, 1 / 60, 0)
    assert.deepEqual(checkpoint(w, a), checkpoint(w, b))
  }
  assert.equal(a.pitch, 1.47)
  assert.ok(Math.abs(a.look.tilt.offset) < 0.000001)
  assert.deepEqual(b.look, neutralLook(b))
})
