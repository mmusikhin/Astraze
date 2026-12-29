import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { random } from './layout.js'
import { RUN, STEP, N } from './world.js'

const brass = 0xd6994e,
  steel = 0x9ca6a6,
  enamel = 0x354549,
  red = 0xc02615
const half = Math.PI * 0.5,
  tau = Math.PI * 2
const hue = ['#f18b72', '#efbf48', '#9c76c8']
function decal(label, style) {
  const c = document.createElement('canvas'),
    ctx = c.getContext('2d')
  c.width = 512
  c.height = style === 'art' || style === 'sun' ? 512 : 192
  ctx.fillStyle = style === 'red' ? '#bc2319' : style === 'blue' ? '#154149' : '#eee7dd'
  ctx.fillRect(0, 0, c.width, c.height)
  if (style === 'art' || style === 'sun') {
    const g = ctx.createLinearGradient(0, 100, 0, 410)
    g.addColorStop(0, '#ffefe1')
    g.addColorStop(0.9, hue[label])
    g.addColorStop(1, '#c46748')
    ctx.beginPath()
    ctx.arc(256, 256, 140, 0, tau)
    ctx.clip()
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 512, 512)
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = 'rgba(117,40,59,.074)'
      ctx.beginPath()
      ctx.moveTo(0, 230 + i * 38)
      ctx.quadraticCurveTo(300, 330 + i * 30, 512, 154 + i * 36)
      ctx.lineTo(512, 512)
      ctx.lineTo(0, 512)
      ctx.fill()
    }
    const dots = random(527)
    for (let i = 0; i < 13000; i++) {
      ctx.fillStyle = i % 3 ? '#fff1' : '#2101'
      ctx.fillRect(dots() * 512, dots() * 512, 2, 2)
    }
  } else {
    ctx.strokeStyle = '#fff9'
    ctx.lineWidth = 4
    ctx.strokeRect(10, 10, 492, 172)
    ctx.fillStyle = 'white'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = 'bold ' + (label.length > 8 ? 57 : label.length > 5 ? 70 : 118) + 'px Arial'
    ctx.fillText(label, 256, 103, 450)
  }
  const texture = new T.CanvasTexture(c)
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

