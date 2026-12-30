import { test } from 'node:test'
import assert from 'node:assert/strict'
import { floors, roomsFor, route, point } from '../src/layout.js'
import { makeWorld, pack } from '../src/world.js'
import { spawn, act, clear, target, tick, checkpoint, slide } from '../src/play.js'
import { readFileSync } from 'node:fs'

const move = new Set(['KeyW']),
  idle = new Set()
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
  test(f.name + ' supports every corridor and its full solution', () => {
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
    assert.equal(guard.z > w.bottom, index < 5)
    let room = f.start
    function go(id) {
      for (const cell of route(r, room, id)) walk(w, p, ...point(cell))
      room = id
    }
    if (index === 2) {
      const alternate = spawn(w)
      act(w, alternate, 1)
      assert.deepEqual(alternate.done, [false, true, false])
    }
    for (const goal of w.goals) {
      go(goal.id)
      assert.ok(!clear(w, p))
      const [x, z] = point(goal.id)
      walk(w, p, x + (goal.x - x) * 0.44, z + (goal.z - z) * 0.44)
      p.yaw = Math.atan2(p.x - goal.x, p.z - goal.z)
      for (let j = 0; j < 4 && !p.done[goal.i]; j++) {
        assert.equal(target(w, p)?.i, goal.i)
        act(w, p, goal.i)
      }
      assert.equal(target(w, p), null)
      assert.ok(p.done[goal.i])
      assert.deepEqual(spawn(w, JSON.parse(JSON.stringify(checkpoint(w, p)))).done, p.done)
      for (let j = 0; j < 75; j++) tick(w, p, idle, 1 / 60, 1)
    }
    assert.ok(clear(w, p))
    go(f.end)
    assert.ok(walk(w, p, w.ex, w.top - 1, true))
    console.log(
      f.name,
      Object.keys(r).length + ' rooms',
      Math.round(p.distance) + ' m',
      Math.round(p.elapsed) + ' s',
    )
  })
}
test('Walls block diagonal movement and unsupported use is ignored', () => {
  const w = makeWorld(0),
    p = spawn(w)
  assert.equal(target(w, p), null)
  assert.equal(act(w, p, -1), '')
  for (let i = 0; i < 2000; i++) tick(w, p, new Set(['KeyS', 'KeyA', 'ShiftLeft']), 1 / 60, 1)
  assert.ok(p.z < 41.6 && p.x > 16)
  assert.equal(p.roll !== 0, true)
})
