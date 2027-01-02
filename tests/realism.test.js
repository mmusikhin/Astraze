import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeWorld, RUN, STEP } from '../src/world.js'
import { directions, point, S } from '../src/layout.js'
import { spawn, slide, tick, exitLight, floorAt, underfoot, checkpoint } from '../src/play.js'
import { drift, floatBody } from '../src/buoyancy.js'

test('The cistern is tiled up to its light wells and has no street windows', () => {
  const w = makeWorld(0)
  assert.ok(w.faces.every((q) => q.m === 0 || q.m === 1))
  assert.equal(w.lights.filter((l) => l.kind === 'well').length, 3)
  for (const l of w.lights) {
    assert.notEqual(l.kind, 'window')
    if (l.kind === 'well') assert.ok(l.c[1] > w.f.height + 1)
  }
  for (const id of ['36', '35', '34']) {
    const r = w.rooms[id]
    assert.ok(r.widths[0] > 4)
    assert.ok(w.faces.some((q) => q.corners && q.n[1] > 0.3 && Math.abs(q.p[0][2] - r.z + S / 2) < 0.15))
  }
  for (const i of [4, 5])
    assert.ok(makeWorld(i).props.every((q) => !['beam', 'capital', 'skylight', 'bush'].includes(q.type)))
})

test('The cistern steps match the tread geometry and rise above the water', () => {
  const w = makeWorld(0)
  assert.equal(w.ledges.length, 2)
  for (const s of w.ledges) {
    const p = { x: s.edge + RUN, z: s.z }
    assert.equal(underfoot(w, p, w.f.water), 'pool')
    for (let i = 1; i <= s.count; i++) {
      p.x = s.edge - (i - 0.5) * RUN
      assert.ok(Math.abs(floorAt(w, p) - STEP * i) < 1e-6)
    }
    assert.equal(underfoot(w, p, w.f.water), 'stone')
    p.z += s.length + 0.2
    assert.equal(floorAt(w, p), 0)
  }
})

test('There are only two eye drawings, with distinct designs on separate floors', () => {
  const seen = []
  for (let i = 0; i < 6; i++)
    for (const p of makeWorld(i).props) if (p.type === 'eye') seen.push([i, p.motif])
  assert.deepEqual(seen, [
    [0, 'eye'],
    [3, 'iris'],
  ])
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
    new Set(['grass']),
  )
})
test('Turf is continuous and the changing room ceilings match the plaster walls', () => {
  for (const index of [3, 4, 5]) {
    const w = makeWorld(index)
    assert.equal(w.fields.length, Object.keys(w.rooms).length)
    for (const field of w.fields) assert.equal(w.faces[field.floor].m, 4)
    if (index === 3)
      for (const q of w.faces.slice(0, w.join)) {
        if (q.n[1] === -1) assert.equal(q.m, 2)
      }
  }
})

test('Each lowered pool ceiling meets its adjacent walls and covers the opening', () => {
  for (const index of [0, 1]) {
    const w = makeWorld(index),
      rooms = Object.values(w.rooms)
    for (const [i, r] of rooms.entries()) {
      if (!['well', 'atrium'].includes(r.kind)) continue
      const limit = w.f.height - 0.7
      for (const q of w.faces.slice(r.floor, rooms[i + 1]?.floor ?? w.join)) {
        if (q.corners && q.n[1] < -0.1) assert.ok(q.p.every((v) => v[1] <= limit - 0.1299))
        if (q.n[1] !== 0) continue
        for (const [x, y, z] of q.p) {
          const d = Math.max(Math.abs(x - r.x), Math.abs(z - r.z))
          if (Math.abs(d - S * 0.5 + 0.14) < 1e-6) assert.ok(y <= limit + 0.00001)
        }
      }
    }
  }
})

test('The cistern return line is a single connected run', () => {
  const w = makeWorld(0),
    runs = w.props.filter((s) => s.type === 'pipe')
  assert.equal(runs.length, 1)
  const { cells, points } = runs[0]
  assert.deepEqual(points, cells.map(point))
  for (let i = 1; i < cells.length; i++) assert.ok(w.rooms[cells[i - 1]].links.includes(cells[i]))
})

