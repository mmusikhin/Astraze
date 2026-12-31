import { test } from 'node:test'
import assert from 'node:assert/strict'
import { floors, roomsFor, route, point } from '../src/layout.js'
import { makeWorld, pack } from '../src/world.js'
import { spawn, tick, checkpoint, slide } from '../src/play.js'
import { readFileSync } from 'node:fs'

const move = new Set(['KeyW'])
function walk(w, p, x, z, finish = false) {
  for (let i = 0; i < 620; i++) {
    const dx = x - p.x,
      dz = z - p.z
    if (Math.hypot(dx, dz) < 0.14) break
    p.yaw = Math.atan2(-dx, -dz)
    if (tick(w, p, move, 1 / 60, 1) === 'exit') return true
  }
  assert.ok(
    !finish && Math.hypot(x - p.x, z - p.z) < 0.2,
    'Blocked near ' + [p.x, p.z] + ' on the way to ' + [x, z],
  )
  return false
}
for (const [index, f] of floors.entries()) {
  test(f.name + ' allows every corridor and a walk to the exit from a fresh start', () => {
    const w = makeWorld(index),
      r = roomsFor(f),
      p = spawn(w)
    const dimensions = pack(w.faces)
    const img = readFileSync('public/light/' + index + '.png')
    assert.deepEqual([img.readUInt32BE(16), img.readUInt32BE(20)], dimensions)
    const probe = readFileSync('public/light/probe' + index + '.png')
    assert.deepEqual([probe.readUInt32BE(16), probe.readUInt32BE(20)], [7 * 96, 7 * 48])
    for (const room of Object.values(r)) {
      assert.ok(route(r, f.start, room.id))
      room.links.forEach((to, d) => {
        assert.equal(w.rooms[room.id].widths[d], w.rooms[to].widths[(d + 2) % 4])
      })
      for (const to of room.links.filter(Boolean)) {
        const scout = spawn(w)
        scout.x = room.x
        scout.z = room.z
        walk(w, scout, ...point(to))
      }
    }
    const guard = spawn(w)
    guard.x = w.ex
    guard.z = w.bottom + 1
    for (let i = 0; i < 220; i++) slide(w, guard, 0, -0.013)
    assert.ok(guard.z < w.bottom)
    assert.ok(!w.blocks.some((b) => b.gate))
    const path = route(r, f.start, f.end)
    const signs = w.props.filter((s) => s.type === 'arrow')
    assert.equal(signs.length, [2, 2, 1, 1, 0, 0][index])
    for (const sign of signs) {
      const at = path.indexOf(sign.id)
      assert.ok(at >= 0, 'direction sign on the route')
      assert.equal(sign.next, path[at + 1])
      const side = (sign.d + (sign.right ? 1 : 3)) % 4
      assert.equal(r[sign.id].links[side], sign.next)
    }
    const save = checkpoint(w, p)
    assert.ok(!('done' in save || 'turns' in save))
    for (const id of path) walk(w, p, ...point(id))
    assert.ok(walk(w, p, w.ex, w.top - 1, true))
    console.log(
      f.name,
      Object.keys(r).length + ' rooms',
      Math.round(p.distance) + ' m',
      Math.round(p.elapsed) + ' s',
    )
  })
}
test('Walls block diagonal movement', () => {
  const w = makeWorld(0),
    p = spawn(w)
  for (let i = 0; i < 2000; i++) tick(w, p, new Set(['KeyS', 'KeyA', 'ShiftLeft']), 1 / 60, 1)
  assert.ok(p.z < 41.6 && p.x > 16)
  const { x, z } = p
  tick(w, p, new Set(['KeyS', 'KeyA', 'ShiftLeft']), 1 / 60, 1)
  assert.ok(Math.hypot(p.x - x, p.z - z) < 1e-8)
})