export function decorate(scene, w, uniforms) {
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
  const lit = new T.MeshBasicMaterial({ vertexColors: true })
  const boxGeo = new T.BoxGeometry(),
    sphereGeo = new T.SphereGeometry(1, 16, 10),
    cylGeo = new T.CylinderGeometry(1, 1, 1, 12)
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
    return part(g, new T.TorusGeometry(r, width, 10, 36), x, y, z, color)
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
  }
  // Bake transforms and colours together. Separate moving subassemblies stay independent.
  function batch(g) {
    g.updateWorldMatrix(true, true)
    const inv = g.matrixWorld.clone().invert(),
      bins = new Map()
    g.traverse((o) => {
      if (!o.isMesh) return
      const geo = o.geometry.clone()
      geo.applyMatrix4(new T.Matrix4().multiplyMatrices(inv, o.matrixWorld))
      if (o.userData.tint) {
        const c = new Float32Array(geo.attributes.position.count * 3)
        for (let i = 0; i < c.length; i += 3) o.userData.tint.toArray(c, i)
        geo.setAttribute('color', new T.BufferAttribute(c, 3))
      }
      if (!bins.has(o.material)) bins.set(o.material, [])
      bins.get(o.material).push(geo)
    })
    g.clear()
    for (const [mat, list] of bins) {
      const o = new T.Mesh(mergeGeometries(list), mat)
      g.add(o)
      for (const geo of list) geo.dispose()
    }
  }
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
    box(g, 0, 0, 0.002, a, b, 0.023, new T.Color(...light.tint).multiplyScalar(gain), true)
    if (vertical) {
      for (const side of [-1, 1]) box(g, side * a * 0.267, 0, 0.026, 0.036, b, 0.04, steel)
      box(g, 0, b * 0.2, 0.027, a, 0.046, 0.048, steel)
      box(g, 0, -b * 0.5, 0.038, a + 0.26, 0.068, 0.23, 0xcbc8bb)
    }
  }
  function floatRing(x, z, key = false) {
    const g = group(moving, x, f.water + 0.09, z)
    torus(g, 0, 0, 0, 0.395, 0.126, key ? 0xfd381a : index === 1 ? 0x084f83 : 0xb45a31).rotation.x = half
    for (let j = 0; j < 4; j++) {
      const band = part(g, new T.TorusGeometry(0.395, 0.128, 10, 6, 0.37), 0, 0, 0, 0xe9e5db)
      band.rotation.set(half, 0, j * half)
    }
    if (key) {
      const k = group(g, 0, 0.17, 0, 0.55)
      torus(k, 0, 0, 0, 0.125, 0.032, 0xfdd580)
      rod(k, [0, 0.1, 0], [0, 0.49, 0], 0.035, brass)
      box(k, 0.055, 0.46, 0, 0.13, 0.06, 0.055, brass)
      box(k, 0.048, 0.36, 0, 0.11, 0.053, 0.055, brass)
    }
    batch(g)
    const phase = rng() * tau
    dynamic.push((p, t, dt) => {
      if (key && p.done[0]) g.visible = false
      const dx = x - p.x,
        dz = z - p.z,
        d = Math.hypot(dx, dz)
      const push = key ? 0 : Math.max(0, 1.08 - d)
      g.position.set(
        x + (push * dx) / (d + 0.001),
        uniforms.water.value + 0.09 + 0.026 * Math.sin(2 * t + phase),
        z + (push * dz) / (d + 0.001),
      )
      g.rotation.set(0.05 * Math.cos(t + phase), phase + t * 0.104, 0.064 * Math.sin(t * 1.6) + push * 0.19)
    })
  }
  for (const s of w.props) {
    const { type, x, z, dir } = s
    if (type === 'ring') {
      floatRing(x, z)
      continue
    }
    if (type === 'pipe') {
      const [a, b] = s.a,
        [c, d] = s.b
      rod(flat, [a, 0.515, b], [c, 0.515, d], 0.061, 0xb32c1a)
      for (let j = 0; j < 4; j++) {
        const t = (j + 0.5) / 4,
          dx = c - a,
          dz = d - b
        rod(
          flat,
          [a + dx * t, 0.515, b + dz * t],
          [a + dx * (t + 0.012), 0.515, b + dz * (t + 0.012)],
          0.075,
          0x922418,
        )
        rod(flat, [a + dx * t, 0, b + dz * t], [a + dx * t, 0.51, b + dz * t], 0.04, enamel)
      }
      continue
    }
    if (type === 'bush') continue
    const g = group(flat, x, 0, z, dir)
    if (type === 'ladder') {
      for (const side of [-1, 1]) {
        rod(g, [side * 0.28, 0, 0.28], [side * 0.28, 3.8, 0.28], 0.036, steel)
        for (const y of [0.22, 2.1, 3.78]) rod(g, [side * 0.28, y, 0], [side * 0.28, y, 0.28], 0.032, steel)
      }
      for (let i = 0; i < 12; i++)
        rod(g, [-0.28, i * 0.31 + 0.21, 0.28], [0.28, i * 0.31 + 0.21, 0.28], 0.027, steel)
    } else if (type === 'mark') label(g, 0, 1.71, 0, 0.71, 0.26, ['0.5 M', '0.4 M', '0.2 M'][index])
    else if (type === 'notice') label(g, 0, 1.86, 0, 0.88, 0.34, 'STAFF ONLY', 'red')
    else if (type === 'exitSign') label(g, 0, 2.38, 0, 0.71, 0.27, 'EXIT', 'red')
    else if (type === 'lockers') {
      box(g, 0, 0.94, 0, 3.31, 1.88, 0.5, 0x2f484b)
      for (let i = -3; i <= 3; i++) {
        box(g, i * 0.46, 0.96, 0.26, 0.448, 1.79, 0.05, rng() < 0.5 ? 0x83989a : 0x9badac)
        box(g, i * 0.46 + 0.14, 1.05, 0.302, 0.042, 0.14, 0.035, 0x473d33)
        for (let j = 0; j < 4; j++) box(g, i * 0.46, 1.56 + j * 0.042, 0.29, 0.26, 0.017, 0.01, enamel)
      }
    } else if (type === 'painting') {
      box(g, 0, 2.04, 0.02, 1.55, 1.55, 0.09, 0x453731)
      label(g, 0, 2.04, 0.068, 1.49, 1.49, Math.floor(rng() * 3), 'art')
    } else if (type === 'skylight') {
      for (let i = -1; i <= 1; i++) box(g, i * s.a * 0.57, s.h + 0.18, 0, 0.053, 0.12, 2 * s.a, 0x847968)
      box(g, 0, s.h + 0.19, 0, 2 * s.a, 0.117, 0.05, 0x847968)
    } else if (type === 'capital') {
      for (const y of [0.09, s.h - 0.1]) box(g, 0, y, 0, 0.72, 0.2, 0.72, 0xe9e6d9)
    } else if (type === 'beam') {
      box(g, 0, 5.51, 0, 0.23, 0.26, 6.1, 0xece7db)
      for (const a of [-1, 1]) box(g, 0, 5.34, a * 2.23, 1.25, 0.25, 0.32, 0xe9e5db)
    }
  }
  for (const goal of w.goals) {
    const { x, z, dir, i } = goal
    if (index === 1) {
      // The key ring can be reached from any approach to its room.
      floatRing(goal.x, goal.z, true)
      continue
    }
    const g = group(flat, x, 0, z, dir),
      m = group(moving, x, 1.38, z, dir)
    const action = group(m, 0, 0, 0)
    if (index === 0) {
      rod(g, [0, 0, -0.19], [0, 2.38, -0.19], 0.105, 0x6a3730)
      rod(g, [0, 0.515, 0], [0, 0.515, 2.65], 0.061, 0xb32c1a)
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
      box(g, 0, 2.17, -0.12, 0.42, 0.09, 0.56, brass)
      part(action, new T.CylinderGeometry(0.085, 0.292, 0.42, 26), 0, 0.22, 0, brass)
      torus(action, 0, 0.012, 0, 0.28, 0.036, brass).rotation.x = half
      rod(action, [0, 0.31, 0], [0, -0.097, 0], 0.027, enamel)
      part(action, sphereGeo, 0, -0.086, 0, brass).scale.setScalar(0.074)
      rod(action, [0, 0.43, 0], [0, 0.78, 0], 0.037, brass)
      label(g, 0, 2.55, -0.365, 1.15, 0.42, ['I  DAWN', 'II  NOON', 'III  DUSK'][i])
    } else if (index === 3) {
      box(g, 0, 1.4, -0.17, 0.57, 0.97, 0.29, enamel)
      box(g, 0, 1.4, 0, 0.3, 0.64, 0.06, 0x1d201c)
      for (const a of [-1, 1]) rod(action, [a * 0.09, 0, 0.05], [a * 0.09, -0.19, 0.25], 0.022, steel)
      rod(action, [-0.19, -0.19, 0.25], [0.19, -0.19, 0.25], 0.051, red)
      label(g, 0, 2.16, -0.37, 0.91, 0.35, 'POWER', 'red')
    } else {
      m.position.y = 1.72
      box(g, 0, 1.72, -0.29, 1.98, 1.98, 0.16, brass)
      label(g, 0, 1.72, -0.195, 1.87, 1.87, i, 'sun')
      for (let j = -2; j <= 2; j++) {
        const theta = half + j * 0.34
        rod(
          action,
          [0.56 * Math.cos(theta), 0.56 * Math.sin(theta), -0.17],
          [0.8 * Math.cos(theta), 0.8 * Math.sin(theta), -0.17],
          0.026,
          brass,
        )
      }
    }
    batch(action)
    const glow = new T.Mesh(new T.SphereGeometry(0.052, 12, 8), new T.MeshBasicMaterial())
    glow.position.set(0, index === 4 ? 1.14 : 0.625, index === 4 ? -0.24 : 0.01)
    m.add(glow)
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
      if (index === 2) action.rotation.z = done ? Math.sin(9 * t) * 0.12 : 0
      else action.rotation.z = angle
    })
  }
  if (index < 5) {
    const gate = group(moving, ex, 0, bottom)
    for (let i = -6; i <= 6; i++) rod(gate, [i * 0.21, 0, 0], [i * 0.21, 2.98, 0], 0.023, steel)
    for (const y of [0.1, 1.18, 2.93]) box(gate, 0, y, 0, 2.74, 0.073, 0.064, enamel)
    label(gate, 0, 1.56, 0.04, 1.01, 0.38, index === 1 ? 'LOCKED' : 'STAIRS', 'red')
    batch(gate)
    dynamic.push((p) => {
      gate.position.y = 3.1 * p.open
      gate.visible = p.open < 0.999
    })
    for (const side of [-1, 1]) {
      const x = ex + side * 1.21
      rod(flat, [x, 0.97, bottom], [x, N * STEP + 0.97, bottom - RUN * N], 0.038, steel)
      for (let i = 0; i <= N; i += 4)
        rod(flat, [x, i * STEP, bottom - i * RUN], [x, i * STEP + 0.97, bottom - i * RUN], 0.023, steel)
    }
    label(flat, ex, 2.84, bottom + 0.164, 0.83, 0.3, 'UP  ' + (index + 2))
  } else {
    for (const sign of [-1, 1]) box(flat, ex + sign * 1.35, 1.5, bottom, 0.11, 3, 0.17, brass)
    box(flat, ex, 1.5, bottom - 0.04, 2.72, 3, 0.13, new T.Color(14, 14, 14), true)
  }
  batch(flat)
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
