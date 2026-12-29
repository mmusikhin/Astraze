import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { decal } from './prints.js'
import { drift, floatBody } from './buoyancy.js'
import { random } from './layout.js'
import { RUN, STEP, N } from './world.js'

const brass = 0xd6994e,
  steel = 0x9ca6a6,
  enamel = 0x354549,
  red = 0xc02615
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
  const base = new T.MeshPhongMaterial({ vertexColors: true, shininess: 47, specular: 0x393e3d })
  // A soft strip-light reflection, brushed highlights and mottled oxidation on the hardware.
  base.onBeforeCompile = (shader) => {
    shader.uniforms.grain = uniforms.grain
    shader.vertexShader =
      'varying vec3 fixture;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n fixture=(modelMatrix*vec4(position,1.)).xyz;',
      )
    shader.fragmentShader =
      'varying vec3 fixture; uniform sampler2D grain;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      vec3 reflected=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
      vec2 uvM=fixture.xy+vec2(fixture.z,fixture.z*.27);
      float patina=texture2D(grain,uvM*.83).r;
      float pits=texture2D(grain,uvM*1.72).a;
      float bands=texture2D(grain,uvM*vec2(.4,10.)).r;
      float facet=reflected.y+.043*(bands-.5);
      float silver=smoothstep(.15,.55,diffuseColor.r+.21*diffuseColor.g);
      float edge=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);
      float stripe=exp(-abs(facet-.75)*46.)+.37*exp(-abs(facet-.14)*39.);
      outgoingLight*=.79+.27*patina+.11*bands+.15*(pits-.5);
      outgoingLight+=mix(vec3(.026),vec3(.22,.255,.27)+diffuseColor.rgb*.25,silver)*(.49*edge+stripe+.3*max(0.,facet));
      outgoingLight*=.72+.28*smoothstep(0.,.26,fixture.y);
      #include <opaque_fragment>
    `,
      )
  }
  const lit = new T.MeshBasicMaterial({ vertexColors: true })
  const boxGeo = new T.BoxGeometry(),
    sphereGeo = new T.SphereGeometry(1, 32, 20),
    cylGeo = new T.CylinderGeometry(1, 1, 1, 20)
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
    return part(g, new T.TubeGeometry(curve, Math.max(14, points.length * 4), r, 12, closed), 0, 0, 0, color)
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
      }
      if (!bins.has(o.material)) bins.set(o.material, [])
      bins.get(o.material).push(geo)
    }
    g.clear()
    for (const [mat, list] of bins) {
      await budget()
      const o = new T.Mesh(mergeGeometries(list), mat)
      g.add(o)
      for (const geo of list) geo.dispose()
    }
  }
  let faulty = 0
  for (const light of lights) {
    const [x, y, z] = light.c,
      vertical = light.kind === 'window'
    const g = group(flat, x, y, z, Math.atan2(light.n[0], light.n[2]))
    if (!vertical) {
      g.rotation.y = 0
      g.rotation.x = half
    }
    const a = 2 * Math.hypot(...light.u),
      b = 2 * Math.hypot(...light.v)
    box(g, 0, 0, -0.045, a + 0.11, b + 0.11, 0.084, 0x687172)
    const gain = vertical ? 6.6 : light.kind === 'strip' ? 1.1 : 3.85
    const lightColor = new T.Color(...light.tint).multiplyScalar(gain)
    if (!light.flicker) box(g, 0, 0, 0.002, a, b, 0.023, lightColor, true)
    else {
      const o = new T.Mesh(boxGeo, new T.MeshBasicMaterial())
      o.scale.set(a, 0.023, b)
      o.position.set(x, y, z)
      moving.add(o)
      const id = faulty++,
        impulse = uniforms.fault.value[id]
      dynamic.push((p, t) => {
        const phase = (t + id * 3.13) % (6.89 + id * 0.53)
        const sag =
          0.58 * Math.exp(-((phase - 1.6) ** 2) / 0.024) + 0.37 * Math.exp(-((phase - 2.02) ** 2) / 0.007)
        o.material.color.copy(lightColor).multiplyScalar(1 - 1.52 * sag)
        impulse.y = sag
      })
    }
    if (vertical) {
      for (const side of [-1, 1]) box(g, side * a * 0.267, 0, 0.026, 0.036, b, 0.04, steel)
      box(g, 0, b * 0.2, 0.027, a, 0.046, 0.048, steel)
      box(g, 0, -b * 0.5, 0.038, a + 0.26, 0.068, 0.23, 0xcbc8bb)
    }
  }
  async function floatRing(x, z, goal) {
    const g = group(moving, x, f.water + 0.03, z)
    const afloat = floatBody(x, z, goal ? 0.36 : rng() * tau)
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
    // A forged key lies horizontally on a cork pad. The bow is linked to the strap.
    if (goal) {
      bevel(g, 0, 0.113, 0.356, 0.27, 0.026, 0.097, 0.012, 0x9e6335)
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
      key = group(moving, 0, 0, 0)
      const k = group(key, -0.065, 0.14, 0.356)
      k.rotation.x = -half
      torus(k, 0, 0, 0, 0.034, 0.0085, 0xf2bc59)
      torus(k, 0, 0, 0, 0.024, 0.0025, bronze)
      rod(k, [0.029, 0, 0], [0.17, 0, 0], 0.0105, brass)
      rod(k, [0.031, 0, 0.008], [0.167, 0, 0.008], 0.0024, 0xffd888)
      for (const a of [0.042, 0.051, 0.121, 0.129]) rod(k, [a, 0, 0], [a + 0.006, 0, 0], 0.0145, bronze)
      for (const [a, b] of [
        [0.14, 0.026],
        [0.15, 0.016],
        [0.161, 0.031],
      ])
        bevel(k, a, -b / 2, 0, 0.009, b, 0.014, 0.002, 0xe8a347)
      torus(k, -0.043, 0, 0, 0.015, 0.0038, steel).rotation.x = 0.94
      await batch(key)
    }
    await batch(g)
    dynamic.push((p, t, dt) => {
      const b = drift(afloat, w, p, t, dt)
      const near = uniforms.buoy.value
      if ((b.x - p.x) ** 2 + (b.z - p.z) ** 2 < (near.x - p.x) ** 2 + (near.y - p.z) ** 2) near.set(b.x, b.z)
      g.position.set(b.x, uniforms.water.value + 0.04 + 0.012 * Math.sin(2.2 * t + b.phase), b.z)
      g.rotation.set(
        0.033 * Math.cos(t + b.phase) + b.lean * 0.6,
        b.turn,
        0.024 * Math.sin(1.7 * t + b.phase) - b.lean,
      )
      if (key) {
        key.visible = !p.done[0]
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
      } else if (shape === 'bell') {
        q.filter = 'blur(13px)'
        q.fillRect(88, 66, 80, 87)
        q.beginPath()
        q.moveTo(98, 147)
        q.lineTo(158, 147)
        q.lineTo(188, 220)
        q.lineTo(68, 220)
        q.fill()
        q.fillRect(116, 214, 21, 48)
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
      rod(flat, [a, 0.276, b], [c, 0.276, d], 0.048, copper)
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
    const g = group(flat, x, s.y || 0, z, dir)
    if (type === 'ladder') {
      shade(g, 0, 1.98, -0.027, 1.16, 4.52, 'ladder')
      const h = 3.68
      for (const side of [-1, 1]) {
        const a = side * 0.272
        tube(
          g,
          [
            [a, 0.1, -0.027],
            [a, 0.1, 0.152],
            [a, 0.12, 0.231],
            [a, 0.174, 0.273],
            [a, 0.25, 0.28],
            [a, 0.42, 0.28],
            [a, h - 0.32, 0.28],
            [a, h - 0.15, 0.28],
            [a, h - 0.074, 0.266],
            [a, h - 0.02, 0.222],
            [a, h, 0.14],
            [a, h, -0.027],
          ],
          0.027,
          steel,
        )
        for (const y of [0.1, 1.64, h]) anchor(g, a, y, -0.031, 0.076)
        rod(g, [a, 1.64, -0.028], [a, 1.64, 0.279], 0.019, steel)
        rod(g, [a, 1.594, 0.28], [a, 1.682, 0.28], 0.036, 0x758586)
      }
      for (let j = 0; j < 11; j++) {
        const y = 0.326 + j * 0.298
        bevel(g, 0, y, 0.28, 0.544, 0.034, 0.071, 0.011, steel)
        for (const s of [-1, 1]) rod(g, [s * 0.234, y, 0.28], [s * 0.269, y, 0.28], 0.035, 0x667273)
        for (const z of [0.261, 0.28, 0.299]) box(g, 0, y + 0.018, z, 0.437, 0.006, 0.007, rubber)
      }
      box(g, 0, h + 0.25, -0.011, 0.86, 0.48, 0.032, enamel)
      for (let j = 0; j < 8; j++) box(g, 0, h + 0.07 + 0.051 * j, 0.014, 0.79, 0.023, 0.042, 0x687777)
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
    else if (type === 'lockers') {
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
        box(g, x + 0.144, 1.035, 0.29, 0.102, 0.213, 0.023, 0x354143)
        box(g, x + 0.144, 1.058, 0.304, 0.059, 0.093, 0.009, rubber)
        rod(g, [x + 0.144, 0.975, 0.297], [x + 0.144, 0.975, 0.319], 0.023, steel)
        box(g, x + 0.144, 0.975, 0.32, 0.004, 0.019, 0.004, rubber)
        box(g, x + 0.144, 1.07, 0.32, 0.068, 0.018, 0.036, steel)
        label(g, x, 1.466, 0.287, 0.133, 0.05, String(i + 4).padStart(2, '0'), 'ivory')
      }
    } else if (type === 'painting') {
      const size = 1.38 + rng() * 0.42
      shade(g, 0, 1.94, -0.028, size * 1.25, size * 1.25)
      frame(g, 1.97, 0.012, size, Math.floor(rng() * 6))
    }
  }
  for (const goal of w.goals) {
    await budget()
    const { x, z, dir, i } = goal
    if (index === 1) {
      // The key ring can be reached from any approach to its room.
      await floatRing(goal.x, goal.z, goal)
      continue
    }
    const g = group(flat, x, goal.y, z, dir),
      m = group(moving, x, goal.y + 1.38, z, dir)
    const action = group(m, 0, 0, 0)
    if (index === 0) shade(g, 0, 1.18, -0.405, 0.44, 3.2)
    if (index === 2) shade(g, 0.014, 1.69, -0.406, 1.27, 2.02, 'bell')
    if (index === 3) shade(g, 0.015, 1.368, -0.405, 0.894, 1.38)
    if (index === 4) shade(g, 0, 1.682, -0.403, 2.291, 2.291)
    if (index === 0) {
      rod(g, [0, 0, -0.19], [0, 2.38, -0.19], 0.105, 0x6a3730)
      rod(g, [0, 0.276, -0.19], [0, 0.276, 2.65], 0.048, copper)
      for (const h of [0.84, 2.1]) rod(g, [0, h, -0.41], [0, h, -0.18], 0.049, enamel)
      rod(action, [0, 0, 0.053], [0, 0, 0.18], 0.073, brass)
      for (const y of [0.25, 1.2, 1.58, 2.26]) rod(g, [0, y, -0.19], [0, y + 0.086, -0.19], 0.155, steel)
      rod(g, [0, 1.38, -0.26], [0, 1.38, 0.13], 0.084, enamel)
      torus(action, 0, 0, 0.118, 0.324, 0.044, red)
      for (let j = 0; j < 6; j++)
        rod(
          action,
          [0, 0, 0.118],
          [Math.cos((j * tau) / 6) * 0.3, Math.sin((j * tau) / 6) * 0.3, 0.118],
          0.023,
          red,
        )
      label(g, 0, 2.57, -0.365, 0.95, 0.32, 'VALVE 0' + (i + 1), 'red')
    } else if (index === 2) {
      // A spun bell shell with an inner wall, rolled sound bow and an oak yoke.
      bevel(g, 0, 2.02, -0.389, 0.41, 0.69, 0.065, 0.016, 0x523424)
      bevel(g, 0, 2.116, -0.126, 0.133, 0.107, 0.606, 0.013, 0x67432a)
      rod(g, [0, 1.76, -0.363], [0, 2.08, 0.039], 0.036, bronze)
      for (const a of [-1, 1]) {
        for (const y of [1.745, 2.294]) anchor(g, a * 0.137, y, -0.365, 0.037)
        rod(g, [a * 0.103, 2.13, 0], [a * 0.103, 1.935, 0], 0.021, bronze)
      }
      rod(g, [-0.136, 1.955, 0], [0.136, 1.955, 0], 0.026, steel)
      action.position.y = 0.575
      const shell = group(action, 0, -0.575, 0)
      const profile = [
        [0.04, 0.46],
        [0.071, 0.454],
        [0.12, 0.433],
        [0.146, 0.402],
        [0.155, 0.37],
        [0.156, 0.309],
        [0.172, 0.22],
        [0.2, 0.133],
        [0.243, 0.075],
        [0.286, 0.044],
        [0.291, 0.029],
        [0.287, 0.014],
        [0.27, 0.011],
        [0.215, 0.06],
        [0.173, 0.126],
        [0.14, 0.215],
        [0.124, 0.296],
        [0.116, 0.38],
        [0.071, 0.413],
        [0.037, 0.42],
      ]
      part(
        shell,
        new T.LatheGeometry(
          profile.map(([r, y]) => new T.Vector2(r, y)),
          72,
        ),
        0,
        0,
        0,
        brass,
      )
      for (const [r, y] of [
        [0.155, 0.338],
        [0.16, 0.306],
        [0.234, 0.09],
        [0.277, 0.049],
      ])
        torus(shell, 0, y, 0, r, 0.0057, bronze).rotation.x = half
      torus(shell, 0, 0.502, 0, 0.057, 0.015, brass)
      rod(shell, [0, 0.466, 0], [0, -0.094, 0], 0.0145, enamel)
      part(shell, sphereGeo, 0, -0.014, 0, bronze).scale.setScalar(0.05)
      tube(
        shell,
        [
          [0, -0.075, 0],
          [0.009, -0.15, 0],
          [-0.021, -0.251, 0.015],
          [0, -0.352, 0.027],
        ],
        0.011,
        0x9d7642,
      )
      part(shell, sphereGeo, 0, -0.36, 0.027, 0x62402a).scale.set(0.032, 0.068, 0.032)
      label(g, 0, 2.704, -0.4, 1.15, 0.42, ['I  DAWN', 'II  NOON', 'III  DUSK'][i])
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
    const lightY = [0.655, 0, 1.041, 0.423, 1.355][index]
    const lightZ = [-0.046, 0, -0.348, 0.021, -0.35][index]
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
    let angle, ringTime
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
      if (index === 2) {
        if (done && ringTime == null) ringTime = t
        const elapsed = t - (ringTime ?? t)
        action.rotation.z = 0.29 * Math.sin(elapsed * 8.6) * Math.exp(-elapsed * 1.63)
      } else if (index === 3) action.rotation.x = -angle * 0.422
      else action.rotation.z = angle
    })
  }
  if (index < 5) {
    const gate = group(moving, ex, 0, bottom)
    for (let i = -6; i <= 6; i++) rod(gate, [i * 0.21, 0, 0], [i * 0.21, 2.98, 0], 0.023, steel)
    for (const y of [0.1, 1.18, 2.93]) box(gate, 0, y, 0, 2.74, 0.073, 0.064, enamel)
    label(gate, 0, 1.56, 0.04, 1.01, 0.38, index === 1 ? 'LOCKED' : 'STAIRS', 'red')
    await batch(gate)
    dynamic.push((p) => {
      gate.position.y = 3.1 * p.open
      gate.visible = p.open < 0.999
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
    for (let i = 0; i < 8; i++) bevel(threshold, 0, 0.008, -i * 0.886, 2.45, 0.036, 0.87, 0.014, 0xf0e3c6)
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
  return (p, t, dt) => {
    for (const update of dynamic) update(p, t, dt)
  }
}
