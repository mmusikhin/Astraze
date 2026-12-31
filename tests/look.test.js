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
    assert.ok(l.pan.offset > 0 && l.pan.offset <= 0.02 * 0.28)
    assert.ok(l.tilt.offset < 0 && l.tilt.offset >= -0.008 * 0.28)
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

test('Full smoothing gives a visible lean without slowing a change of direction', () => {
  for (const fps of [30, 60, 120, 144, 240]) {
    const p = spawn(w)
    const dt = 1 / fps
    for (let i = 0; i < fps / 3; i++) move(p, -1.5 * dt, 0, dt)
    // A normal pan should lean by about half a degree and travel about 13 mm.
    assert.ok(p.look.bank < -0.008 && p.look.bank > -0.01)
    assert.ok(p.look.side < -0.012 && p.look.side > -0.014)
    const before = p.yaw + p.look.pan.offset
    move(p, 1.5 * dt, 0, dt)
    assert.ok(p.yaw + p.look.pan.offset > before)
    for (let i = 0; i < Math.ceil(0.05 * fps); i++) move(p, 0, 0, dt)
    assert.ok(Math.abs(p.look.pan.offset) < 0.00027)
  }
})

test('Flicks stay bounded, zero is immediate and arrow turns leave travel unchanged', () => {
  const p = spawn(w)
  for (const dt of [0.0001, 0.016, 0.1]) {
    const l = move(p, -Math.PI, 1.47 - p.pitch, dt, 1)
    assert.ok(Math.abs(l.pan.offset) <= 0.006 && Math.abs(l.tilt.offset) <= 0.006)
    assert.ok(Math.abs(l.bank) < 0.002 && Math.abs(l.lift) < 0.015)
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
