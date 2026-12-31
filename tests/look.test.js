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
    assert.ok(l.pan.offset > 0 && l.pan.offset <= 0.02 * 0.16)
    assert.ok(l.tilt.offset < 0 && l.tilt.offset >= -0.008 * 0.16)
    assert.ok(l.bank < 0 && l.side < 0 && l.lift > 0)
    const save = checkpoint(w, p)
    assert.equal(save.yaw, -0.02)
    assert.equal(save.pitch, -0.054 + 0.008)
    assert.deepEqual(spawn(w, save).look, neutralLook(p))
    for (let i = 0; i < fps; i++) move(p, 0, 0, dt)
    assert.deepEqual(p.look, neutralLook(p))
    assert.deepEqual(checkpoint(w, p), save)
  }
})

test('A constant pan, reversal and stop match at 30, 60 and 144 Hz', () => {
  function sweep(fps) {
    const p = spawn(w)
    const poses = []
    for (const speed of [1.5, -2, 0]) {
      for (let i = 0; i < fps / 6; i++) move(p, speed / fps, speed / (2 * fps), 1 / fps)
      const { pan, tilt, bank, side, lift } = p.look
      poses.push([pan.offset, tilt.offset, bank, side, lift])
    }
    return poses
  }
  const ref = sweep(60)
  assert.ok(ref[0][2] > 0 && ref[1][2] < 0)
  assert.ok(Math.abs(ref[2][0]) < 0.00001 && Math.abs(ref[2][2]) < 0.0003)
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
    assert.ok(start > 0.009 && start <= 0.01)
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
    assert.ok(Math.abs(initial - Math.SQRT2 * 0.01 * strength) < 1e-10)
    for (const dt of [0.008, 0.026, 0.016]) move(p, 0, 0, dt, strength)
    assert.ok(Math.abs(remaining() - initial * 0.25) < 0.001 * strength + 1e-10)
    move(p, 0, 0, 0.086, strength)
    assert.equal(remaining(), 0)
  }
})

test('A small reverse input changes direction immediately with a restrained lean', () => {
  for (const fps of [30, 60, 120, 144, 240]) {
    const p = spawn(w)
    const dt = 1 / fps
    for (let i = 0; i < fps / 3; i++) move(p, -1.5 * dt, 0, dt)
    // A normal pan should lean by about 0.3 degrees and travel about 8 mm.
    assert.ok(p.look.bank < -0.005 && p.look.bank > -0.006)
    assert.ok(p.look.side < -0.007 && p.look.side > -0.009)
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
    assert.ok(Math.abs(l.pan.offset) <= 0.01 && Math.abs(l.tilt.offset) <= 0.01)
    assert.ok(Math.abs(l.bank) < 0.0011 && Math.abs(l.lift) < 0.009)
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
