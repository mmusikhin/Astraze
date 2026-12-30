import * as T from 'three'
import { random, S } from './layout.js'
import { growth } from './play.js'
import { pack } from './world.js'
import { sharedGLSL } from './surface.js'

const V = T.Vector3,
  tau = 2 * Math.PI

// Coordinates refer to cropped regions of local scan atlases. Every root keeps
// its exact world position, scale and orientation throughout the walk.
function meshData() {
  const pos = [],
    rgb = [],
    detail = [],
    indices = []
  function v(p, c, u = 0, y = 0, id = 0) {
    pos.push(...p.toArray())
    rgb.push(...c)
    detail.push(u, 1 - y, id)
    return pos.length / 3 - 1
  }
  function strip(i) {
    indices.push(i, i + 1, i + 2, i + 1, i + 3, i + 2)
  }
  function geo() {
    const g = new T.BufferGeometry()
    for (const [name, arr] of [
      ['position', pos],
      ['color', rgb],
      ['detail', detail],
    ])
      g.setAttribute(name, new T.Float32BufferAttribute(arr, 3))
    g.setIndex(indices)
    return g
  }
  return { v, strip, geo, indices }
}

function tuft(rng, flora, level) {
  const { v, strip, geo, indices } = meshData()
  for (let i = 0; i < (flora ? 2 : 6); i++) {
    const t = i * 2.3999,
      axis = new V(Math.cos(t), 0, Math.sin(t)),
      lateral = new V(-axis.z, 0, axis.x)
    const h = flora ? 0.39 : 0.18 + 0.2 * rng(),
      bend = flora ? 0.062 : 0.04 + 0.12 * rng(),
      w = flora ? 0.002 : 0.004 + rng() * 0.005
    const base = axis.clone().multiplyScalar(flora ? 0 : 0.15 * rng())
    for (let j = 0; j < 3; j++) {
      const s = j * 0.5,
        p = base.clone().addScaledVector(flora ? new V(1, 0, 0) : axis, s * s * bend)
      p.y = h * s
      const color = [0.064 + 0.096 * s, 0.116 + 0.175 * s, 0.017 + 0.024 * s]
      if (!flora && j === 2) {
        const tip = v(p, color)
        indices.push(tip - 2, tip - 1, tip)
        continue
      }
      const b = v(p.clone().addScaledVector(lateral, -w * (1 - 0.96 * s)), color)
      v(p.clone().addScaledVector(lateral, w * (1 - 0.96 * s)), color)
      if (j) strip(b - 2)
    }
  }
  if (flora) {
    for (let j = 0; j < 6; j++) {
      const t = 2.4 * j,
        h = 0.04 + j * 0.046,
        a = new V(0.062 * (h / 0.39) ** 2, h, 0)
      const dir = new V(Math.cos(t), 0.51, Math.sin(t)),
        right = new V(-dir.z, 0, dir.x)
      const b = v(a, [0.044, 0.06, 0.02])
      for (const sign of [-1, 1])
        v(
          a
            .clone()
            .addScaledVector(dir, 0.056)
            .addScaledVector(right, 0.012 * sign),
          [0.087, 0.188, 0.024],
        )
      v(a.clone().addScaledVector(dir, 0.112), [0.17, 0.225, 0.063])
      strip(b)
    }
    const c = new V(0.062, 0.389, 0)
    if (flora === 2) {
      // The broad lower leaves overlap the grass, with a folded central vein.
      for (let j = 0; j < 5; j++) {
        const a = (tau * j) / 5,
          d = new V(Math.cos(a), 0.28 + rng() * 0.39, Math.sin(a)),
          r = new V(-d.z, 0.22, d.x)
        const base = new V(0, 0.01, 0),
          tip = base.clone().addScaledVector(d, 0.14)
        tip.y *= 0.62
        const first = v(base, [0.02, 0.056, 0.013])
        v(tip, [0.134, 0.221, 0.042])
        const mid = base.clone().addScaledVector(d, 0.078)
        for (const s of [-1, 1]) {
          const leaf = mid.clone().addScaledVector(r, s * 0.028)
          leaf.y -= 0.016
          const k = v(leaf, [0.056, 0.168, 0.026])
          indices.push(first, k, first + 1)
        }
      }
      if (level === 5) {
        // Four irregular, cupped petals around the dark heart of a poppy.
        const center = v(c, [0.038, 0.017, 0.007])
        for (let j = 0; j < 4; j++) {
          const a = (j * tau) / 4,
            outer = 0.053 + 0.012 * rng()
          for (let k = 0; k <= 4; k++) {
            const t = a + (k - 2) * 0.465
            const d = new V(Math.cos(t), 0, Math.sin(t))
            const edge = c.clone().addScaledVector(d, outer - 0.004 * (k - 2) ** 2)
            edge.y += 0.028 + 0.007 * rng() + 0.016 * Math.sin(t + 0.3)
            const throat = c.clone().addScaledVector(d, 0.012)
            const foot = v(throat, [0.083, 0.022, 0.006])
            v(edge, [1.32, 0.93, 0.64], 0, 0, -1)
            if (k) {
              indices.push(center, foot - 2, foot)
              strip(foot - 2)
            }
          }
        }
      } else {
        // Loose whorls, narrower at the tip. Use the same stem as the scanned flowers.
        for (let j = 0; j < 6; j++) {
          const a = j * 2.39
          const h = 0.39 + 0.019 * j,
            r = 0.033 - j * 0.0032
          const p = new V(0.062 + (h - 0.39) * 0.28, h, 0)
          if (j < 5) {
            const b = v(p.clone().add(new V(-0.002, 0, 0)), [0.079, 0.14, 0.026])
            v(p.clone().add(new V(0.002, 0, 0)), [0.102, 0.22, 0.036])
            v(p.clone().add(new V(0.0053, 0.019, 0)), [0.079, 0.14, 0.026])
            indices.push(b, b + 1, b + 2)
          }
          for (const s of [-1, 1]) {
            const d = new V(s * Math.cos(a), 0.36, s * Math.sin(a)),
              rgt = new V(-d.z, 0, d.x)
            const tip = p.clone().addScaledVector(d, r)
            const root = v(p, [0.22, 0.19, 0.26], 0, 0, -1)
            v(tip.clone().addScaledVector(rgt, 0.011), [1.15, 0.85, 1.08], 0, 0, -1)
            v(tip.clone().addScaledVector(rgt, -0.011), [0.78, 0.74, 0.92], 0, 0, -1)
            v(tip.clone().add(new V(0.004, 0.016, 0)), [1.65, 1.18, 1.57], 0, 0, -1)
            indices.push(root, root + 1, root + 2, root, root + 1, root + 3, root, root + 2, root + 3)
          }
        }
      }
      return geo()
    }
    const core = v(c, [1, 1, 1], 0.181, 0.821, 2)
    for (let j = 0; j <= 12; j++) {
      const a = (j * tau) / 12,
        x = Math.cos(a),
        z = Math.sin(a)
      const mid = v(
        c.clone().add(new V(x * 0.024, 0.003 + z * 0.009, z * 0.024)),
        [1, 1, 1],
        0.181 + 0.079 * x,
        0.821 + 0.079 * z,
        2,
      )
      v(
        c.clone().add(new V(x * 0.051, 0.015 + z * 0.019 + 0.004 * Math.sin(5 * a), z * 0.051)),
        [1, 1, 1],
        0.181 + 0.168 * x,
        0.821 + 0.168 * z,
        2,
      )
      if (j) {
        indices.push(core, mid - 2, mid)
        strip(mid - 2)
      }
    }
  } else {
    // Bow two clumps in different directions to avoid a flat cross silhouette.
    for (const [u0, u1, base, top, a, size] of [
      [0.186, 0.465, 0.884, 0.743, 0.7, 0.45],
      [0.565, 0.81, 0.856, 0.738, 2.1, 0.42],
    ]) {
      const dir = new V(Math.cos(a), 0, Math.sin(a)),
        fwd = new V(-dir.z, 0, dir.x)
      for (let j = 0; j < 3; j++) {
        const s = j * 0.5,
          x = dir.clone().multiplyScalar((s - 0.5) * size),
          u = u0 + (u1 - u0) * s
        const b = v(x.clone().addScaledVector(fwd, (s - 0.5) ** 2 * 0.14), [1, 1, 1], u, base, 1)
        const tip = x.clone().addScaledVector(fwd, (s - 0.5) ** 2 * 0.31 + 0.046)
        tip.y = 0.24
        v(tip, [1, 1, 1], u, top, 1)
        if (j) strip(b - 2)
      }
    }
  }
  return geo()
}

