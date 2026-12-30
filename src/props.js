import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { hardware } from './finish.js'
import { clipBatch } from './surface.js'
import { scribble } from './ink.js'
import { decal, numberPlates } from './prints.js'
import { drift, floatBody } from './buoyancy.js'
import { random } from './layout.js'
import { RUN, STEP, N } from './world.js'

const steel = 0x9ca6a6,
  enamel = 0x354549
const half = Math.PI * 0.5,
  tau = Math.PI * 2
const bronze = 0x875b2b,
  copper = 0x805642,
  rubber = 0x252828

// Only the main camera sees fully submerged objects through refraction.
export const submergedLayer = 1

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
    o.userData.alloy = color === steel ? 1 : color === bronze ? 2 : 0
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
    // The light wells illuminate the bake. Leave the openings clear to see the sky.
    if (light.kind === 'well') continue
    const [x, y, z] = light.c
    const g = group(flat, x, y, z)
    if (light.kind !== 'end') g.rotation.x = half
    const a = 2 * Math.hypot(...light.u),
      b = 2 * Math.hypot(...light.v)
    if (light.kind === 'end') {
      box(g, 0, 0, 0, a + 0.02, b + 0.02, 0.01, new T.Color(...light.tint).multiplyScalar(16), true)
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
  function ringShell(g, fabric) {
    const r = 0.356,
      tubeRadius = 0.112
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
    const stamp = label(tag, 0, 0, 0, 0.133, 0.05, 'RESCUE', 'fabric')
    stamp.rotation.x = -half
  }
  async function floatRing(x, z, id) {
    const g = group(moving, x, f.water + 0.03, z),
      afloat = floatBody(x, z, rng() * tau)
    const fabric = index === 1 && x > 10 ? 0x2d6576 : 0x9e593c
    if (fixtures.has(fabric)) mount(g, fixtures.get(fabric), id)
    else {
      ringShell(g, fabric)
      await batch(g)
      fixtures.set(fabric, g.children.slice())
    }
    local.push([g, id])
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
    })
  }
  // Soft contact masks hug the supporting wall and are batched by silhouette.
  function shade(g, x, y, z, width, height) {
    // Multiplication can only darken the wall, even in the darkest pool.
    if (!decals.has('shadow')) {
      const c = document.createElement('canvas'),
        q = c.getContext('2d', { willReadFrequently: true })
      c.width = 256
      c.height = 320
      q.fillStyle = '#fff'
      q.fillRect(0, 0, 256, 320)
      q.fillStyle = 'rgba(0,0,0,.62)'
      q.filter = 'blur(10px)'
      q.fillRect(30, 38, 196, 244)
      decals.set(
        'shadow',
        new T.MeshBasicMaterial({
          map: new T.CanvasTexture(c),
          transparent: true,
          premultipliedAlpha: true,
          blending: T.MultiplyBlending,
          depthWrite: false,
        }),
      )
    }
    const mask = new T.Mesh(new T.PlaneGeometry(width, height), decals.get('shadow'))
    mask.position.set(x, y, z)
    g.add(mask)
  }
  function frame(g, y, z, size, id) {
    // Separate the canvas from its backing by a full rebate, even in distant views.
    const edge = 0.055,
      wood = 0x503b2b
    bevel(g, 0, y, z - 0.014, size, size, 0.046, 0.006, wood)
    for (const sign of [-1, 1]) {
      const offset = sign * (size - edge) * 0.5
      bevel(g, offset, y, z + 0.04, edge, size, 0.068, 0.005, wood)
      bevel(g, 0, y + offset, z + 0.04, size - 2 * edge, edge, 0.068, 0.005, wood)
    }
    label(g, 0, y, z + 0.046, size - edge * 2, size - edge * 2, id, id < 3 ? 'landscape' : 'art')
  }
  // Reuse the merged geometry of common fittings. Only the baked light
  // coordinates and the numbers on the locker fronts are unique to a bay.
  const fixtures = new Map()
  const banks = w.props.filter((s) => s.type === 'lockers' && Number(s.id) % 3 !== 1)
  const plates = banks.length ? new T.MeshBasicMaterial({ map: numberPlates(banks) }) : null
  function mount(g, meshes, id) {
    const q = w.faces[w.rooms[id].floor],
      atlas = uniforms.baked.value.image
    const u = (q.x + q.w / 2) / atlas.width,
      v = (q.y + q.h / 2) / atlas.height
    for (const o of meshes) {
      const mesh = o.clone()
      if (o.material === base) {
        const src = o.geometry,
          geo = new T.BufferGeometry()
        geo.setIndex(src.index)
        for (const [name, attr] of Object.entries(src.attributes)) geo.setAttribute(name, attr)
        const finish = src.attributes.finish.clone()
        for (let i = 0; i < finish.count; i++) finish.setXY(i, u, v)
        geo.setAttribute('finish', finish)
        mesh.geometry = geo
      }
      g.add(mesh)
    }
  }
  function tagRow(g, s) {
    const row = banks.indexOf(s)
    if (row === -1) {
      label(g, 0, 1.947, -0.26, 0.65, 0.24, 'ROW  ' + s.id, 'ivory')
      return
    }
    const items = []
    for (let i = 0; i < 7; i++) {
      const plate = new T.PlaneGeometry(0.133, 0.05).translate((i - 3) * 0.46, 1.466, 0.298)
      const uv = plate.attributes.uv
      for (let j = 0; j < uv.count; j++)
        uv.setXY(j, (i + uv.getX(j)) / 7, 1 - (row + 1 - uv.getY(j)) / banks.length)
      items.push(plate)
    }
    g.add(new T.Mesh(mergeGeometries(items), plates))
  }
  for (const s of w.props) {
    await budget()
    const { type, x, z, dir } = s
    if (type === 'ring') {
      await floatRing(x, z, s.id)
      continue
    }
    if (type === 'pipe') {
      // A single draw for the whole return line. Room-centre clipping would
      // switch a long section off while it is still in view through an arch.
      const run = group(moving, 0, 0, 0),
        // The highest collar stays 22.6 cm below the waterline.
        y = f.water - 0.3,
        radius = 0.063
      const points = s.points.map(([x, z]) => new T.Vector3(x, y, z))
      points.unshift(points[0].clone().setY(-0.05))
      points.push(points.at(-1).clone().setY(-0.05))
      const dir = (i) => points[i + 1].clone().sub(points[i]).normalize()
      for (let i = 0; i < points.length - 1; i++) {
        const d = dir(i),
          a = points[i],
          b = points[i + 1]
        const bend = (i) => i > 0 && i < points.length - 1 && dir(i - 1).dot(dir(i)) < 0.5
        const enter = a.clone().addScaledVector(d, bend(i) ? 0.24 : 0)
        const leave = b.clone().addScaledVector(d, bend(i + 1) ? -0.24 : 0)
        rod(run, enter.toArray(), leave.toArray(), radius, copper)
        if (bend(i)) {
          const from = a.clone().addScaledVector(dir(i - 1), -0.24)
          const curve = new T.QuadraticBezierCurve3(from, a, enter)
          part(run, new T.TubeGeometry(curve, 16, radius, 20), 0, 0, 0, copper)
        }
        if (d.y) continue
        for (const t of [0.22, 0.78]) {
          const c = a.clone().lerp(b, t)
          rod(
            run,
            c.clone().addScaledVector(d, -0.041).toArray(),
            c.clone().addScaledVector(d, 0.041).toArray(),
            0.074,
            0x684635,
          )
          rod(run, [c.x, 0, c.z], c.toArray(), 0.032, enamel)
        }
      }
      await batch(run)
      for (const mesh of run.children) {
        mesh.name = 'Return pipe'
        mesh.layers.set(submergedLayer)
      }
      continue
    }
    const g = group(moving, x, s.y || 0, z, dir)
    local.push([g, s.id])
    const repeat = type === 'ladder' ? type : type === 'lockers' ? type + (Number(s.id) % 3) : null
    if (repeat && fixtures.has(repeat)) {
      mount(g, fixtures.get(repeat), s.id)
      if (type === 'lockers') tagRow(g, s)
      continue
    }
    if (type === 'ladder') {
      // Two 43 mm stainless hoops over the edge of a little pump access landing.
      const h = 0.96
      shade(g, 0, 1.62, -0.026, 1.49, 1.86)
      shade(g, 0, 0.47, -0.025, 2.1, 1.43)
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
    } else if (['eye', 'up', 'scratch', 'arrow'].includes(type)) {
      const motif = s.motif || type
      const size = s.small
        ? 0.48
        : motif === 'eye'
          ? 1.16
          : motif === 'iris'
            ? 0.83
            : type === 'arrow'
              ? 1.89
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
        type === 'arrow' ? 1.78 : s.small ? 1.86 : type === 'scratch' ? 1.1 + (Number(s.id) % 8) * 0.13 : 1.69
      g.add(mark)
    } else if (type === 'story') {
      const place = ['FILTERS', 'LANES', 'BATHS', 'LOCKERS', 'GALLERY'][index]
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
      shade(g, 0, 0.29, -0.264, 3.54, 0.64)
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
      }
    } else if (type === 'painting') {
      const size = s.id === '33' ? 2.08 : 1.38 + rng() * 0.42
      shade(g, 0, 1.94, -0.019, size * 1.25, size * 1.25)
      frame(g, 1.97, 0.012, size, s.id === '33' ? 2 : 3 + Math.floor(rng() * 6))
    }
    await batch(g)
    if (repeat) fixtures.set(repeat, g.children.slice())
    if (type === 'lockers') tagRow(g, s)
  }
  if (index < 5) {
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
    label(flat, ex, 3.284, bottom + 0.153, 0.86, 0.32, 'UP  /  0' + (index + 2))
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