test('A direct swim ring impact remains bounded across refresh rates', () => {
  const w = makeWorld(1)
  const g = w.props.find((s) => s.type === 'ring' && s.id === '16')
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
test('Stride motion follows the supporting foot and increases from wading to running', () => {
  function measure(world, sprint, motion, hz) {
    const p = spawn(world)
    const keys = new Set(sprint ? ['KeyW', 'ShiftLeft'] : ['KeyW'])
    const side = [], lift = [], nod = [], contacts = []
    for (let i = 0; i < 2 * hz; i++) {
      tick(world, p, keys, 1 / hz, motion, (surface) => contacts.push([surface, i]))
      if (i < hz * 0.4) continue
      side.push(p.sway)
      lift.push(p.y - p.ground)
      nod.push(p.nod)
      const foot = Math.floor(p.step)
      if (motion && Math.abs(p.step - foot - 0.5) < 0.07)
        assert.equal(Math.sign(p.sway), foot % 2 ? 1 : -1)
    }
    const span = (values) => Math.max(...values) - Math.min(...values)
    return { span: [span(side), span(lift), span(nod)], contacts, save: checkpoint(world, p) }
  }
  const pool = makeWorld(0), dry = makeWorld(4)
  for (const hz of [90, 120, 144, 240]) {
    for (const sprint of [false, true]) {
      const wet = measure(pool, sprint, 1, hz)
      const full = measure(dry, sprint, 1, hz)
      const half = measure(dry, sprint, 0.5, hz)
      const off = measure(dry, sprint, 0, hz)
      assert.deepEqual(full.save, off.save)
      assert.deepEqual(full.contacts, off.contacts)
      assert.deepEqual(off.span, [0, 0, 0])
      for (let i = 0; i < 3; i++) {
        assert.ok(wet.span[i] < full.span[i])
        assert.ok(Math.abs(half.span[i] * 2 - full.span[i]) < 1e-8)
      }
      const [side, height, pitch] = wet.span
      assert.ok(sprint ? side > 0.09 && height > 0.085 : side > 0.05 && height > 0.045)
      assert.ok(pitch > (sprint ? 0.014 : 0.009))
      assert.ok(full.span[0] < 0.14 && full.span[1] < 0.13 && full.span[2] < 0.025)
    }
  }
})

test('Disabling gait during a sprint clears the whole pose on the next tick', () => {
  const w = makeWorld(0), p = spawn(w)
  const keys = new Set(['KeyW', 'ShiftLeft'])
  for (let i = 0; i < 90; i++) tick(w, p, keys, 1 / 120, 1)
  tick(w, p, keys, 1 / 120, 0)
  assert.deepEqual([p.bob, p.sway, p.nod, p.y, p.sprintLens], [0, 0, 0, 1.59, 0])
})

test('Motion settles at rest and the zero setting keeps mouse aim steady', () => {
  const w = makeWorld(0),
    p = spawn(w)
  const sprint = new Set(['KeyW', 'ShiftLeft'])
  for (let i = 0; i < 52; i++) tick(w, p, sprint, 1 / 60, 1)
  assert.ok(p.sprintLens > 0.9 && p.sprintLens <= 1 && p.bob > 0.8)
  for (let i = 0; i < 160; i++) tick(w, p, new Set(), 1 / 60, 1)
  for (const v of [p.sway, p.nod, p.sprintLens]) assert.ok(Math.abs(v) < 0.00001)
  const q = spawn(w)
  for (let i = 0; i < 60; i++) tick(w, q, sprint, 1 / 60, 0)
  assert.deepEqual([q.sway, q.nod, q.y, q.sprintLens], [0, 0, 1.59, 0])
})
test('The final passage is enclosed, can be retraced and ends deep inside the light', () => {
  const w = makeWorld(5),
    p = spawn(w)
  assert.ok(w.fields.every((q) => !q.tree && q.z >= 0))
  assert.ok(w.bottom - w.top > 10)
  assert.ok(w.faces.slice(w.tail).every((q) => q.m === 2))
  assert.deepEqual(
    w.lights.map((l) => l.kind),
    ['end'],
  )
  const old = spawn(w, { x: w.ex + 4, z: w.bottom - 4.9 })
  assert.ok(Math.abs(old.x - w.ex) < 1 && exitLight(w, old) > 0)
  assert.ok(w.faces.some((q) => q.n[1] === -1 && q.p.every((v) => v[2] <= w.bottom + 1e-6)))
  p.x = w.ex
  p.z = w.bottom + 0.5
  const keys = new Set(['KeyW'])
  for (let i = 0; i < 180; i++) assert.equal(tick(w, p, keys, 1 / 60, 1), undefined)
  assert.equal(underfoot(w, p, 0), 'stone')
  assert.ok(exitLight(w, p) > 0.1 && exitLight(w, p) < 0.45)
  for (let i = 0; i < 100; i++) slide(w, p, 0.03, 0)
  assert.ok(p.x - w.ex < 1.2)
  const restored = spawn(w, checkpoint(w, p))
  for (let i = 0; i < 190; i++) tick(w, restored, new Set(['KeyS']), 1 / 60, 1)
  assert.ok(restored.z > w.bottom)
  assert.equal(exitLight(w, restored), 0)
  for (let i = 0; i < 380; i++) {
    if (tick(w, p, keys, 1 / 60, 1) === 'exit') {
      assert.equal(exitLight(w, p), 1)
      assert.ok(p.z <= w.top && p.z > w.top - 0.05)
      return
    }
  }
  assert.fail('No exit')
})