function branches(rng, slender) {
  const { v, strip, geo, indices } = meshData()
  function twig(a, forward, len, r, depth) {
    const side = forward
        .clone()
        .cross(new V(1, 0, 0))
        .normalize(),
      up = forward.clone().cross(side)
    const facets = depth > 1 ? 14 : 6
    const slices = depth > 1 ? 6 : 2
    const bend = (rng() - 0.5) * 0.24 * len
    const p = (s) =>
      a
        .clone()
        .addScaledVector(forward, s * len)
        .addScaledVector(side, bend * Math.sin(s * 3.14))
    for (let j = 0; j <= facets; j++) {
      const theta = (tau * j) / facets
      const d = side.clone().multiplyScalar(Math.cos(theta)).addScaledVector(up, Math.sin(theta))
      const light = 0.63 + 0.42 * (d.x - d.z * 0.6) + 0.14 * rng()
      for (let k = 0; k <= slices; k++) {
        const s = k / slices
        const pt = p(s).addScaledVector(d, r * (1 - 0.63 * s) * (1 + 0.045 * Math.cos(theta * 5)))
        const i = v(pt, [light, light, light], j / facets, s * len, 3)
        if (j && k) {
          const a0 = i - 1 - slices - 1
          // The two adjacent radial strips share vertices along the axis.
          const q = i - slices - 1
          const t = i - 1
          triQuad(a0, q, t, i)
        }
      }
    }
    if (depth) {
      const forks = depth === 3 ? 7 : depth === 2 ? 4 : 3
      for (let j = 0; j < forks; j++) {
        const angle = j * 2.4 + rng() * 0.72,
          t = 0.31 + (j * 0.68) / (forks - 1)
        const d = new V(Math.cos(angle), rng() - 0.23 + (slender ? 0.73 : 0.16), Math.sin(angle))
          .addScaledVector(forward, (depth === 3 ? 0.8 : 0.43) + (j === forks - 1 ? 1.13 : 0))
          .normalize()
        twig(p(t), d, (0.46 + rng() * 0.32) * Math.sqrt(depth), r * (0.58 - 0.18 * t), depth - 1)
      }
    } else {
      for (let j = 0; j < 9; j++) {
        const start = p(0.14 + (0.85 * j) / 8),
          angle = j * 2.399 + rng()
        const out = new V(Math.cos(angle), rng() - 0.54, Math.sin(angle))
          .addScaledVector(forward, 0.74)
          .normalize()
        const across = new V(-out.z, rng() - 0.5, out.x).normalize()
        const length = (slender ? 0.25 : 0.31) + rng() * 0.23
        const tint = 0.45 + rng() * 0.91
        const leaf = [tint * (slender ? 1.22 : 0.97), tint, 0.72 * tint]
        for (let k = 0; k < 3; k++) {
          const s = k * 0.5
          const stem = start.clone().addScaledVector(out, length * s)
          stem.y += Math.sin(s * Math.PI) * 0.052
          const i = v(stem.clone().addScaledVector(across, -length * 0.24), leaf, 0.467, 0.685 - 0.636 * s, 4)
          v(stem.clone().addScaledVector(across, length * 0.24), leaf, 0.829, 0.685 - 0.636 * s, 4)
          if (k) strip(i - 2)
        }
      }
    }
  }
  function triQuad(a, b, c, d) {
    indices.push(a, b, c, b, d, c)
  }
  twig(new V(0, -0.055, 0), new V(0.062, 1, -0.04).normalize(), slender ? 2.45 : 1.88, 0.113, 3)
  return geo()
}

