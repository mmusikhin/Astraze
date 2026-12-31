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
    assert.ok(speeds[0] > 0.2 && speeds[0] < 0.75)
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
    assert.ok(start > 0.012 && start <= 0.015)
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

test('The small residual turn scales with smoothing and stops on uneven frames', () => {
  for (const strength of [0, 0.25, 0.5, 1]) {
    const p = spawn(w)
    move(p, 0.7, -0.5, 1 / 60, strength)
    const remaining = () => Math.hypot(p.look.pan.offset, p.look.tilt.offset)
    const initial = remaining()
    const afterOneFrame = 0.015 * (1 - Math.exp(-1 / (60 * 0.027)))
    assert.ok(Math.abs(initial - afterOneFrame * strength) < 1e-10)
    for (const dt of [0.008, 0.026, 0.016]) move(p, 0, 0, dt, strength)
    assert.ok(Math.abs(remaining() - initial * (85 / 135) ** 5) < 1e-10)
    move(p, 0, 0, 0.086, strength)
    assert.equal(remaining(), 0)
  }
})

test('A small reverse input changes direction immediately', () => {
  for (const fps of [30, 60, 120, 144, 240]) {
    const p = spawn(w)
    const dt = 1 / fps
    for (let i = 0; i < fps / 3; i++) move(p, -1.5 * dt, 0, dt)
    const before = p.yaw + p.look.pan.offset
    move(p, 0.0021, 0, dt)
    assert.ok(p.yaw + p.look.pan.offset > before)
    for (let i = 0; i < Math.ceil(0.14 * fps); i++) move(p, 0, 0, dt)
    assert.equal(p.look.pan.offset, 0)
  }
})

test('Flicks stay bounded, zero is immediate and arrow turns leave travel unchanged', () => {
  const p = spawn(w)
  for (const dt of [0.0001, 0.016, 0.1]) {
    const l = move(p, -Math.PI, 1.47 - p.pitch, dt, 1)
    assert.ok(Math.hypot(l.pan.offset, l.tilt.offset) <= 0.01500001)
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
