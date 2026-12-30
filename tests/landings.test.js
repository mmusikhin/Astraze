import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeWorld, STEP, N } from '../src/world.js'
import { S } from '../src/layout.js'
import { cross, spawn, tick, waterline, floorAt } from '../src/play.js'
import { roomIndex, visibleRooms } from '../src/visibility.js'

test('Culled batches keep shared indices and skip uploads for identical visibility', () => {
  const ranges = [
    { id: '00', start: 0, end: 3 },
    { id: '10', start: 3, end: 6 },
    { start: 6, end: 9 },
  ]
  for (const Type of [Uint16Array, Uint32Array]) {
    const original = Type.from([2, 0, 1, 3, 4, 5, 7, 8, 6])
    const { active, select } = roomIndex(ranges, original)
    assert.deepEqual(active, original)
    const ids = new Set(['10'])
    assert.equal(select(ids), 6)
    assert.deepEqual(active.slice(0, 6), original.slice(3))
    assert.equal(select(new Set(ids)), null)
    ids.clear()
    ids.add('00')
    assert.equal(select(ids), 6)
    assert.deepEqual(Array.from(active.slice(0, 6)), [2, 0, 1, 7, 8, 6])
    ids.add('10')
    assert.equal(select(ids), 9)
    assert.deepEqual(active, original)
  }
})

test('All stair landings map both ways at the same eye height above a dry tread', () => {
  const move = new Set(['KeyW'])
  for (let i = 0; i < 5; i++) {
    const a = makeWorld(i),
      b = makeWorld(i + 1),
      p = spawn(a)
    Object.assign(p, {
      x: a.ex + 0.34,
      z: a.landing + 0.042,
      ground: a.base + N * STEP,
      y: a.base + N * STEP + 1.59,
    })
    let event
    for (let i = 0; i < 40 && !event; i++) event = tick(a, p, move, 1 / 60, 0)
    assert.equal(event, 'exit')
    const q = { ...spawn(b), ...cross(a, b, p) }
    assert.ok(Math.abs(q.ground - floorAt(b, q)) < 0.001)
    assert.ok(q.ground >= b.f.water)
    assert.ok(Math.abs(q.y - q.ground - 1.59) < 0.001)
    for (const [k, v] of Object.entries(cross(b, a, q))) assert.ok(Math.abs(v - p[k]) < 1e-8)
    q.yaw = Math.PI
    event = null
    for (let i = 0; i < 40 && !event; i++) event = tick(b, q, move, 1 / 60, 0)
    assert.equal(event, 'back')
    assert.ok(cross(b, a, q).z > a.landing)
    assert.ok(visibleRooms(b, { x: b.entry.x, z: b.entry.z + 4 }).has(b.f.start))
  }
})

test('Old completed saves cannot drain the basins or reinstate gates', () => {
  for (const [index, depth] of [0.54, 0.38, 0.19].entries()) {
    const w = makeWorld(index)
    const p = spawn(w, { done: [true, true, true], turns: [4, 4, 4], open: 1, elapsed: 73 })
    assert.equal(p.elapsed, 73)
    assert.equal(waterline(w), depth)
    assert.ok(!('done' in p || 'open' in p || 'turns' in p))
  }
})

test('Each garden junction caps only the exposed sides of the common 28 cm corner', () => {
  const w = makeWorld(5)
  let i = w.join
  for (const { x, z, arms } of w.corners) {
    const cap = w.faces[i++]
    assert.equal(cap.n[1], 1)
    for (const [px, y, pz] of cap.p) {
      assert.equal(y, w.f.height)
      assert.ok(Math.abs(Math.abs(px - x) - 0.14) < 1e-6 && Math.abs(Math.abs(pz - z) - 0.14) < 1e-6)
    }
    for (let d = 0; d < 4; d++) {
      if (arms.has(d)) continue
      const side = w.faces[i++]
      for (const [px, , pz] of side.p)
        assert.ok(Math.abs((px - x) * side.n[0] + (pz - z) * side.n[2] - 0.14) < 1e-6)
    }
  }
  assert.equal(i, w.tail)
})

test('No tiny paired fins remain on open-air garden turns', () => {
  const w = makeWorld(5)
  for (const r of Object.values(w.rooms)) {
    for (const width of r.widths.filter(Boolean)) assert.ok(width === S || (S - width) * 0.5 >= 1)
  }
})

test('Culling never removes the occupied room, a neighbor, or a straight corridor', () => {
  for (let i = 0; i < 6; i++) {
    const w = makeWorld(i)
    for (const r of Object.values(w.rooms)) {
      const seen = visibleRooms(w, r)
      assert.ok(seen.has(r.id))
      for (let d = 0; d < 4; d++) {
        let id = r.links[d]
        while (id) {
          assert.ok(seen.has(id), r.id + ' should see ' + id)
          id = w.rooms[id].links[d]
        }
      }
    }
  }
})