export async function meadow(scene, w, u, budget) {
  if (!w.fields.length) return
  const rng = random(129 + w.index * 851),
    [W, H] = pack(w.faces),
    patches = []
  const mat = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: u,
    vertexColors: true,
    vertexShader: `
    uniform sampler2D baked;uniform float time,level;
    attribute vec2 rootUv;
    attribute vec3 detail;
    varying vec3 tint,tex;varying float depth;
    void main(){
      vec3 world=(instanceMatrix*vec4(position,1.)).xyz;
      float height=world.y;
      float wave=sin(time*1.35+world.z*1.9+world.x)*.55+sin(time*2.7+world.x*3.2)*.23;
      world.x+=min(detail.z<2.5?.081:.051,height*height*.3)*wave*(level>4.5?1.:.22);
      vec3 light=texture2D(baked,rootUv).rgb;
      float occlusion=.25+.92*smoothstep(-.02,.23,height);
      vec3 hue=instanceColor;
      if(detail.z>2.5){
        occlusion*=.42+.68*smoothstep(.57,3.8,height);
        light=mix(light,vec3(.59,.57,.49),.43*smoothstep(.2,2.,height));
      }else if(abs(detail.z)<.5)hue=vec3(.85,.89,.73);
      if(detail.z<-.5)occlusion*=1.24;
      tint=color*hue*(light*light*4.+vec3(.063,.075,.066))*occlusion;
      tint*=.91+.09*sin(16.*world.x+5.*world.z+wave*.3);
      tex=detail;
      depth=distance(world,cameraPosition);
      gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
    }`,
    fragmentShader:
      sharedGLSL +
      `
    varying vec3 tint,tex;varying float depth;
    uniform sampler2D grassMap,daisyMap,barkMap,leavesMap;
    void main(){
      vec3 col=tint;
      if(tex.z>.5){
        vec4 photo;
        if(tex.z<1.5)photo=texture2D(grassMap,tex.xy,-.75);
        else if(tex.z<2.5)photo=texture2D(daisyMap,tex.xy,-.55);
        else if(tex.z<3.5)photo=texture2D(barkMap,tex.xy);
        else photo=texture2D(leavesMap,tex.xy,-.5);
        if(photo.a<mix(.42,.22,smoothstep(2.,11.,depth)))discard;
        if(tex.z<1.5)col*=photo.rgb*photo.rgb*vec3(.9,1.48,.78);
        else if(tex.z<2.5){
          float petal=smoothstep(.28,.65,photo.r);
          col=mix(vec3(.39,.17,.019)*length(tint),tint*photo.r*photo.r*1.66,petal);
        }else if(tex.z<3.5)col*=photo.rgb*photo.rgb*vec3(.62,.54,.42);
        else col*=photo.rgb*photo.rgb*vec3(1.34,1.55,1.12);
      }
      gl_FragColor=vec4(haze(col,depth),1.);
    }`,
  })
  const c = new T.Color()
  const geo = [0, 1, 2].map((species) => tuft(rng, species, w.index)),
    o = new T.Object3D()
  for (const field of w.fields) {
    await budget()
    const barriers =
      w.index === 3
        ? w.blocks.filter(
            (b) => Math.abs(b.x - field.x) < b.w + S / 2 && Math.abs(b.z - field.z) < b.l + S / 2,
          )
        : []
    const patch = { field, meshes: [] }
    patch.bounds = new T.Box3(
      new V(field.x - 3.75, -0.08, field.z - 3.75),
      new V(field.x + 3.75, 1.25, field.z + 3.75),
    )
    patches.push(patch)
    for (const flora of [0, 1, 2]) {
      const count = flora === 0 ? 1225 : (flora === 1 ? [98, 217, 236] : [53, 116, 124])[w.index - 3],
        g = new T.BufferGeometry()
      // Only the root lighting varies between bays. Share all the blade and petal data.
      g.setIndex(geo[flora].index)
      for (const [key, attr] of Object.entries(geo[flora].attributes)) g.setAttribute(key, attr)
      const mesh = new T.InstancedMesh(g, mat, count)
      const roots = new Float32Array(count * 2),
        face = w.faces[field.floor]
      let i = 0
      for (let sample = 0; sample < count; sample++) {
        // Stratified sampling covers the ground without dense clumps beside empty squares.
        const a = flora ? rng() : ((sample % 35) + rng()) / 35,
          b = flora ? rng() : (Math.floor(sample / 35) + rng()) / 35,
          x = (a - 0.5) * S,
          z = (b - 0.5) * S
        const wx = x + field.x,
          wz = z + field.z,
          lush = growth(wx, wz)
        // Continuous, overlapping swathes in world space, never a per-room mask.
        const zone =
          Math.sin(wx * 0.53 + wz * 0.31 + w.index) * 0.68 +
          Math.sin(wz * 0.86 + Math.cos(wx * 0.54) * 1.75) * 0.43
        const meadow = Math.sin(wx * 1.72 + wz * 0.49) * Math.cos(wz * 1.13 + wx * 0.7)
        const moisture = T.MathUtils.smoothstep(lush * 0.48 + zone * 0.6, -1.34, 1.46)
        if (
          flora &&
          rng() > (flora === 2 ? 0.55 - 0.29 * zone + 0.27 * meadow : 0.72 + 0.25 * zone + 0.2 * meadow)
        )
          continue
        if (w.entry && wz > w.entry.z - 0.68 && Math.abs(wx - w.entry.x) < 1.48) continue
        if (w.index === 5 && Math.abs(wx - w.ex) < 1.32 && wz < w.bottom + 0.57) continue
        if (barriers.length && barriers.some((b) => Math.abs(wx - b.x) < b.w && Math.abs(wz - b.z) < b.l))
          continue
        const height = [0.55, 0.84, 1.05][w.index - 3]
        const k = (0.66 + 0.54 * rng()) * (0.73 + 0.56 * moisture + 0.15 * meadow) * height
        o.position.set(wx, -0.01, wz)
        o.rotation.set(0, tau * rng(), 0)
        const spread = 0.84 + 0.45 * rng()
        o.scale.set(spread, k, spread)
        if (flora) {
          o.rotation.z = (rng() - 0.5) * 0.49
          const scale = (0.57 + rng() * 0.44) * (w.index === 3 ? 0.79 : 1)
          o.scale.set(scale, (0.48 + k * 0.59) * scale, scale)
        }
        o.updateMatrix()
        mesh.setMatrixAt(i, o.matrix)
        const blend = zone * 0.65 + meadow * 0.65 + (rng() - 0.5) * 0.49
        if (!flora) {
          // Mown, cool grass below, mixed broad leaves in the gallery and
          // sun-bleached tips in the open maze.
          const warmth = [0.09, 0.24, 0.46][w.index - 3] + 0.28 * blend
          c.setRGB(
            0.54 + 0.5 * warmth + 0.18 * rng(),
            0.69 + 0.23 * moisture + 0.16 * rng(),
            0.64 - 0.16 * warmth + 0.25 * rng(),
          )
        } else if (flora === 1) {
          if (w.index === 3) c.setRGB(0.95, 0.91, 0.67)
          else if (blend < -0.22) c.setRGB(1, 0.66, 0.053)
          else if (w.index === 4 && blend > 0.37) c.setRGB(1, 0.47, 0.45)
          else c.setRGB(1, 0.98, 0.85)
        } else if (w.index === 5) {
          c.setRGB(0.94, 0.029 + 0.174 * Math.max(0, blend + 0.34), 0.015)
        } else {
          c.setRGB(w.index === 3 ? 0.32 : 0.54, 0.26 + 0.16 * rng(), 1.08)
        }
        c.multiplyScalar(0.72 + 0.42 * rng())
        mesh.setColorAt(i, c)
        roots[i * 2] = (face.x + a * face.w) / W
        roots[i * 2 + 1] = (face.y + b * face.h) / H
        i++
      }
      if (!i) {
        mesh.dispose()
        g.dispose()
        continue
      }
      mesh.count = i
      g.setAttribute('rootUv', new T.InstancedBufferAttribute(roots, 2))
      // Roots never leave their bay. Bound the wind and the tallest blossoms once.
      mesh.boundingSphere = new T.Sphere(new V(field.x, 0.52, field.z), 5.24)
      patch.meshes.push(mesh)
      scene.add(mesh)
    }
  }
  for (const g of geo) g.dispose()
  // Trees only grow under the gallery skylights.
  for (const species of [0, 1]) {
    const shrubs = []
    for (const f of w.fields) {
      const put = (x, z, size) => shrubs.push({ field: f, x: f.x + x, z: f.z + z, size })
      if (f.tree?.species === species)
        put(f.tree.x, f.tree.z, species === 1 ? 0.75 + rng() * 0.46 : 0.89 + rng() * 0.4)
    }
    if (!shrubs.length) continue
    await budget()
    const g = branches(rng, species)
    for (const s of shrubs) {
      await budget()
      const face = w.faces[s.field.floor]
      const geometry = g.clone()
      const roots = new Float32Array([(face.x + face.w * 0.5) / W, (face.y + face.h * 0.5) / H])

      geometry.setAttribute('rootUv', new T.InstancedBufferAttribute(roots, 2))
      const tree = new T.InstancedMesh(geometry, mat, 1)
      o.position.set(s.x, 0, s.z)
      o.rotation.set((rng() - 0.5) * 0.24, rng() * 6.28, (rng() - 0.5) * 0.27)
      o.scale.set(s.size * (0.84 + rng() * 0.61), s.size, s.size * (0.81 + rng() * 0.51))
      o.updateMatrix()
      // Keep every wind-blown leaf on the correct side of the nearest solid wall.
      const bounds = new T.Box3().setFromBufferAttribute(geometry.attributes.position).applyMatrix4(o.matrix)
      {
        const spreadX = Math.max(Math.abs(bounds.min.x - s.x), Math.abs(bounds.max.x - s.x))
        const spreadZ = Math.max(Math.abs(bounds.min.z - s.z), Math.abs(bounds.max.z - s.z))
        const margin = S / 2 - 0.245
        const shrink = Math.min(
          1,
          (margin - Math.abs(s.x - s.field.x)) / spreadX,
          (margin - Math.abs(s.z - s.field.z)) / spreadZ,
        )
        o.scale.x *= shrink
        o.scale.z *= shrink
        o.rotation.x *= shrink
        o.rotation.z *= shrink
      }
      o.updateMatrix()
      tree.setMatrixAt(0, o.matrix)
      tree.setColorAt(0, new T.Color(0.75 + rng() * 0.44, 1, 0.81))
      scene.add(tree)
      patches.push({ field: s.field, meshes: [tree] })
    }
    g.dispose()
  }
  return (visible, frustum) => {
    for (const { field, meshes, bounds } of patches) {
      const on = visible.has(field.id) && (!bounds || frustum.intersectsBox(bounds))
      for (const mesh of meshes) mesh.visible = on
    }
  }
}
