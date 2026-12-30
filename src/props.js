import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { hardware } from './finish.js'
import { clipBatch } from './surface.js'
import { scribble } from './ink.js'
import { decal } from './prints.js'
import { drift, floatBody } from './buoyancy.js'
import { random } from './layout.js'
import { RUN, STEP, N } from './world.js'

const brass = 0xd6994e,
  steel = 0x9ca6a6,
  enamel = 0x354549,
  red = 0x9e2b1d
const half = Math.PI * 0.5,
  tau = Math.PI * 2
const bronze = 0x875b2b,
  copper = 0x854d34,
  rubber = 0x252828

export async function decorate(scene, w, uniforms, budget) {
  const { index, f, lights, ex, bottom } = w,
    rng = random(992 + index)
  const flat = new T.Group(),
    moving = new T.Group(),
    dynamic = [],
    local = [],
    clipped = [],
    decals = new Map()
  scene.add(moving)
  const hemi = new T.HemisphereLight(
    index < 2 ? 0xc1f1ff : 0xfff6e8,
    0x597774,
    index < 1 ? 1.18 : index < 3 ? 1.82 : 2.1,
  )
  const sun = new T.DirectionalLight(0xffeccd, index < 2 ? 1.16 : 2.21)
  sun.position.set(6, 9, 3)
  scene.add(hemi, sun)
  const base = hardware(uniforms)
  const lit = new T.MeshBasicMaterial({ vertexColors: true })
  const boxGeo = new T.BoxGeometry(),
    sphereGeo = new T.SphereGeometry(1, 32, 20),
    cylGeo = new T.CylinderGeometry(1, 1, 1, 32)
  const yAxis = new T.Vector3(0, 1, 0)
  function group(parent, x, y, z, yaw = 0) {
    const g = new T.Group()
    g.position.set(x, y, z)
    g.rotation.y = yaw
    parent.add(g)
    return g
  }
  function part(parent, geo, x, y, z, color, glow = false) {
    const o = new T.Mesh(geo, glow ? lit : base)
    o.position.set(x, y, z)
    o.userData.tint = new T.Color(color)
    o.userData.alloy = color === steel ? 1 : color === brass || color === bronze ? 2 : 0
    parent.add(o)
    return o
  }
  function box(g, x, y, z, a, b, c, color, glow) {
    const o = part(g, boxGeo, x, y, z, color, glow)
    o.scale.set(a, b, c)
    return o
  }
  const bevels = new Map()
  function bevel(g, x, y, z, a, b, c, r, color) {
    const id = [a, b, c, r].join()
    if (!bevels.has(id)) bevels.set(id, new RoundedBoxGeometry(a, b, c, 1, r))
    return part(g, bevels.get(id), x, y, z, color)
  }
  function tube(g, points, r, color, closed = false) {
    const curve = new T.CatmullRomCurve3(
      points.map((v) => new T.Vector3(...v)),
      closed,
    )
    return part(g, new T.TubeGeometry(curve, Math.max(18, points.length * 5), r, 20, closed), 0, 0, 0, color)
  }
  function anchor(g, x, y, z = -0.03, r = 0.061) {
    rod(g, [x, y, z - 0.012], [x, y, z + 0.016], r, steel)
    rod(g, [x, y, z + 0.016], [x, y, z + 0.034], r * 0.7, enamel)
    for (const s of [-1, 1])
      rod(g, [x + s * r * 0.69, y, z + 0.016], [x + s * r * 0.69, y, z + 0.024], r * 0.122, 0x535756)
  }
  function rod(g, a, b, r, color) {
    const t = new T.Vector3(...a),
      d = new T.Vector3(...b).sub(t),
      center = t.addScaledVector(d, 0.5)
    const o = part(g, cylGeo, ...center.toArray(), color)
    o.scale.set(r, d.length(), r)
    o.quaternion.setFromUnitVectors(yAxis, d.normalize())
    return o
  }
  function torus(g, x, y, z, r, width, color) {
    return part(g, new T.TorusGeometry(r, width, 18, 64), x, y, z, color)
  }
  function label(g, x, y, z, width, height, text, style = 'blue') {
    const k = style + text
    if (!decals.has(k))
      decals.set(
        k,
        new T.MeshBasicMaterial({ map: decal(text, style), color: index === 0 ? 0xc6ceca : 0xffffff }),
      )
    const plane = new T.Mesh(new T.PlaneGeometry(width, height), decals.get(k))
    plane.position.set(x, y, z)
    g.add(plane)
    return plane
  }
  // Bake transforms and colours together. Separate moving subassemblies stay independent.
  async function batch(g) {
    g.updateWorldMatrix(true, true)
    const inv = g.matrixWorld.clone().invert(),
      bins = new Map()
    const parts = []
    g.traverse((o) => {
      if (o.isMesh) parts.push(o)
    })
    let processed = 0
    for (const o of parts) {
      if (++processed % 48 === 0) await budget()
      const geo = o.geometry.clone()
      if (!geo.index) geo.setIndex(Array.from({ length: geo.attributes.position.count }, (_, i) => i))
      geo.applyMatrix4(new T.Matrix4().multiplyMatrices(inv, o.matrixWorld))
      if (o.userData.tint) {
        const c = new Float32Array(geo.attributes.position.count * 3)
        for (let i = 0; i < c.length; i += 3) o.userData.tint.toArray(c, i)
        geo.setAttribute('color', new T.BufferAttribute(c, 3))
        if (o.material === base) {
          const { x, z } = o.getWorldPosition(new T.Vector3())
          const room = w.rooms['' + Math.round(x / 6.4) + Math.round(z / 6.4)] || w.rooms[f.end]
          const q = w.faces[room.floor],
            atlas = uniforms.baked.value.image
          const v = new T.Vector3(
            (q.x + q.w * 0.5) / atlas.width,
            (q.y + q.h * 0.5) / atlas.height,
            o.userData.alloy,
          )
          const channel = new Float32Array(c.length)
          for (let j = 0; j < c.length; j += 3) v.toArray(channel, j)
          geo.setAttribute('finish', new T.BufferAttribute(channel, 3))
        }
      }
      if (g === flat) {
        const { x, z } = o.getWorldPosition(new T.Vector3())
        const id = '' + Math.round(x / 6.4) + Math.round(z / 6.4)
        geo.userData.room = z < -3.2 ? f.end : w.rooms[id]?.id
      }
      if (!bins.has(o.material)) bins.set(o.material, [])
      bins.get(o.material).push(geo)
    }
    g.clear()
    for (const [mat, list] of bins) {
      await budget()
      const o = new T.Mesh(mergeGeometries(list), mat)
      if (g === flat) {
        const ranges = []
        let at = 0
        for (const geometry of list) {
          const id = geometry.userData.room
          const end = at + geometry.index.count
          if (ranges.length && ranges.at(-1).id === id) ranges.at(-1).end = end
          else ranges.push({ id, start: at, end })
          at = end
        }
        clipped.push(clipBatch(o.geometry, ranges))
      }
      g.add(o)
      for (const geo of list) geo.dispose()
    }
  }
  let faulty = 0
  for (const light of lights) {
    const [x, y, z] = light.c
    const g = group(flat, x, y, z)
    if (light.kind !== 'end') g.rotation.x = half
    const a = 2 * Math.hypot(...light.u),
      b = 2 * Math.hypot(...light.v)
    if (light.kind === 'end' || light.kind === 'well') {
      box(
        g,
        0,
        0,
        0,
        a + 0.02,
        b + 0.02,
        0.01,
        new T.Color(...light.tint).multiplyScalar(light.kind === 'end' ? 16 : 8),
        true,
      )
      continue
    }
    box(g, 0, 0, -0.045, a + 0.11, b + 0.11, 0.084, 0x687172)
    const gain = light.kind === 'strip' ? 1.1 : 3.85
    const lightColor = new T.Color(...light.tint).multiplyScalar(gain)
    if (!light.flicker) box(g, 0, 0, 0.002, a, b, 0.023, lightColor, true)
    else {
      const o = new T.Mesh(boxGeo, new T.MeshBasicMaterial())
      o.scale.set(a, 0.023, b)
      o.position.set(x, y, z)
      moving.add(o)
      const room = '' + Math.round(x / 6.4) + Math.round(z / 6.4)
      const id = faulty++,
        impulse = uniforms.fault.value[id]
      dynamic.push((p, t, dt, visible) => {
        o.visible = visible.has(room)
        // Local time drives each ballast even when the camera is stationary.
        const phase = (t + id * 3.13) % (7.81 + id * 0.53)
        const pulse = (start, end) =>
          T.MathUtils.smoothstep(phase, start, start + 0.065) *
          (1 - T.MathUtils.smoothstep(phase, end, end + 0.13))
        const sag =
          0.76 * pulse(1.15, 1.29) +
          pulse(1.68, 2.52 + id * 0.045) +
          0.79 * pulse(2.94 + id * 0.045, 3.06 + id * 0.045)
        o.material.color.copy(lightColor).multiplyScalar(1 - 0.991 * sag)
        impulse.y = 0.915 * sag
      })
    }
  }
  async function floatRing(x, z, goal) {
    const g = group(moving, x, f.water + 0.03, z)
    const afloat = floatBody(x, z, goal ? goal.dir : rng() * tau)
    const r = 0.356,
      tubeRadius = 0.112
    const fabric = goal ? 0xca4227 : index === 1 ? 0x2d6576 : 0x9e593c
    const band = (start, arc, radius, color) => {
      const partGeo = new T.TorusGeometry(r, radius, 32, Math.ceil((128 * arc) / tau), arc)
      const band = part(g, partGeo, 0, 0, 0, color)
      band.rotation.set(half, 0, start)
    }
    band(0, tau, tubeRadius, fabric)
    const rope = []
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * tau,
        u = Math.sin(a * 2) ** 2,
        rad = 0.469 + u * 0.059
      rope.push([Math.cos(a) * rad, 0.016 - 0.026 * u, Math.sin(a) * rad])
    }
    tube(g, rope, 0.009, 0xd4bea0, true)
    for (let j = 0; j < 4; j++) {
      const a = j * half
      band(a - 0.184, 0.368, 0.115, 0xe3dcca)
      for (const s of [-1, 1]) {
        band(a + s * 0.172 - 0.009, 0.018, 0.116, 0xaaa799)
        band(a + s * 0.139 - 0.006, 0.012, 0.1165, 0xf6f1dc)
      }
      const belt = group(g, Math.cos(a) * 0.465, 0.011, Math.sin(a) * 0.465, -a)
      bevel(belt, 0, 0, 0, 0.042, 0.076, 0.064, 0.012, fabric)
      rod(belt, [0.02, 0, 0], [0.025, 0, 0], 0.011, steel)
    }
    const tag = group(g, -0.356, 0.116, 0, half)
    const stamp = label(tag, 0, 0, 0, 0.133, 0.05, goal ? 'LIFE  08' : 'RESCUE', 'fabric')
    stamp.rotation.x = -half
    // The cork float is held by two canvas loops. Its dark face silhouettes the blade.
    if (goal) {
      bevel(g, 0, 0.112, 0.356, 0.303, 0.035, 0.126, 0.012, 0x855536)
      bevel(g, 0, 0.133, 0.356, 0.292, 0.012, 0.12, 0.005, 0x142023)
      for (const s of [-1, 1]) {
        const theta = half - s * 0.33
        band(theta - 0.038, 0.076, 0.114, 0x483529)
        bevel(g, s * 0.118, 0.113, 0.356, 0.022, 0.038, 0.101, 0.004, 0x53432f)
        for (const z of [0.277, 0.435]) {
          // Snap the outer end of the tie to the annular band, without a loose tail.
          const radius = z > 0.36 ? 0.448 : 0.269
          tube(
            g,
            [
              [s * 0.118, 0.13, 0.356],
              [s * 0.115, 0.124, (z + 0.356) * 0.5],
              [s * z * 0.34, 0.089, z * 0.966],
              [s * radius * 0.324, 0.069, radius * 0.946],
            ],
            0.009,
            0x4f3d2c,
          )
        }
        rod(g, [s * 0.12, 0.127, 0.354], [s * 0.12, 0.135, 0.354], 0.0058, steel)
      }
    }
    let key
    if (goal) {
      // Sample the same baked light as the float before combining its moving parts.
      key = group(moving, x, f.water + 0.03, z)
      const k = group(key, -0.05, 0.143, 0.353)
      k.rotation.set(-half, 0, -0.097)
      // Flat brass pin-tumbler blank with a punched bow, shoulder, bitting and milled ward.
      const shape = new T.Shape()
      const outline = [
        [-43, -18],
        [-28, -36],
        [12, -36],
        [32, -19],
        [37, -19],
        [37, -13],
        [45, -13],
        [51, -6],
        [59, -14],
        [68, -14],
        [76, -3],
        [86, -12],
        [92, -12],
        [103, -5],
        [109, -12],
        [119, -12],
        [131, -4],
        [135, 4],
        [126, 11],
        [39, 11],
        [39, 20],
        [30, 20],
        [12, 36],
        [-28, 36],
        [-43, 18],
      ]
      shape.moveTo(-0.043, -0.018)
      for (const [x, y] of outline) shape.lineTo(x * 0.001, y * 0.001)
      shape.closePath()
      const hole = new T.Path()
      hole.absellipse(-0.023, 0, 0.009, 0.017, 0, tau, false)
      shape.holes.push(hole)
      part(
        k,
        new T.ExtrudeGeometry(shape, {
          depth: 0.006,
          bevelThickness: 0.001,
          bevelSize: 0.001,
          bevelSegments: 3,
          curveSegments: 26,
        }),
        0,
        0,
        0,
        brass,
      ).userData.alloy = 3
      // Contact on the dark cork pad stays with the key as the float rolls.
      const shade = part(k, new T.ShapeGeometry(shape), 0.002, -0.003, -0.0037, 0x080906)
      shade.scale.set(1.05, 1.1, 1)
      for (const y of [0.003, 0.009]) {
        box(k, 0.083, y, 0.0071, 0.091, 0.002, 0.0008, 0x6d4620)
        box(k, 0.083, y - 0.0012, 0.0076, 0.091, 0.001, 0.001, brass)
      }
      torus(k, 0.006, 0, 0.0069, 0.016, 0.002, 0x674523)
      torus(k, 0.006, 0, 0.0078, 0.014, 0.0015, brass)
      torus(k, -0.04, 0, 0.009, 0.019, 0.002, steel).rotation.x = 0.94
      const tag = group(key, -0.148, 0.15, 0.354, 0.17)
      bevel(tag, 0, 0, 0, 0.067, 0.018, 0.137, 0.008, 0xeeba55)
      const id = label(tag, 0, 0.0095, 0, 0.116, 0.048, 'KEY 08', 'ivory')
      id.rotation.set(-half, 0, half)
      await batch(key)
    }
    await batch(g)
    local.push([g, goal?.id || String(Math.round(x / 6.4)) + Math.round(z / 6.4)])
    dynamic.push((p, t, dt) => {
      const buoyancy = T.MathUtils.smoothstep(uniforms.water.value, 0.073, 0.126)
      const b = buoyancy > 0 ? drift(afloat, w, p, t, dt * buoyancy) : afloat
      const near = uniforms.buoy.value
      if ((b.x - p.x) ** 2 + (b.z - p.z) ** 2 < (near.x - p.x) ** 2 + (near.y - p.z) ** 2) near.set(b.x, b.z)
      g.position.set(
        b.x,
        Math.max(0.116, uniforms.water.value + 0.04 + 0.012 * buoyancy * Math.sin(2.2 * t + b.phase)),
        b.z,
      )
      g.rotation.set(
        buoyancy * (0.033 * Math.cos(t + b.phase) + b.lean * 0.6),
        b.turn,
        buoyancy * (0.024 * Math.sin(1.7 * t + b.phase) - b.lean),
      )
      if (key) {
        key.visible = g.visible && !p.done[0]
        goal.x = b.x
        goal.z = b.z
        key.position.copy(g.position)
        key.quaternion.copy(g.quaternion)
      }
    })
  }
  // Soft contact masks hug the supporting wall and are batched by silhouette.
  function shade(g, x, y, z, width, height, shape = 'panel') {
    const key = 'shade' + shape
    if (!decals.has(key)) {
      const c = document.createElement('canvas'),
        q = c.getContext('2d')
      c.width = 256
      c.height = shape === 'ladder' ? 768 : 320
      q.fillStyle = '#100c07'
      if (shape === 'ladder') {
        q.filter = 'blur(8px)'
        for (const x of [68, 188]) q.fillRect(x - 9, 80, 18, 592)
        for (let i = 0; i < 11; i++) q.fillRect(68, 187 + i * 51, 120, 7)
      } else {
        q.filter = 'blur(10px)'
        q.fillRect(30, 38, 196, 244)
      }
      decals.set(
        key,
        new T.MeshBasicMaterial({
          map: new T.CanvasTexture(c),
          transparent: true,
          opacity: shape === 'ladder' ? 0.45 : 0.49,
          depthWrite: false,
        }),
      )
    }
    const mask = new T.Mesh(new T.PlaneGeometry(width, height), decals.get(key))
    mask.position.set(x, y, z)
    g.add(mask)
  }
  function frame(g, y, z, size, id, active = false) {
    const edge = active ? 0.073 : 0.038
    const wood = active ? 0x825127 : 0x453731
    bevel(g, 0, y, z, size, size, 0.077, 0.009, wood)
    for (const sign of [-1, 1]) {
      const offset = sign * (size - edge) * 0.5
      box(g, offset, y, z + 0.046, edge, size, 0.039, wood)
      box(g, 0, y + offset, z + 0.046, size - 2 * edge, edge, 0.039, wood)
      for (const inset of [edge * 0.14, edge * 0.81]) {
        const v = sign * (size * 0.5 - inset)
        const trim = active ? brass : 0x926947
        box(g, v, y, z + 0.065, 0.009, size - 2 * inset, 0.009, trim)
        box(g, 0, y + v, z + 0.065, size - 2 * inset, 0.009, 0.009, trim)
      }
    }
    label(g, 0, y, z + 0.04, size - edge * 2, size - edge * 2, id, active ? 'landscape' : 'art')
  }
  for (const s of w.props) {
    await budget()
    const { type, x, z, dir } = s
    if (type === 'ring') {
      await floatRing(x, z)
      continue
    }
    if (type === 'pipe') {
      const [a, b] = s.a,
        [c, d] = s.b
      // Split at the portal so each half disappears only with its own room.
      const middle = [(a + c) * 0.5, 0.276, (b + d) * 0.5]
      rod(flat, [a, 0.276, b], middle, 0.048, copper)
      rod(flat, middle, [c, 0.276, d], 0.048, copper)
      for (let j = 0; j < 4; j++) {
        const t = (j + 0.5) / 4,
          dx = c - a,
          dz = d - b
        rod(
          flat,
          [a + dx * t, 0.276, b + dz * t],
          [a + dx * (t + 0.012), 0.276, b + dz * (t + 0.012)],
          0.075,
          0x4a4640,
        )
        rod(flat, [a + dx * t, 0, b + dz * t], [a + dx * t, 0.276, b + dz * t], 0.04, enamel)
      }
      continue
    }
    const g = group(moving, x, s.y || 0, z, dir)
    local.push([g, s.id])
    if (type === 'ladder') {
      // Two 43 mm stainless hoops over the edge of a little pump access landing.
      const h = 0.96
      shade(g, 0, 1.42, -0.026, 2.1, 3.54)
      bevel(g, 0, h * 0.5, 0.248, 1.46, h, 0.554, 0.014, 0x697b75)
      bevel(g, 0, h - 0.031, 0.292, 1.505, 0.071, 0.638, 0.012, 0xc0c1ae)
      // Service hatch with closed recessed shutter and a latch.
      bevel(g, 0, h + 0.66, -0.003, 1.06, 1.32, 0.066, 0.015, 0x253136)
      bevel(g, 0, h + 0.66, 0.024, 0.98, 1.25, 0.04, 0.008, 0x697970)
      for (let j = 0; j < 12; j++) {
        box(g, 0, h + 0.84 + j * 0.024, 0.045, 0.58, 0.011, 0.003, 0x25302a)
        box(g, 0, h + 0.848 + j * 0.024, 0.058, 0.58, 0.018, 0.024, 0x738378).rotation.x = 0.36
      }
      for (const h0 of [0.16, 1.12])
        rod(g, [-0.49, h + h0, 0.04], [-0.49, h + h0 + 0.086, 0.04], 0.019, steel)
      label(g, 0, h + 0.648, 0.048, 0.36, 0.132, 'SERVICE', 'ivory')
      tube(
        g,
        [
          [0.383, h + 0.57, 0.043],
          [0.383, h + 0.57, 0.108],
          [0.383, h + 0.73, 0.108],
          [0.383, h + 0.73, 0.043],
        ],
        0.014,
        steel,
      )
      for (const side of [-1, 1]) {
        const a = side * 0.25
        const hoop = [
          [a, 0.145, 0.55],
          [a, 0.145, 0.68],
          [a, 0.165, 0.756],
          [a, 0.235, 0.793],
          [a, 0.41, 0.8],
          [a, 1.117, 0.8],
          [a, 1.36, 0.8],
        ]
        for (let j = 0; j <= 16; j++) {
          const theta = (j * Math.PI) / 16
          hoop.push([a, 1.42 + 0.224 * Math.sin(theta), 0.576 + 0.224 * Math.cos(theta)])
        }
        hoop.push([a, 1.25, 0.352], [a, h, 0.352])
        tube(g, hoop, 0.0215, steel)
        rod(g, [a, h, 0.352], [a, h + 0.024, 0.352], 0.061, steel)
        torus(g, a, h + 0.026, 0.352, 0.032, 0.009, steel).rotation.x = half
        rod(g, [a, 0.145, 0.51], [a, 0.145, 0.59], 0.046, rubber)
      }
      for (let j = 0; j < 3; j++) {
        const y = 0.19 + j * 0.25
        bevel(g, 0, y, 0.803, 0.486, 0.032, 0.083, 0.01, steel)
        bevel(g, 0, y + 0.016, 0.802, 0.414, 0.008, 0.063, 0.003, 0x1d2829)
        for (const z of [0.785, 0.801, 0.817]) box(g, 0, y + 0.021, z, 0.409, 0.002, 0.005, 0x465152)
        for (const a of [-1, 1]) rod(g, [a * 0.21, y, 0.8], [a * 0.28, y, 0.8], 0.026, steel)
      }
    } else if (['eye', 'up', 'scratch', 'keyTrail', 'keyDrop'].includes(type)) {
      const motif = s.motif || type
      const size = s.small
        ? 0.48
        : motif === 'eye'
          ? 1.16
          : motif === 'iris'
            ? 0.83
            : type === 'keyDrop'
              ? 1.74
              : type === 'scratch'
                ? 0.84 + (Number(s.id) % 5) * 0.13
                : 1.46
      const mark = new T.Mesh(
        new T.PlaneGeometry(size, size * 0.8),
        new T.MeshBasicMaterial({
          map: scribble(motif, Number(s.id) + index * 97, s.right),
          transparent: true,
          opacity: type === 'scratch' ? 0.72 : 0.91,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        }),
      )
      mark.position.y =
        type === 'keyDrop'
          ? 3.815
          : s.small
            ? 1.86
            : type === 'scratch'
              ? 1.1 + (Number(s.id) % 8) * 0.13
              : 1.69
      g.add(mark)
    } else if (type === 'keyWall') {
      const marker = new T.Mesh(
        new T.PlaneGeometry(1.82, 1.42),
        new T.MeshBasicMaterial({
          map: scribble('keyDrop', 413),
          transparent: true,
          opacity: 0.91,
          depthWrite: false,
        }),
      )
      marker.position.y = 1.48
      g.add(marker)
      bevel(g, 0, 2.553, 0.007, 1.41, 0.379, 0.035, 0.01, 0x354549)
      label(g, 0, 2.553, 0.028, 1.39, 0.362, 'STAIR KEY   /   08', 'blue')
    } else if (type === 'keySign') {
      label(g, 0, 1.82, -0.019, 1.43, 0.53, 'LANE 08', 'red')
    } else if (type === 'story') {
      const place = ['FILTERS', 'LANES', 'PUMPS', 'LOCKERS', 'GALLERY'][index]
      const text =
        s.id === f.end
          ? 'STAIRS   /   0' + (index + 2)
          : place + '  ' + String.fromCharCode(65 + Number(s.id[0])) + Number(s.id[1])
      bevel(g, 0, 1.79, -0.014, 1.13, 0.418, 0.04, 0.016, enamel)
      label(g, 0, 1.79, 0.009, 1.11, 0.402, text, index === 3 ? 'ivory' : 'blue')
    } else if (type === 'mural') {
      label(g, 0, 1.92, -0.025, 3.84, 2.4, Number(s.id) % 4, 'mural')
    } else if (type === 'mark')
      label(g, 0, 1.71, -0.02, 0.71, 0.26, s.y ? 'DRY DECK' : ['0.5 M', '0.4 M', '0.2 M'][index])
    else if (type === 'notice') label(g, 0, 1.86, 0, 0.88, 0.34, 'STAFF ONLY', 'red')
    else if (type === 'exitSign') label(g, 0, 2.38, 0, 0.71, 0.27, 'EXIT', 'red')
    else if (type === 'lockers' && Number(s.id) % 3 === 1) {
      // An anchored ash bench and coat hooks share the footprint of a locker bank.
      shade(g, 0, 0.32, -0.266, 3.54, 0.94)
      for (const x of [-1.21, 0, 1.21]) {
        tube(
          g,
          [
            [x, 0.02, -0.16],
            [x, 0.38, -0.16],
            [x, 0.412, -0.132],
            [x, 0.412, 0.153],
            [x, 0.38, 0.178],
            [x, 0.02, 0.178],
          ],
          0.025,
          enamel,
        )
        for (const z of [-0.16, 0.178]) rod(g, [x, 0, z], [x, 0.043, z], 0.05, rubber)
      }
      for (let j = -2; j <= 2; j++) {
        bevel(g, 0, 0.452, j * 0.092, 3.012, 0.052, 0.082, 0.009, j % 2 ? 0x965934 : 0x845431)
        for (const x of [-1.21, 0, 1.21]) rod(g, [x, 0.472, j * 0.092], [x, 0.481, j * 0.092], 0.008, steel)
      }
      bevel(g, 0, 1.626, -0.239, 3.08, 0.132, 0.066, 0.013, 0x795132)
      for (let j = -3; j <= 3; j++) {
        const x = j * 0.411
        tube(
          g,
          [
            [x, 1.656, -0.215],
            [x, 1.569, -0.106],
            [x, 1.593, -0.057],
            [x, 1.628, -0.055],
          ],
          0.011,
          steel,
        )
        part(g, sphereGeo, x, 1.628, -0.055, bronze).scale.setScalar(0.024)
      }
      label(g, 0, 1.947, -0.26, 0.65, 0.24, 'ROW  ' + s.id, 'ivory')
    } else if (type === 'lockers') {
      shade(g, 0, 0.978, -0.266, 4.1, 2.52)
      const palette = [
        [0x798e8e, 0x7d9696, 0x90a6a2],
        [0x929785, 0xaaa99a, 0x9b9d8b],
        [0x596c74, 0x687982, 0x778490],
      ][Number(s.id) % 3]
      box(g, 0, 0.065, -0.015, 3.21, 0.13, 0.45, 0x283638)
      bevel(g, 0, 1.015, 0, 3.265, 1.79, 0.509, 0.019, 0x344041)
      bevel(g, 0, 1.925, 0.003, 3.29, 0.041, 0.533, 0.01, palette[0])
      for (let i = -3; i <= 3; i++) {
        const x = i * 0.46,
          color = palette[Math.floor(rng() * 3)]
        bevel(g, x, 1.014, 0.263, 0.449, 1.765, 0.045, 0.009, color)
        for (const h of [0.31, 1.62]) {
          for (let j = 0; j < 5; j++) {
            box(g, x, h + j * 0.032, 0.286, 0.215, 0.012, 0.002, 0x2a3739)
            box(g, x, h + 0.009 + j * 0.032, 0.29, 0.221, 0.013, 0.012, color).rotation.x = 0.42
          }
          box(g, x - 0.216, h, 0.286, 0.021, 0.081, 0.013, 0x657173)
        }
        bevel(g, x + 0.144, 1.035, 0.291, 0.107, 0.223, 0.026, 0.008, steel)
        bevel(g, x + 0.144, 1.035, 0.304, 0.091, 0.207, 0.007, 0.003, 0x202e2f)
        box(g, x + 0.144, 1.058, 0.304, 0.059, 0.093, 0.009, rubber)
        rod(g, [x + 0.144, 0.975, 0.297], [x + 0.144, 0.975, 0.319], 0.023, steel)
        box(g, x + 0.144, 0.975, 0.32, 0.004, 0.019, 0.004, rubber)
        tube(
          g,
          [
            [x + 0.113, 1.082, 0.308],
            [x + 0.113, 1.064, 0.34],
            [x + 0.175, 1.064, 0.34],
            [x + 0.175, 1.082, 0.308],
          ],
          0.009,
          steel,
        )
        bevel(g, x, 1.466, 0.289, 0.154, 0.064, 0.013, 0.003, bronze)
        label(g, x, 1.466, 0.296, 0.133, 0.05, String(Number(s.id) * 7 + i + 4).padStart(3, '0'), 'ivory')
      }
    } else if (type === 'painting') {
      const size = 1.38 + rng() * 0.42
      shade(g, 0, 1.94, -0.028, size * 1.25, size * 1.25)
      frame(g, 1.97, 0.012, size, Math.floor(rng() * 6))
    }
  }
  for (const [g] of local) await batch(g)
  for (const goal of w.goals) {
    await budget()
    const { x, z, dir, i } = goal
    if (index === 1) {
      // The key ring can be reached from any approach to its room.
      await floatRing(goal.x, goal.z, goal)
      continue
    }
    const g = group(moving, x, goal.y, z, dir),
      m = group(moving, x, goal.y + 1.38, z, dir)
    const action = group(m, 0, 0, 0)
    if (index === 0) shade(g, 0, 1.48, -0.405, 0.75, 4.1)
    if (index === 2) shade(g, 0.014, 1.21, -0.406, 1.18, 2.16)
    if (index === 3) shade(g, 0.015, 1.368, -0.405, 0.894, 1.38)
    if (index === 4) shade(g, 0, 1.682, -0.403, 2.291, 2.291)
    if (index === 0) {
      // Flanged cast-iron gate valve. The vertical riser returns to the wall at the top.
      const body = 0x345665,
        pipe = 0x604e40,
        iron = 0x394244
      tube(
        g,
        [
          [0, 0, -0.214],
          [0, 2.38, -0.214],
          [0, 2.56, -0.214],
          [0, 2.67, -0.263],
          [0, 2.704, -0.418],
        ],
        0.077,
        pipe,
      )
      rod(g, [0, 2.704, -0.41], [0, 2.704, -0.334], 0.13, iron)
      rod(g, [0, 0.276, -0.19], [0, 0.276, 2.65], 0.048, copper)
      for (const h of [0.72, 2.15]) {
        rod(g, [0, h, -0.41], [0, h, -0.2], 0.038, iron)
        rod(g, [0, h - 0.034, -0.214], [0, h + 0.034, -0.214], 0.091, iron)
      }
      rod(g, [0, 1.082, -0.214], [0, 1.678, -0.214], 0.101, body)
      part(g, sphereGeo, 0, 1.38, -0.2, body).scale.set(0.173, 0.202, 0.16)
      const nut = new T.CylinderGeometry(1, 1, 1, 6)
      for (const h of [1.104, 1.656]) {
        for (const side of [-1, 1])
          rod(g, [0, h + side * 0.003, -0.214], [0, h + side * 0.038, -0.214], 0.166, side > 0 ? body : iron)
        for (let j = 0; j < 8; j++) {
          const x = 0.136 * Math.cos((j * tau) / 8),
            z = -0.214 + 0.136 * Math.sin((j * tau) / 8)
          part(g, nut, x, h, z, 0x867b65).scale.set(0.018, 0.113, 0.018)
        }
      }
      rod(g, [0, 1.38, -0.172], [0, 1.38, 0.038], 0.114, body)
      for (const z of [-0.092, -0.05, 0.017])
        rod(g, [0, 1.38, z], [0, 1.38, z + 0.037], z > 0 ? 0.083 : 0.161, body)
      for (let j = 0; j < 8; j++) {
        const a = (j * tau) / 8
        part(g, nut, Math.cos(a) * 0.132, 1.38 + Math.sin(a) * 0.132, -0.016, 0x838071)
          .rotateX(half)
          .scale.set(0.018, 0.045, 0.018)
      }
      rod(g, [0, 1.38, 0.037], [0, 1.38, 0.169], 0.033, brass)
      rod(action, [0, 0, 0.129], [0, 0, 0.199], 0.056, red)
      part(action, nut, 0, 0, 0.204, bronze).rotateX(half).scale.set(0.036, 0.024, 0.036)
      torus(action, 0, 0, 0.161, 0.235, 0.022, red)
      for (let j = 0; j < 5; j++) {
        const spoke = group(action, 0, 0, 0)
        spoke.rotation.z = (j * tau) / 5
        tube(
          spoke,
          [
            [0.03, 0, 0.149],
            [0.083, 0.01, 0.147],
            [0.162, 0.014, 0.15],
            [0.229, 0, 0.16],
          ],
          0.015,
          red,
        )
      }
      bevel(g, -0.705, 1.936, -0.385, 0.78, 0.26, 0.048, 0.014, enamel)
      label(g, -0.705, 1.936, -0.356, 0.766, 0.244, 'VALVE 0' + (i + 1), 'red')
    } else if (index === 2) {
      // A sealed pump starter with a pressure gauge and a spring-loaded push button.
      const coat = [0x476b69, 0x546479, 0x656f5c][i]
      bevel(g, 0, 1.32, -0.257, 0.61, 0.96, 0.302, 0.026, coat)
      bevel(g, 0, 1.32, -0.096, 0.616, 0.951, 0.051, 0.018, 0x95a390)
      bevel(g, 0, 1.48, -0.065, 0.488, 0.235, 0.017, 0.007, 0x243330)
      label(g, 0, 1.473, -0.055, 0.474, 0.177, 'PUMP 0' + (i + 1), 'ivory')
      for (const s of [-1, 1]) {
        for (const y of [0.903, 1.736]) anchor(g, 0.253 * s, y, -0.083, 0.018)
        rod(g, [s * 0.159, 0, -0.252], [s * 0.159, 0.86, -0.252], 0.043, steel)
        for (const y of [0.19, 0.723])
          rod(g, [s * 0.159, y, -0.252], [s * 0.159, y + 0.124, -0.252], 0.055, enamel)
        rod(g, [s * 0.159, 1.77, -0.252], [s * 0.159, 2.15, -0.252], 0.022, steel)
        tube(
          g,
          [
            [s * 0.159, 2.14, -0.252],
            [s * 0.159, 2.25, -0.28],
            [s * 0.159, 2.28, -0.412],
          ],
          0.022,
          steel,
        )
      }
      label(g, 0, 2.54, -0.405, 1.25, 0.4, 'FLOOD CONTROL', 'blue')
      rod(g, [-0.128, 1.169, -0.078], [-0.128, 1.169, -0.026], 0.107, enamel)
      rod(g, [-0.128, 1.169, -0.026], [-0.128, 1.169, -0.02], 0.089, 0xe8e4d3)
      torus(g, -0.128, 1.169, -0.017, 0.096, 0.008, steel)
      for (let j = -5; j <= 5; j++) {
        const a = j * 0.45
        box(
          g,
          -0.128 + 0.069 * Math.sin(a),
          1.169 + 0.069 * Math.cos(a),
          -0.014,
          0.003,
          0.013,
          0.002,
          rubber,
        ).rotation.z = -a
      }
      const gauge = group(m, -0.128, -0.211, -0.01)
      box(gauge, 0, 0.029, 0, 0.005, 0.075, 0.003, 0x9d1c0c)
      await batch(gauge)
      action.position.set(0.13, -0.211, -0.013)
      rod(g, [0.13, 1.169, -0.07], [0.13, 1.169, -0.012], 0.078, rubber)
      torus(g, 0.13, 1.169, -0.011, 0.069, 0.009, steel)
      rod(action, [0, 0, -0.017], [0, 0, 0.029], 0.055, 0x30815a)
      label(g, 0.13, 0.998, -0.069, 0.18, 0.066, 'START', 'ivory')
      dynamic.push((p, t, dt) => {
        gauge.rotation.z = T.MathUtils.damp(gauge.rotation.z, p.done[i] ? -1.31 : 1.97, 4, dt)
      })
    } else if (index === 3) {
      // Painted steel disconnect, two armatures pivoting around a fixed cross shaft.
      bevel(g, 0, 1.416, -0.234, 0.619, 0.989, 0.358, 0.022, 0x38413f)
      bevel(g, 0, 1.416, -0.057, 0.592, 0.954, 0.054, 0.013, 0x858171)
      bevel(g, 0, 1.38, -0.023, 0.278, 0.542, 0.046, 0.017, enamel)
      bevel(g, 0, 1.38, 0.001, 0.192, 0.44, 0.024, 0.009, rubber)
      for (const s of [-1, 1]) {
        for (const y of [1.004, 1.827]) anchor(g, s * 0.242, y, -0.041, 0.023)
        rod(g, [s * 0.175, 1.899, -0.213], [s * 0.175, f.height, -0.213], 0.024, steel)
        rod(g, [s * 0.175, 1.894, -0.213], [s * 0.175, 1.967, -0.213], 0.044, enamel)
        rod(action, [s * 0.083, 0, 0.051], [s * 0.083, -0.164, 0.211], 0.019, steel)
        rod(action, [s * 0.14, -0.164, 0.211], [s * 0.16, -0.164, 0.211], 0.037, rubber)
      }
      rod(g, [-0.159, 1.38, 0.05], [0.159, 1.38, 0.05], 0.031, bronze)
      rod(action, [-0.143, -0.164, 0.211], [0.143, -0.164, 0.211], 0.036, 0x952c19)
      for (let j = -5; j <= 5; j++)
        rod(action, [j * 0.022, -0.164, 0.211], [j * 0.022 + 0.004, -0.164, 0.211], 0.037, 0x631c14)
      label(g, 0, 1.687, -0.024, 0.19, 0.071, 'ON', 'ivory')
      label(g, 0, 1.032, -0.024, 0.19, 0.071, 'OFF', 'ivory')
      label(g, 0, 2.194, -0.169, 0.59, 0.22, i ? 'POWER B' : 'POWER A', 'red')
      box(g, 0, 2.194, -0.195, 0.613, 0.237, 0.046, enamel)
    } else {
      m.position.y = 1.72
      rod(g, [0, 1.72, -0.409], [0, 1.72, -0.312], 0.11, enamel)
      frame(action, 0, -0.33, 1.824, i, true)
    }
    await batch(action)
    const lightY = [0.55, 0, 0.292, 0.423, 1.355][index]
    const lightZ = [-0.08, 0, -0.052, 0.021, -0.35][index]
    const glow = new T.Mesh(new T.SphereGeometry(0.034, 28, 16), new T.MeshBasicMaterial())
    glow.position.set(0, lightY, lightZ)
    glow.scale.z = 0.72
    rod(
      g,
      [0, m.position.y - goal.y + lightY, index === 0 ? -0.2 : -0.41],
      [0, m.position.y - goal.y + lightY, lightZ],
      0.057,
      enamel,
    )
    torus(g, 0, m.position.y - goal.y + lightY, lightZ, 0.044, 0.008, brass)
    m.add(glow)
    await batch(g)
    local.push([g, goal.id], [m, goal.id])
    let angle
    dynamic.push((p, t, dt) => {
      const done = p.done[i]
      glow.material.color.setRGB(...(done ? [0.16, 2.4, 0.74] : [4 + Math.sin(3 * t), 1.3, 0.09]))
      const target =
        index === 4
          ? (p.turns[i] || 0) * half
          : done
            ? index === 0
              ? -tau * 1.25
              : index === 3
                ? Math.PI
                : 0
            : 0
      angle = T.MathUtils.damp(angle ?? target, target, 5, dt)
      if (index === 2) action.position.z = T.MathUtils.damp(action.position.z, done ? -0.036 : -0.013, 16, dt)
      else if (index === 3) action.rotation.x = -angle * 0.422
      else action.rotation.z = angle
    })
  }
  if (index < 5) {
    const gate = group(moving, ex, 0, bottom)
    for (let i = -6; i <= 6; i++) rod(gate, [i * 0.21, 0, 0], [i * 0.21, 2.98, 0], 0.023, steel)
    for (const y of [0.1, 1.18, 2.93]) box(gate, 0, y, 0, 2.74, 0.073, 0.064, enamel)
    label(
      gate,
      0,
      1.56,
      0.04,
      1.01,
      0.38,
      index === 1 ? 'KEY 08' : index === 2 ? 'FLOOD LOCK' : 'STAIRS',
      'red',
    )
    await batch(gate)
    dynamic.push((p, t, dt, visible) => {
      gate.position.y = 3.1 * p.open
      gate.visible = p.open < 0.999 && visible.has(f.end)
    })
    for (const sign of [-1, 1]) {
      const rail = group(flat, ex + sign * 1.194, w.base, bottom)
      const rise = N * STEP,
        run = RUN * N
      tube(
        rail,
        [
          [sign * 0.194, 0.955, -0.12],
          [sign * 0.092, 0.955, -0.12],
          [0, 1.018, -0.206],
          [0, 1.08, -0.32],
          [0, rise + 0.862, -run + 0.116],
          [0, rise + 0.93, -run - 0.063],
          [0, rise + 0.93, -run - 0.24],
          [sign * 0.08, rise + 0.93, -run - 0.33],
          [sign * 0.194, rise + 0.93, -run - 0.33],
        ],
        0.035,
        index < 3 ? steel : 0x5d3520,
      )
      for (let i = 2; i <= N; i += 4) {
        const y = 0.92 + i * STEP,
          z = -i * RUN
        rod(rail, [sign * 0.161, y - 0.126, z], [sign * 0.19, y - 0.126, z], 0.069, steel)
        tube(
          rail,
          [
            [sign * 0.186, y - 0.126, z],
            [sign * 0.049, y - 0.126, z],
            [0, y - 0.09, z],
            [0, y, z],
          ],
          0.016,
          enamel,
        )
      }
      for (let i = 0; i < N; i++)
        box(
          flat,
          ex,
          w.base + (i + 1) * STEP + 0.003,
          bottom - i * RUN - 0.052,
          2.759,
          0.007,
          0.067,
          index < 3 ? 0x405e60 : 0x674d32,
        )
    }
    label(flat, ex, 3.284, bottom + 0.153, 0.86, 0.32, 'UP  /  0' + (index + 2))
  } else {
    const threshold = group(flat, ex, 0, bottom)
    const ivory = 0xd6cdb0
    for (const side of [-1, 1]) {
      bevel(threshold, side * 1.342, 1.5, 0, 0.096, 3, 0.327, 0.013, ivory)
      bevel(threshold, side * 1.404, 1.516, 0.15, 0.13, 3.032, 0.073, 0.012, 0xf4e7c8)
      const leaf = group(threshold, side * 1.28, 0, -0.123, -side * 0.5 * Math.PI)
      bevel(leaf, -side * 0.632, 1.464, 0, 1.264, 2.928, 0.078, 0.012, ivory)
      for (const y of [0.694, 2.077]) {
        bevel(leaf, -side * 0.632, y, 0, 1.037, 1.13, 0.098, 0.021, 0xd1c4a4)
        bevel(leaf, -side * 0.632, y, 0, 0.928, 1.026, 0.111, 0.023, 0xe6dec6)
      }
      for (const y of [0.19, 1.49, 2.71]) rod(leaf, [0, y, 0], [0, y + 0.116, 0], 0.028, bronze)
      for (const k of [-1, 1]) {
        rod(leaf, [-side * 1.134, 1.21, k * 0.035], [-side * 1.134, 1.21, k * 0.138], 0.032, brass)
        rod(leaf, [-side * 1.134, 1.21, k * 0.128], [-side * 0.976, 1.21, k * 0.128], 0.021, brass)
      }
    }
    bevel(threshold, 0, 2.966, 0, 2.704, 0.092, 0.331, 0.011, ivory)
    bevel(threshold, 0, 3.053, 0.158, 2.938, 0.125, 0.089, 0.009, 0xece1c4)
    bevel(threshold, 0, 0.009, 0.12, 2.57, 0.024, 0.43, 0.008, 0xc3b69e)
  }
  await batch(flat)
  scene.add(flat)
  // Very small drifting air particles pick up light around the camera.
  const positions = new Float32Array(1500 * 3)
  for (let i = 0; i < positions.length; i++) positions[i] = rng() * 15
  const dust = new T.BufferGeometry()
  dust.setAttribute('position', new T.BufferAttribute(positions, 3))
  const motes = new T.Points(
    dust,
    new T.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `uniform float time;void main(){
      vec3 p=mod(position-cameraPosition+vec3(.11,.065,.03)*time,15.)-7.5;
      vec4 v=viewMatrix*vec4(p+cameraPosition,1.);
      gl_Position=projectionMatrix*v;gl_PointSize=clamp(4./(-v.z),1.,4.);
    }`,
      fragmentShader: `void main(){float a=1.-length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(.8,.81,.72,max(0.,a)*.21);}`,
    }),
  )
  motes.frustumCulled = false
  scene.add(motes)
  return (p, t, dt, visible) => {
    for (const select of clipped) select(visible)
    for (const [object, id] of local) object.visible = visible.has(id)
    for (const update of dynamic) update(p, t, dt, visible)
  }
}
