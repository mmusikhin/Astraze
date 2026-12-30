import { S, floors, point, directions, random, roomsFor, route } from './layout.js'

export const STEP = 0.16,
  RUN = 0.32,
  N = 16,
  R = S / 2,
  HALL = 12.8
// The same section and sun azimuth drive the ceiling cuts and the mist pass.
export const slot = { x: 1.55, z: -0.57, halfX: 1.24, halfZ: 0.87, depth: 1.22 }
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
    goals = [],
    ramps = []
  // The reflecting baths occupy the low bays, with two tiled risers up to the promenade.
  const pools = new Set('56 55 54 44 34 32 23 14 15 05 51 41 21 42 61'.split(' '))
  for (const r of Object.values(rooms)) r.y = index === 2 && !pools.has(r.id) ? 0.32 : 0
  const ledges = []
  const start = rooms[f.start]
  const entry = index
    ? { x: start.x, z: start.z + R, height: index === 1 ? 0.48 : index === 2 ? 0.32 : 0 }
    : null
  const wall = wet ? 0 : garden ? (roof ? 2 : 3) : 2,
    ground = wet ? 1 : garden ? 4 : 6
  const sky = roof
    ? [0.39, 0.54, 0.79]
    : garden
      ? [0.81, 0.93, 1.15]
      : index === 2
        ? [0.56, 0.74, 0.92]
        : index === 0
          ? [0.24, 0.3, 0.295]
          : [0, 0, 0]
  const sun = roof
    ? [2.85, 2.52, 1.78]
    : garden
      ? [3.05, 2.47, 1.73]
      : index === 2
        ? [2.4, 2.25, 1.68]
        : index === 0
          ? [4.85, 4.58, 3.41]
          : [0, 0, 0]
  const axis = index === 0 ? [0.54, 1, 0.3] : [0.73, 1, -0.38]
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
      if (round) {
        const span =
          Math.round((2 * Math.PI * radius) / (index === 0 ? 0.2 : 0.16)) * (index === 0 ? 0.2 : 0.16)
        faces.at(-1).wrap = [0, 1, 1, 0].map((j, k) => [((i + j) * span) / sides, k < 2 ? 0 : h])
      }
      if (round)
        faces.at(-1).corners = faces.at(-1).p.map(([px, , pz]) => [(px - x) / radius, 0, (pz - z) / radius])
    }
    block(x, z, 2 * r, 2 * r)
  }
  function portal(r, d) {
    const { id, x, z, kind, links } = r,
      dest = links[d]
    const [dx, dz] = directions[d],
      n = [-dx, 0, -dz],
      u = [-dz, 0, dx]
    const incoming = entry && id === f.start && d === 2,
      exit = (id === f.end && d === 0) || incoming,
      neighbor = rooms[dest]
    const loc = (s, y, t = -0.14) => [x + dx * (R + t) - dz * s, y, z + dz * (R + t) + dx * s]
    const line = (left, right, y, h) => {
      face([loc(left, y), loc(right, y), loc(right, h), loc(left, h)], n)
      // The last 14 cm of each return is hidden behind the perpendicular wall.
      // Avoid filtering light from the sealed cavity into the visible corner.
      if (!roof && Math.abs(left) === R) faces.at(-1).trimStart = true
      if (!roof && Math.abs(right) === R) faces.at(-1).trimEnd = true
    }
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
        goals.push({
          i: isGoal,
          y: r.y,
          x: gx - dx * offset,
          z: gz - dz * offset,
          d,
          id,
          dir: Math.atan2(-dx, -dz),
        })
        if (index !== 1) {
          const width = [0.91, 0, 0.86, 0.68, 1.58][index]
          const depth = [0.65, 0, 0.48, 0.57, 0.25][index]
          const [cx, , cz] = loc(0, 0, -0.14 - depth / 2)
          block(cx, cz, dx ? depth : width, dx ? width : depth)
        }
      }
      const prop = (type, s = 0, offset = 0.17) => {
        const [px, , pz] = loc(s, 0, -offset)
        props.push({ type, x: px, y: r.y, z: pz, d, id, dir: Math.atan2(-dx, -dz) })
      }
      if (target && index === 1) {
        prop('keyWall', 0, 0.146)
        return
      }
      if (target || (kind === 'arcade' && !(id === '36' && d === 3))) return
      if (id === f.end) {
        if (!roof && d === 1) prop('story')
        if (!roof && d === 3) prop('up', 0, 0.146)
        return
      }
      const tag = (Number(id) * 17 + d * 13 + index * 3) % 23
      if (index === 1 && id === '66' && !target) {
        prop('keySign')
        return
      }
      if (
        index === 1 &&
        ['35', '55', '56', '33', '13', '65', '53'].includes(id) &&
        r.links.filter(Boolean).length > 1
      ) {
        const to = r.links.indexOf(route(rooms, id, '66')[1])
        if (to !== (d + 2) % 4) {
          prop('keyTrail', 0, 0.146)
          props.at(-1).right = to === (d + 1) % 4
          return
        }
      }
      // Only two eyes in the building. Other marks belong to individual places.
      const sketch = {
        '0:36:3': 'eye',
        '0:31:2': 'wake',
        '0:56:0': 'depth',
        '0:05:3': 'pipes',
        '0:22:0': 'maze',
        '0:63:1': 'scratch',
        '0:51:1': 'stair',
        '1:11:0': 'wake',
        '1:43:2': 'depth',
        '1:63:1': 'scratch',
        '1:16:3': 'lanes',
        '2:12:0': 'pipes',
        '2:35:0': 'maze',
        '2:43:0': 'scratch',
        '2:63:1': 'stair',
        '3:35:2': 'iris',
        '3:41:3': 'sun',
        '3:13:2': 'stair',
        '3:06:1': 'maze',
        '4:13:0': 'sun',
        '4:53:1': 'scratch',
        '4:02:2': 'stair',
      }[[index, id, d].join(':')]
      if (sketch) {
        prop(
          sketch === 'eye' || sketch === 'iris' ? 'eye' : 'scratch',
          ((Number(id) % 4) - 1.5) * 0.76,
          0.146,
        )
        props.at(-1).motif = sketch
        return
      }
      if (!roof && (tag < 4 || (id === f.start && d === 3 && index > 0))) {
        if (tag !== 1 && tag !== 3) prop(tag === 0 ? 'mural' : 'story')
        return
      }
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
      } else if (rng() < 0.155 && kind !== 'arcade') {
        if (rng() > 0.48 && !r.y) {
          prop('ladder')
          const [px, , pz] = loc(0, 0, -0.56)
          block(px, pz, dx ? 0.84 : 1.48, dx ? 1.48 : 0.84)
        } else prop('mark')
      }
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
        ? 2.46
        : wide
          ? 2.74
          : roof
            ? 1.38 + (seed % 4) * 0.43
            : lane
              ? 2.54
              : 1.04 + (seed % 4) * 0.34
    // At open garden junctions the adjoining walls end flush with the turn.
    if (roof && !exit && (wide || a > 2.2)) {
      ;(r.widths ??= [])[d] = S
      for (const sign of [-1, 1]) {
        const side = (d + sign + 4) % 4
        if (!r.links[side] && neighbor.links[side]) {
          const s = R * sign
          face(
            [loc(s, 0, 0), loc(s - 0.14 * sign, 0, 0), loc(s - 0.14 * sign, H, 0), loc(s, H, 0)],
            mul(n, -1),
          )
        }
      }
      return
    }
    if (dest) {
      const widths = (r.widths ??= [])
      widths[d] = a * 2
    }
    if (neighbor && neighbor.y > r.y) {
      // Both vertical risers and the tread live on the lower side.
      const [cx, , cz] = loc(0, 0, -0.18)
      slab(cx, cz, 0.16, dx ? 0.36 : 2 * a, dx ? 2 * a : 0.36, 6)
      for (let i = 0; i < 2; i++) {
        const t = (i - 1) * 0.36,
          y = i * 0.16
        face([loc(-a, y, t), loc(a, y, t), loc(a, y + 0.16, t), loc(-a, y + 0.16, t)], n, 0)
      }
      for (const s of [-a, a])
        face([loc(s, 0, -0.36), loc(s, 0, 0), loc(s, 0.16, 0), loc(s, 0.16, -0.36)], mul(u, Math.sign(s)), 0)
      ramps.push({ cx, cz, dx, dz, a })
    }
    const arch = !exit && (arcade || index === 0 || index === 2 || (index === 4 && seed % 3 === 0))
    let shoulder = arch
      ? Math.min(H - a - 0.2, arcade ? 2.28 : index === 2 && wide ? 2.8 : 1.9 + (seed % 3) * 0.2)
      : exit
        ? incoming
          ? entry.height + 2.94
          : 3
        : roof
          ? H
          : wide
            ? H - 0.15
            : index === 3
              ? 2.43
              : 3.14
    if (roof && !exit) shoulder = H
    if (arcade) {
      // Continue the circular reveal below its equator to the submerged sill.
      // The collision jambs follow the narrowest horizontal chord at the feet.
      shoulder = 1.91
      const angle = Math.asin(shoulder / a),
        foot = a * Math.cos(angle)
      for (const sign of [-1, 1]) {
        line(sign * a, sign * R, shoulder, H)
        const [cx, , cz] = loc((sign * (R + foot)) / 2, 0, 0)
        block(cx, cz, dx ? 0.28 : R - foot, dx ? R - foot : 0.28)
        const edge = (j, t = -0.14) => {
          const s = (angle * j) / 18
          return loc(sign * a * Math.cos(s), shoulder - a * Math.sin(s), t)
        }
        for (let j = 0; j < 18; j++) {
          const hi = edge(j),
            lo = edge(j + 1)
          face([lo, loc(sign * R, lo[1]), loc(sign * R, hi[1]), hi], n)
          if (d > 1) continue
          const normal = (i) => {
            const t = (angle * i) / 18
            return [-sign * u[0] * Math.cos(t), Math.sin(t), -sign * u[2] * Math.cos(t)]
          }
          face([hi, lo, edge(j + 1, 0.14), edge(j, 0.14)], normal(j + 0.5))
          faces.at(-1).corners = [j, j + 1, j + 1, j].map(normal)
          faces.at(-1).wrap = [j, j + 1, j + 1, j].map((i, k) => [
            sign === 1 ? (-a * angle * i) / 18 : a * (Math.PI + (angle * i) / 18),
            k < 2 ? 0 : 0.28,
          ])
        }
      }
    } else {
      solid(-R, -a)
      solid(a, R)
    }
    if (arch) {
      const pieces = 56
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
          faces.at(-1).wrap = [i + 1, i, i, i + 1].map((j, k) => [
            (a * Math.PI * j) / pieces,
            k < 2 ? 0 : 0.28,
          ])
          faces.at(-1).corners = [i + 1, i, i, i + 1].map((j) => {
            const angle = (Math.PI * j) / pieces
            return [-u[0] * Math.cos(angle), -Math.sin(angle), -u[2] * Math.cos(angle)]
          })
        }
      }
    } else if (shoulder < H) {
      line(-a, a, shoulder, H)
      if (exit || d <= 1)
        face([loc(-a, shoulder), loc(a, shoulder), loc(a, shoulder, 0.14), loc(-a, shoulder, 0.14)], down)
    }
    if (!arcade && (exit || d <= 1)) {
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
    const hasPlants = garden || index === 3
    r.floor = faces.length
    slab(x, z, r.y, S, S, r.y ? 6 : ground)
    // Broad submerged steps turn back at both ends. The central lane stays open.
    if (index === 0 && (id === '35' || id === '36')) {
      const wallX = x - R + 0.14,
        edge = wallX + (id === '35' ? 2.12 : 1.71)
      const length = 2.96,
        count = id === '35' ? 6 : 5
      ledges.push({ edge, z, length, count, wallX })
      for (let step = 0; step < count; step++) {
        const right = edge - RUN * step,
          half = length - RUN * step,
          y = STEP * (step + 1)
        slab((wallX + right) / 2, z, y, right - wallX, 2 * half, 0)
        wallStrip([right, z - half], [right, z + half], y - STEP, y, [1, 0, 0], 0)
        for (const s of [-1, 1]) {
          const end = z + s * half
          wallStrip([wallX, end], [right, end], y - STEP, y, [0, 0, s], 0)
        }
      }
    }
    if (entry?.height && id === f.start) {
      // A dry apron occludes the far water plane from below the stair crest.
      const count = Math.round(entry.height / STEP)
      for (let j = 0; j < count; j++) {
        const edge = entry.z - 0.62 - (count - 1 - j) * RUN
        const len = j === count - 1 ? 0.62 : RUN
        slab(x, edge + len * 0.5, (j + 1) * STEP, S, len, 6)
        wallStrip([x - R, edge], [x + R, edge], j * STEP, (j + 1) * STEP, [0, 0, -1], 0)
      }
    }
    if (hasPlants) fields.push(r)
    if (kind === 'court') {
      if (index === 4 && Number(id) % 3 !== 1) r.tree = { x: -1.55, z: -1.45, species: 1 }
      if (r.tree) block(x + r.tree.x, z + r.tree.z, 0.19, 0.19)
    }
    for (let i = 0; i < 4; i++) portal(r, i)
    if (wet && (kind === 'atrium' || kind === 'well')) {
      const round = kind !== 'atrium' || index === 2
      for (const a of [-1, 1])
        for (const b of [-1, 1]) {
          pier(x + a * 2.22, z + b * 2.22, index === 0 ? 0.34 : 0.24, H, round)
        }
    }
    if (roof) continue
    const hole = (index === 2 || garden) && (kind || goal || end || rng() < 0.28)
    if (kind === 'arcade') {
      // Side-lit shafts with tiled returns. The cap is a diffuse emitter, with no exterior.
      const cx = x + slot.x,
        cz = z + slot.z,
        a = slot.halfX,
        b = slot.halfZ
      const peak = H + slot.depth
      for (const s of [-1, 1]) {
        const lx = cx + s * a,
          lz = cz + s * b
        slab((x + s * R + lx) / 2, z, H, R - a - s * slot.x, S, wall, down)
        slab(cx, (z + s * R + lz) / 2, H, a * 2, R - b - s * slot.z, wall, down)
        wallStrip([lx, cz - b], [lx, cz + b], H, peak, [-s, 0, 0])
        wallStrip([cx - a, lz], [cx + a, lz], H, peak, [0, 0, -s])
      }
      lamp(
        [cx, peak - 0.01, cz],
        [a, 0, 0],
        [0, 0, b],
        down,
        [1, 0.97, 0.81],
        id === '35' ? 26 : id === '36' ? 3.7 : 10,
        'well',
      )
    } else if (hole) {
      const a = kind === 'court' ? 2.55 : kind === 'well' ? 1.5 : 1.97
      r.aperture = a
      for (const sign of [-1, 1]) {
        slab(x + sign * (R + a) * 0.5, z, H, R - a, S, wall, down)
        slab(x, z + sign * (R + a) * 0.5, H, 2 * a, R - a, wall, down)
        wallStrip([x - a, z + a * sign], [x + a, z + a * sign], H, H + 0.6, [0, 0, -sign])
        wallStrip([x + a * sign, z - a], [x + a * sign, z + a], H, H + 0.6, [-sign, 0, 0])
      }
    } else if ((kind === 'well' || kind === 'atrium' || kind === 'lobby') && !goal) {
      // Deep stepped ceiling coves break up the repeating bays.
      const rim = kind === 'lobby' ? 0.34 : 0.53,
        a = R - rim,
        y = H - (kind === 'lobby' ? 0.3 : 0.7)
      for (const sign of [-1, 1]) {
        slab(x + sign * (R + a) * 0.5, z, y, rim, S, wall, down)
        slab(x, z + sign * (R + a) * 0.5, y, 2 * a, rim, wall, down)
        wallStrip([x - a, z + sign * a], [x + a, z + sign * a], y, H, [0, 0, -sign])
        wallStrip([x + sign * a, z - a], [x + sign * a, z + a], y, H, [-sign, 0, 0])
      }
      slab(x, z, H, 2 * a, 2 * a, index === 3 ? 5 : wall, down)
    } else slab(x, z, H, S, S, index === 3 ? 5 : wall, down)
    const warm = [1, 0.77, 0.49],
      ice = [0.6, 0.84, 1],
      jade = [0.57, 1, 0.87]
    if (kind === 'arcade') continue
    if (index === 1 && kind === 'lane') {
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
    if (
      !hole &&
      !goal &&
      !end &&
      index < 4 &&
      ((!kind && (Number(id) + 3 * index) % 7 === 2) ||
        (index === 1 && id === '16') ||
        (index === 0 && id === '33') ||
        (index === 3 && id === '06'))
    )
      lights.at(-1).flicker = true
    if (
      wet &&
      !r.y &&
      !goal &&
      !end &&
      kind !== 'arcade' &&
      (rng() < 0.15 || (id === f.start && index === 1))
    ) {
      props.push({ type: 'ring', x: x + 1.24, z: z - 1.35, id })
    }
  }
  const tail = faces.length
  const [ex, ez] = point(f.end),
    width = 1.38,
    bottom = ez - R,
    top = bottom - (roof ? HALL - 0.94 : RUN * N)
  const base = rooms[f.end].y,
    landing = top - 0.52
  block(ex, bottom, 2 * width, 0.25, true)
  if (!roof) {
    const peak = base + N * STEP + 2.94
    for (const sign of [-1, 1]) {
      const x = ex + sign * width
      wallStrip([x, bottom], [x, landing], 0, peak, [-sign, 0, 0])
      block(x - sign * 0.04, (bottom + landing) / 2, 0.28, bottom - landing)
    }
    slab(ex, (bottom + landing) / 2, peak, width * 2, bottom - landing, wall, down)
    wallStrip([ex - width, bottom], [ex + width, bottom], 3, peak, [0, 0, -1])
    for (let i = 0; i < N; i++) {
      const z = bottom - i * RUN
      wallStrip(
        [ex - width, z],
        [ex + width, z],
        base + i * STEP,
        base + (i + 1) * STEP,
        [0, 0, 1],
        wet ? 0 : 2,
      )
      slab(ex, z - RUN / 2, base + (i + 1) * STEP, width * 2, RUN, wet ? 0 : 6)
    }
    slab(ex, top - 0.26, base + N * STEP, width * 2, 0.52, wet ? 0 : 6)
    lamp(
      [ex, peak - 0.11, top + 0.84],
      [0.97, 0, 0],
      [0, 0, 0.34],
      down,
      [1, 0.86, 0.65],
      index === 0 ? 48 : 19,
    )
    lamp(
      [ex, peak - 0.11, bottom - 1.6],
      [0.81, 0, 0],
      [0, 0, 0.23],
      down,
      [0.85, 0.89, 1],
      index === 0 ? 31 : 12,
    )
  } else {
    const end = bottom - HALL,
      h = 3,
      mid = (bottom + end) / 2
    for (const sign of [-1, 1]) {
      const x = ex + sign * width
      wallStrip([x, bottom], [x, end], 0, h, [-sign, 0, 0], 0)
      block(x + sign * 0.07, mid, 0.14, HALL)
      block(ex + sign * 1.29, bottom - 0.77, 0.3, 1.54)
    }
    slab(ex, mid, 0, width * 2, HALL, 6)
    slab(ex, mid, h, width * 2, HALL, 5, down)
    wallStrip([ex - width, end], [ex + width, end], 0, h, [0, 0, 1], 0)
    block(ex, end, width * 2, 0.14)
    lamp([ex, 1.5, end + 0.04], [1.37, 0, 0], [0, 1.49, 0], [0, 0, 1], [1, 0.965, 0.86], 86, 'end')
    for (const s of [2.4, 5.6, 8.8])
      lamp([ex, h - 0.06, bottom - s], [0.62, 0, 0], [0, 0, 0.26], down, [0.94, 1, 0.98], 1.9 + s * 0.34)
  }
  // Paint key marks over the next doorway at junctions with no free wall.
  if (index === 1) {
    const path = route(rooms, f.start, f.goals[0])
    path.slice(0, -1).forEach((id, j) => {
      const r = rooms[id],
        d = r.links.indexOf(path[j + 1])
      if (props.some((s) => s.id === id && s.type === 'keyTrail')) return
      const [dx, dz] = directions[d]
      const wide = r.kind === 'atrium' || rooms[path[j + 1]].kind === 'atrium'
      // The shallow lintel over a wide opening has no room for a mark.
      if (wide) {
        const side = j % 2 ? 1 : -1
        props.push({
          type: 'keyTrail',
          x: r.x + dx * 3.052 - dz * side * 2.965,
          z: r.z + dz * 3.052 + dx * side * 2.965,
          dir: Math.atan2(-dx, -dz),
          id,
          small: true,
          right: side < 0,
        })
      } else
        props.push({
          type: 'keyDrop',
          x: r.x + dx * 3.052,
          z: r.z + dz * 3.052,
          dir: Math.atan2(-dx, -dz),
          id,
        })
    })
  }
  goals.sort((a, b) => a.i - b.i)
  return {
    index,
    f,
    base,
    entry,
    landing,
    ramps,
    ledges,
    rooms,
    faces,
    tail,
    lights,
    blocks,
    fields,
    goals,
    props,
    ex,
    bottom,
    top,
    axis,
    sky,
    sun,
  }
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
