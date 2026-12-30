import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Scene } from 'three'
import { makeWorld } from '../src/world.js'
import { skyGeometry } from '../src/surface.js'
import { meadow } from '../src/plants.js'

test('Indoor sky is confined to the upper rims of real light wells', () => {
  for (const index of [0, 2, 4]) {
    const world = makeWorld(index)
    const lights = world.lights.filter((l) => l.kind === 'well').length
    const apertures = Object.values(world.rooms).filter((r) => r.aperture).length
    const sky = skyGeometry(world)
    const p = sky.attributes.position
    assert.ok(lights + apertures > 0)
    assert.equal(p.count, 6 * (lights + apertures))
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i)
      assert.ok(y > world.f.height)
      // Each corner coincides with the top of an actual shaft wall.
      assert.ok(
        world.faces.some((face) => face.p.some(([u, v, w]) => Math.hypot(u - x, v - y, w - z) < 0.00001)),
      )
    }
    sky.dispose()
  }
})

test('Meadow instances share full geometry and keep their roots through culling', async () => {
  for (const level of [3, 4, 5]) {
    const w = makeWorld(level)
    const scene = new Scene()
    const u = { rootShadeMap: { value: null } }
    const select = await meadow(scene, w, u, async () => {})
    const shade = u.rootShadeMap.value.image.data
    assert.ok(shade.some((v) => v > 64))
    const all = new Set(w.fields.map((field) => field.id))
    const always = { intersectsBox: () => true }
    select(all, always)
    const clusters = scene.children.filter((m) => m.count > 1)
    assert.ok(clusters.length >= w.fields.length * 3)
    const shared = new Set()
    const snapshots = clusters.map((m) => {
      const g = m.geometry
      const { position, rootUv } = g.attributes
      if (!shared.has(position)) {
        assert.ok(position.array.every(Number.isFinite))
        assert.ok(g.index.array.every((i) => i < position.count))
        shared.add(position)
      }
      assert.equal(rootUv.itemSize, 4)
      assert.ok(rootUv.count >= m.count)
      assert.ok(rootUv.array.every((t) => t >= 0 && t <= 1))
      assert.ok(m.instanceMatrix.array.every(Number.isFinite))
      return m.instanceMatrix.array.slice()
    })
    assert.equal(shared.size, 4)
    select(new Set(), always)
    assert.ok(clusters.every((m) => !m.visible))
    select(all, always)
    clusters.forEach((m, i) => {
      assert.ok(m.visible)
      assert.deepEqual(m.instanceMatrix.array, snapshots[i])
    })
    u.rootShadeMap.value.dispose()
  }
})
