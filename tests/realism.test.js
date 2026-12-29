import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeWorld } from '../src/world.js'
import { directions, point, S } from '../src/layout.js'
import { spawn, slide, tick, floorAt, underfoot, checkpoint } from '../src/play.js'
import { drift, floatBody } from '../src/buoyancy.js'

test('Glazing only occurs on a supporting wall, never a passage or landing', () => {
  for (let i = 0; i < 6; i++) {
    const w = makeWorld(i)
    const windows = w.lights.filter((l) => l.kind === 'window')
    assert.equal(windows.length, i ? 0 : 2)
    for (const l of windows) {
      const id = '' + Math.round(l.c[0] / S) + Math.round(l.c[2] / S)
      assert.equal(w.rooms[id].links[1], undefined)
    }
    if (i >= 4) assert.ok(w.props.every((q) => !['beam', 'capital', 'skylight', 'bush'].includes(q.type)))
  }
})
test('Approaching every ladder stops before the rungs and saves remain safe', () => {
  for (const level of [0, 1]) {
    const w = makeWorld(level)
    const ladders = w.props.filter((q) => q.type === 'ladder')
    assert.ok(ladders.length > 0)
    for (const s of ladders) {
      const p = spawn(w),
        [dx, dz] = directions[s.d]
      p.x = s.x - 1.6 * dx
      p.z = s.z - 1.6 * dz
      for (let i = 0; i < 120; i++) slide(w, p, dx * 0.026, dz * 0.026)
      const distance = Math.hypot(s.x - p.x, s.z - p.z)
      assert.ok(Math.abs(distance - 1.08) < 0.001)
      const restored = spawn(w, { ...checkpoint(w, p), x: s.x - dx * 0.1, z: s.z - dz * 0.1 })
      assert.ok(Math.hypot(restored.x - s.x, restored.z - s.z) >= 1.079)
    }
  }
})
test('The third floor has wet and dry routes with gradual matching risers', () => {
  const w = makeWorld(2)
  const rooms = Object.values(w.rooms)
  assert.ok(rooms.some((r) => r.y === 0))
  assert.ok(rooms.filter((r) => r.y > w.f.water).length > rooms.length / 2)
  for (const s of w.ramps) {
    const heights = [],
      sounds = new Set()
    for (let j = -20; j <= 20; j++) {
      const p = { x: s.cx + j * 0.03 * s.dx, z: s.cz + j * 0.03 * s.dz }
      heights.push(floorAt(w, p))
      sounds.add(underfoot(w, p, w.f.water))
    }
    assert.equal(heights[0], 0)
    assert.equal(heights.at(-1), 0.32)
    assert.ok(heights.slice(1).every((h, i) => h >= heights[i] && h - heights[i] < 0.02))
    assert.deepEqual([...sounds], ['pool', 'stone'])
  }
  const changing = makeWorld(3)
  assert.deepEqual(
    new Set(Object.values(changing.rooms).map((room) => underfoot(changing, room, 0))),
    new Set(['stone', 'grass']),
  )
})
test('A direct swim ring impact remains bounded across refresh rates', () => {
  const w = makeWorld(1)
  const g = w.goals[0]
  const ends = []
  for (const fps of [20, 60, 144]) {
    const b = floatBody(g.x, g.z, 0.4),
      p = spawn(w)
    p.x = g.x
    p.dz = -2.7
    for (let i = 0; i < fps * 10; i++) {
      p.z = g.z + 1.57 - (2.7 * i) / fps
      const { x, z, turn } = b
      drift(b, w, p, i / fps, 1 / fps)
      assert.ok(Math.hypot(b.x - x, b.z - z) < 2 / fps)
      assert.ok(Math.abs(turn - b.turn) < 1 / fps)
      const [cx, cz] = point(g.id)
      assert.ok(Math.hypot(b.x - cx, b.z - cz) < 3.15)
    }
    ends.push(b.z)
  }
  assert.ok(Math.max(...ends) - Math.min(...ends) < 0.06)
})
test('Motion settles at rest and the zero setting keeps mouse aim steady', () => {
  const w = makeWorld(0),
    p = spawn(w)
  for (let i = 0; i < 52; i++) tick(w, p, new Set(['KeyW', 'KeyD']), 1 / 60, 1)
  for (let i = 0; i < 160; i++) tick(w, p, new Set(), 1 / 60, 1)
  for (const v of [p.sway, p.nod, p.roll]) assert.ok(Math.abs(v) < 0.00001)
  const q = spawn(w)
  for (let i = 0; i < 60; i++) tick(w, q, new Set(['KeyW']), 1 / 60, 0)
  assert.deepEqual([q.sway, q.nod, q.roll, q.y], [0, 0, 0, 1.59])
})
test('The final door allows walking into the garden before the ending triggers', () => {
  const w = makeWorld(5),
    p = spawn(w)
  p.x = w.ex
  p.z = w.bottom + 0.5
  const keys = new Set(['KeyW'])
  for (let i = 0; i < 180; i++) {
    const state = tick(w, p, keys, 1 / 60, 1)
    if (state === 'exit') {
      assert.ok(p.z < w.bottom - 3)
      return
    }
  }
  assert.fail('No exit')
})
