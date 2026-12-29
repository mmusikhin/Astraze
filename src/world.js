import { S, floors, point, directions, random, roomsFor, route } from './layout.js'

export const STEP = 0.16,
  RUN = 0.32,
  N = 16,
  R = S / 2
const up = [0, 1, 0],
  down = [0, -1, 0]
const mul = (a, b) => a.map((v) => v * b)
const dist = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]))

export function makeWorld(index) {
  const f = floors[index],
    H = f.height,
    wet = index < 3,
    garden = index >= 4,
    roof = index === 5
  const rng = random(827 + index),
    rooms = roomsFor(f)
  const faces = [],
    lights = [],
    blocks = [],
    props = [],
    fields = [],
    goals = []
  const wall = wet ? 0 : garden ? (roof ? 2 : 3) : 2,
    ground = wet ? 1 : garden ? 4 : 6
  const sky = roof
    ? [0.39, 0.54, 0.79]
    : garden
      ? [0.81, 0.93, 1.15]
      : index === 2
        ? [0.56, 0.74, 0.92]
        : [0, 0, 0]
  const sun = roof
    ? [2.85, 2.52, 1.78]
    : garden
      ? [3.05, 2.47, 1.73]
      : index === 2
        ? [2.4, 2.25, 1.68]
        : [0, 0, 0]
  const axis = [0.73, 1, -0.38]
  function face(p, n, m = wall) {
    faces.push({ p, n, m })
  }
  function slab(x, z, y, w, l, m, normal = up) {
    face(
      [
        [x - w / 2, y, z - l / 2],
        [x + w / 2, y, z - l / 2],
        [x + w / 2, y, z + l / 2],
        [x - w / 2, y, z + l / 2],
      ],
      normal,
      m,
    )
  }
  function block(x, z, w, l, gate = false) {
    blocks.push({ x, z, w: w / 2, l: l / 2, gate })
  }
  function lamp(c, u, v, n, color, power, kind = 'panel') {
    lights.push({ c, u, v, n, color: mul(color, power), tint: color, kind })
  }
  function wallStrip(a, b, y, h, n, m = wall) {
    face(
      [
        [a[0], y, a[1]],
        [b[0], y, b[1]],
        [b[0], h, b[1]],
        [a[0], h, a[1]],
      ],
      n,
      m,
    )
  }
  function pier(x, z, r, h, round, m = wall) {
    const sides = round ? 28 : 4,
      radius = round ? r : r * Math.SQRT2
    const corner = (t) => [x + radius * Math.cos(t), z + radius * Math.sin(t)]
    for (let i = 0; i < sides; i++) {
      const t = (2 * Math.PI * i) / sides
      wallStrip(
        corner(t - Math.PI / sides),
        corner(t + Math.PI / sides),
        0,
        h,
        [Math.cos(t), 0, Math.sin(t)],
        m,
      )
    }
    block(x, z, 2 * r, 2 * r)
    if (roof) props.push({ type: 'capital', x, z, h, r })
  }
  function portal(r, d) {
    const { id, x, z, kind, links } = r,
      dest = links[d]
    const [dx, dz] = directions[d],
      n = [-dx, 0, -dz],
      u = [-dz, 0, dx]
    const exit = id === f.end && d === 0,
      neighbor = rooms[dest]
    const loc = (s, y, t = -0.14) => [x + dx * (R + t) - dz * s, y, z + dz * (R + t) + dx * s]
    const line = (left, right, y, h) => face([loc(left, y), loc(right, y), loc(right, h), loc(left, h)], n)
    const solid = (left, right) => {
      if (right - left <= 0.001) return
      line(left, right, 0, H)
      const [cx, , cz] = loc((left + right) * 0.5, 0, 0)
      block(cx, cz, dx ? 0.28 : right - left, dx ? right - left : 0.28)
    }
    if (!dest && !exit) {
      solid(-R, R)
      if (roof) slab(x + dx * (R - 0.07), z + dz * (R - 0.07), H, dx ? 0.14 : S, dx ? S : 0.14, 2)
      const isGoal = f.goals.indexOf(id)
      const target = isGoal >= 0 && r.fitting === d
      if (target) {
        const [gx, , gz] = loc(0, 0, -0.55)
        const offset = index === 1 ? 1.62 : 0
        goals.push({ i: isGoal, x: gx - dx * offset, z: gz - dz * offset, d, id, dir: Math.atan2(-dx, -dz) })
        if (index !== 1) block(gx, gz, 0.34, 0.34)
      }
      const prop = (type, s = 0, offset = 0.17) => {
        const [px, , pz] = loc(s, 0, -offset)
        props.push({ type, x: px, z: pz, d, id, dir: Math.atan2(-dx, -dz) })
      }
      if (target || id === f.end) return
      if (roof) {
        if (rng() < 0.24 || r.links.filter(Boolean).length === 1) prop('exitSign', rng() - 0.5)
      } else if (!wet && index === 3) {
        if (rng() < 0.26) {
          prop('lockers', 0, 0.41)
          const [px, , pz] = loc(0, 0, -0.4)
          block(px, pz, dx ? 0.58 : 3.3, dx ? 3.3 : 0.58)
        } else if (rng() < 0.19) prop('notice')
      } else if (garden) {
        if (rng() < 0.39) prop('painting')
      } else if (rng() < 0.115 && kind !== 'arcade') prop(rng() > 0.5 ? 'ladder' : 'mark')
      return
    }
    const arcade = kind === 'arcade' || neighbor?.kind === 'arcade'
    const wide =
      kind === 'atrium' || neighbor?.kind === 'atrium' || kind === 'court' || neighbor?.kind === 'court'
    const seed = (Number(id) + Number(dest || 0) + index * 4) % 9
    const lane = kind === 'lane' || neighbor?.kind === 'lane'
    const a = exit
      ? 1.38
      : arcade
        ? 1.95
        : wide
          ? 2.74
          : roof
            ? 1.38 + (seed % 4) * 0.43
            : lane
              ? 2.54
              : 1.04 + (seed % 4) * 0.34
    if (dest) {
      const widths = (r.widths ??= [])
      widths[d] = a * 2
    }
    const arch = !exit && (arcade || index === 0 || index === 2 || (index === 4 && seed % 3 === 0))
    let shoulder = arch
      ? Math.min(H - a - 0.2, arcade ? 2.28 : 1.9)
      : exit
        ? 3
        : roof
          ? H
          : wide
            ? H - 0.15
            : index === 3
              ? 2.43
              : 3.14
    if (roof && !exit) shoulder = H
    solid(-R, -a)
    solid(a, R)
    if (arch) {
      const pieces = 36
      const edge = (i) => {
        const theta = (i * Math.PI) / pieces
        return [a * Math.cos(theta), shoulder + a * Math.sin(theta)]
      }
      for (let i = 0; i < pieces; i++) {
        const [l, h] = edge(i + 1),
          [b, k] = edge(i)
        face([loc(l, h), loc(b, k), loc(b, H), loc(l, H)], n)
        if (d <= 1) {
          const c = -Math.cos(((i + 0.5) * Math.PI) / pieces)
          face(
            [loc(l, h), loc(b, k), loc(b, k, 0.14), loc(l, h, 0.14)],
            [u[0] * c, -Math.sin(((i + 0.5) * Math.PI) / pieces), u[2] * c],
          )
        }
      }
    } else if (shoulder < H) {
      line(-a, a, shoulder, H)
      if (exit || d <= 1)
        face([loc(-a, shoulder), loc(a, shoulder), loc(a, shoulder, 0.14), loc(-a, shoulder, 0.14)], down)
    }
    if (exit || d <= 1) {
      for (const sign of [-1, 1])
        face(
          [loc(a * sign, 0), loc(a * sign, 0, 0.14), loc(a * sign, shoulder, 0.14), loc(a * sign, shoulder)],
          mul(u, -sign),
        )
    }
    if (!exit && roof) {
      for (const sign of [-1, 1])
        slab(
          ...(dx
            ? [x + dx * (R - 0.07), z + (sign * (R + a)) / 2, H, 0.14, R - a, 2]
            : [x + (sign * (R + a)) / 2, z + dz * (R - 0.07), H, R - a, 0.14, 2]),
        )
    }
    if (dest && index === 0 && d <= 1 && r.pipe?.has(dest)) {
      props.push({ type: 'pipe', a: [x, z], b: point(dest) })
    }
  }
  for (const id of f.goals) {
    const r = rooms[id]
    r.fitting = directions.findIndex((v, i) => !r.links[i])
    if (index === 0) {
      const path = route(rooms, '33', id)
      path.forEach((v, i) => {
        const s = (rooms[v].pipe ??= new Set())
        s.add(path[i - 1])
        s.add(path[i + 1])
      })
    }
  }
  for (const r of Object.values(rooms)) {
    const { x, z, kind, id } = r,
      goal = f.goals.includes(id),
      end = id === f.end
    const hasPlants = garden || (index === 3 && (kind === 'lobby' || id === '56' || end))
    r.floor = faces.length
    slab(x, z, 0, S, S, hasPlants ? 4 : ground)
    if (hasPlants) fields.push(r)
    for (let i = 0; i < 4; i++) portal(r, i)
    if (kind === 'atrium' || kind === 'court' || kind === 'well') {
      const round = kind !== 'atrium' || index === 2
      for (const a of [-1, 1])
        for (const b of [-1, 1]) {
          pier(x + a * 2.22, z + b * 2.22, index === 0 ? 0.34 : 0.24, roof ? 5.4 : H, round)
        }
    }
    if (roof) {
      if (kind === 'court') {
        for (let i = -2; i <= 2; i++) {
          props.push({ type: 'beam', x: x + i * 1.25, z })
          slab(x + i * 1.25, z, 5.51, 0.23, 6.1, 2, down)
        }
      }
      if (rng() < 0.4) props.push({ type: 'bush', x: x + 2.55, z: z - 2.52 })
      continue
    }
    const hole = (index === 2 || garden) && (kind || goal || end || rng() < 0.28)
    if (hole) {
      const a = kind === 'court' ? 2.55 : kind === 'well' ? 1.5 : 1.97
      for (const sign of [-1, 1]) {
        slab(x + sign * (R + a) * 0.5, z, H, R - a, S, wall, down)
        slab(x, z + sign * (R + a) * 0.5, H, 2 * a, R - a, wall, down)
        wallStrip([x - a, z + a * sign], [x + a, z + a * sign], H, H + 0.6, [0, 0, -sign])
        wallStrip([x + a * sign, z - a], [x + a * sign, z + a], H, H + 0.6, [-sign, 0, 0])
      }
      for (let j = -1; j <= 1; j++) slab(x + j * a * 0.57, z, H + 0.18, 0.08, a * 2, wall, down)
      slab(x, z, H + 0.19, a * 2, 0.09, wall, down)
      props.push({ type: 'skylight', x, z, h: H, a })
    } else slab(x, z, H, S, S, index === 3 ? 5 : wall, down)
    const warm = [1, 0.77, 0.49],
      ice = [0.6, 0.84, 1],
      jade = [0.57, 1, 0.87]
    if (index === 0 && kind === 'arcade') {
      const tint = id === '35' ? [1, 0.86, 0.54] : [0.71, 1, 0.91]
      lamp(
        [x + R - 0.22, 2.65, z],
        [0, 0, 1.12],
        [0, 1.99, 0],
        [-1, 0, 0],
        tint,
        id === '35' ? 48 : 18,
        'window',
      )
    } else if (index === 1 && kind === 'lane') {
      for (const off of [-1.6, 1.6]) lamp([x, H - 0.11, z + off], [1, 0, 0], [0, 0, 0.67], down, ice, 16)
    } else if (!hole) {
      const dim = index === 0 && !(kind || goal || end)
      const color =
        end || goal
          ? warm
          : index === 0
            ? kind === 'well'
              ? ice
              : jade
            : index === 1
              ? ice
              : index === 3
                ? warm
                : [1, 0.8, 0.68]
      if (dim && rng() < 0.48) {
        lamp([x, H - 0.13, z], [0.63, 0, 0], [0, 0, 0.08], down, ice, 1.6, 'strip')
      } else
        lamp(
          [x, H - 0.09, z],
          [kind ? 1.13 : 0.66, 0, 0],
          [0, 0, kind ? 0.9 : 0.46],
          down,
          color,
          goal ? 35 : end ? 39 : dim ? 5 : index === 3 ? 9 : kind ? 22 : 14,
        )
    }
    if (wet && !goal && !end && kind !== 'arcade' && (rng() < 0.15 || (id === f.start && index === 1))) {
      props.push({ type: 'ring', x: x + 1.24, z: z - 1.35, id })
    }
    if (index === 3 && kind === 'lobby') props.push({ type: 'bush', x: x - 2.56, z: z - 2.4 })
  }
  const [ex, ez] = point(f.end),
    width = 1.38,
    bottom = ez - R,
    top = bottom - RUN * N
  block(ex, bottom, 2 * width, 0.25, true)
  if (!roof) {
    const peak = H + 2.65
    for (const sign of [-1, 1]) {
      const x = ex + sign * width
      wallStrip([x, bottom], [x, top - 1.4], 0, peak, [-sign, 0, 0])
      block(x + sign * 0.09, (bottom + top - 1.4) / 2, 0.18, bottom - top + 1.4)
    }
    slab(ex, (bottom + top - 1.4) / 2, peak, width * 2, bottom - top + 1.4, wall, down)
    wallStrip([ex - width, top - 1.4], [ex + width, top - 1.4], 0, peak, [0, 0, 1])
    wallStrip([ex - width, bottom], [ex + width, bottom], 3, peak, [0, 0, -1])
    block(ex, top - 1.4, width * 2, 0.15)
    for (let i = 0; i < N; i++) {
      const z = bottom - i * RUN
      wallStrip([ex - width, z], [ex + width, z], i * STEP, (i + 1) * STEP, [0, 0, 1], wet ? 0 : 2)
      slab(ex, z - RUN / 2, (i + 1) * STEP, width * 2, RUN, wet ? 0 : 6)
    }
    slab(ex, top - 0.7, N * STEP, width * 2, 1.4, wet ? 0 : 6)
    lamp([ex, 4.27, top - 1.31], [1.26, 0, 0], [0, 1.67, 0], [0, 0, 1], [1, 0.93, 0.73], 87, 'window')
  }
  goals.sort((a, b) => a.i - b.i)
  return { index, f, rooms, faces, lights, blocks, fields, goals, props, ex, bottom, top, axis, sky, sun }
}

// Allocate each patch a one-texel guard band. Keep this identical at bake and run time.
export function pack(faces) {
  const width = 1536,
    density = 8
  const patches = faces
    .map((q) => {
      const [a, b, c, d] = q.p
      q.w = Math.max(2, Math.round(Math.max(dist(a, b), dist(c, d)) * density))
      q.h = Math.max(2, Math.round(Math.max(dist(a, d), dist(c, b)) * density))
      return q
    })
    .sort((a, b) => b.h - a.h)
  let x = 0,
    y = 0,
    h = 0
  for (const p of patches) {
    if (x + p.w + 2 > width) {
      y += h
      x = h = 0
    }
    p.x = x + 1
    p.y = y + 1
    x += p.w + 2
    h = Math.max(h, p.h + 2)
  }
  return [width, y + h]
}
