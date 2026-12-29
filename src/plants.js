import * as T from 'three'
import { random, S } from './layout.js'
import { growth } from './play.js'
import { pack } from './world.js'
import { sharedGLSL } from './surface.js'

// Each tuft is a small instanced fan of curved blades. Flower petals turn up
// independently of the stems. Roots sample the floor's actual light atlas.
export async function meadow(scene, w, u, budget) {
  if (!w.fields.length) return
  const rng = random(129),
    [W, H] = pack(w.faces)
  const patches = []
  const mat = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: u,
    vertexColors: true,
    vertexShader: `
    uniform sampler2D baked;uniform float time;
    attribute vec2 rootUv;
    attribute float range;
    uniform float level;
    varying vec3 tint; varying float depth;
    void main(){
      vec3 world=(instanceMatrix*vec4(position,1.)).xyz;
      float height=world.y;
      float radius=distance(instanceMatrix[3].xz,cameraPosition.xz);
      if(range>0.){
        float falloff=1.-smoothstep(range-3.8,range,radius);
        world.y=world.y*falloff-.019*(1.-falloff);
      }
      float wave=sin(time*1.35+world.z*1.9+world.x)*.55+sin(time*2.7+world.x*3.2)*.23;
      world.x+=min(range>0.?.118:.066,height*height*.3)*wave*(level>4.5?1.:.28);
      vec2 away=world.xz-cameraPosition.xz;
      world.xz+=away*max(0.,1.-length(away)*1.6)*height*.88;
      vec3 light=texture2D(baked,rootUv).rgb;
      float occlusion=.21+.86*smoothstep(0.,.28,height);
      if(range==0.)occlusion*=.69+.38*smoothstep(.6,2.4,height);
      vec3 hue=instanceColor;
      if(color.r<.75 && (instanceColor.b<.18||instanceColor.r<.5))hue=vec3(.78,.89,.73);
      tint=color*hue*(light*light*4.+vec3(.076,.083,.086))*occlusion;
      tint*=.88+.12*sin(16.*world.x+5.*world.z+wave*.3);
      depth=distance(world,cameraPosition);
      gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
    }`,
    fragmentShader:
      sharedGLSL +
      `
    varying vec3 tint;varying float depth;
    void main(){gl_FragColor=vec4(haze(tint,depth),1.);}`,
  })
  function tuft(flora) {
    const points = [],
      colors = [],
      index = []
    function vertex(x, y, z, c) {
      points.push(x, y, z)
      colors.push(...c)
      return points.length / 3 - 1
    }
    const blades = flora ? 2 : 13
    for (let i = 0; i < blades; i++) {
      const a = i * 2.3999,
        x = Math.cos(a),
        z = Math.sin(a),
        l = flora ? 0.002 : 0.139 * rng()
      const h = flora ? 0.4 : 0.15 + rng() * 0.23,
        bend = flora ? 0 : 0.036 + rng() * 0.154
      const breadth = flora ? 0.005 : 0.005 + rng() * 0.008
      const root = vertex(x * l - z * breadth, 0, z * l + x * breadth, [0.032, 0.059, 0.009])
      vertex(x * l + z * breadth, 0, z * l - x * breadth, [0.05, 0.094, 0.014])
      vertex(
        x * (l + bend * 0.3) - z * breadth * 0.73,
        h * 0.64,
        z * (l + bend * 0.3) + x * breadth * 0.73,
        [0.112, 0.218, 0.033],
      )
      vertex(
        x * (l + bend * 0.3) + z * breadth * 0.73,
        h * 0.64,
        z * (l + bend * 0.3) - x * breadth * 0.73,
        [0.062, 0.129, 0.027],
      )
      vertex(x * (l + bend), h, z * (l + bend), [0.32, 0.42, 0.072])
      index.push(root, root + 1, root + 2, root + 1, root + 3, root + 2, root + 2, root + 3, root + 4)
    }
    if (flora) {
      for (let j = 0; j < 6; j++) {
        const a = j * 2.43,
          x = Math.cos(a),
          z = Math.sin(a),
          h = 0.046 + j * 0.043
        const i = vertex(0, h, 0, [0.035, 0.056, 0.009])
        const tip = 0.094 - j * 0.008
        vertex(x * tip * 0.5 - z * 0.017, h + 0.035, z * tip * 0.5 + x * 0.017, [0.063, 0.17, 0.038])
        vertex(x * tip * 0.5 + z * 0.017, h + 0.035, z * tip * 0.5 - x * 0.017, [0.15, 0.269, 0.053])
        vertex(x * tip, h + 0.026, z * tip, [0.197, 0.248, 0.041])
        index.push(i, i + 1, i + 2, i + 1, i + 2, i + 3)
      }
      const cream = [1.6, 1.42, 1.2],
        center = [1, 0.52, 0.026]
      for (let j = 0; j < 11; j++) {
        const a = (j * Math.PI) / 5.5,
          x = Math.cos(a),
          z = Math.sin(a)
        const i = vertex(0, 0.403, 0, center)
        vertex(x * 0.032 - z * 0.014, 0.405 + z * 0.014, z * 0.032 + x * 0.014, cream)
        vertex(x * 0.032 + z * 0.014, 0.405 + z * 0.014, z * 0.032 - x * 0.014, cream)
        vertex(x * 0.045 - z * 0.008, 0.418 + z * 0.016, z * 0.045 + x * 0.008, cream)
        vertex(x * 0.045 + z * 0.008, 0.418 + z * 0.016, z * 0.045 - x * 0.008, cream)
        index.push(i, i + 1, i + 2, i + 1, i + 2, i + 3, i + 3, i + 2, i + 4)
      }
    }
    const geo = new T.BufferGeometry()
    geo.setIndex(index)
    geo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    return geo
  }
  function branches(species) {
    const pos = [],
      colour = [],
      tri = []
    function v(p, c) {
      pos.push(...p.toArray())
      colour.push(...c)
      return pos.length / 3 - 1
    }
    const V = T.Vector3,
      wood = [0.145, 0.091, 0.042]
    function stem(a, b, r, depth) {
      const forward = b.clone().sub(a).normalize()
      const side = forward
        .clone()
        .cross(new V(1, 0, 0))
        .normalize()
      const up = forward.clone().cross(side)
      const facets = depth > 1 ? 12 : 6
      for (let j = 0; j <= facets; j++) {
        const d = side
          .clone()
          .multiplyScalar(Math.cos((j * 2 * Math.PI) / facets))
          .addScaledVector(up, Math.sin((j * 2 * Math.PI) / facets))
        const bark = wood.map((c) => c * (0.86 + 0.36 * d.x - 0.19 * d.z))
        const i = v(a.clone().addScaledVector(d, r), bark)
        v(b.clone().addScaledVector(d, r * 0.595), bark)
        if (j) tri.push(i - 2, i - 1, i, i, i - 1, i + 1)
      }
      if (depth) {
        const forks = depth === 3 ? 5 : 3
        for (let j = 0; j < forks; j++) {
          const theta = j * 2.094 + rng() * 1.5
          const vec = new V(Math.cos(theta), (species === 1 ? 0.59 : -0.32) + rng(), Math.sin(theta))
            .addScaledVector(forward, species === 1 ? 1.45 : 0.85)
            .normalize()
          const begin = a.clone().lerp(b, 0.33 + (0.66 * j) / (forks - 1))
          stem(
            begin,
            begin.clone().addScaledVector(vec, (0.42 + rng() * 0.27) * Math.sqrt(depth) * 0.86),
            r * 0.59,
            depth - 1,
          )
        }
      } else {
        for (let j = 0; j < 28; j++) {
          const base = a.clone().lerp(b, j / 28)
          const theta = j * 2.39
          const out = new V(Math.cos(theta), rng() - 0.48, Math.sin(theta))
          const across = new V(-out.z, rng() * 0.47, out.x)
          const length = 0.072 + rng() * (species === 1 ? 0.16 : 0.106),
            width = length * (species === 1 ? 0.163 : 0.316)
          const color = 0.08 + 0.2 * rng()
          const leaf = [color * (species === 1 ? 0.68 : 0.41), color, 0.021 + color * 0.07]
          const i = v(
            base,
            leaf.map((c) => c * 0.36),
          )
          // Fold oval leaf pairs around a raised midrib with a drooping tip.
          for (let k = 1; k <= 3; k++) {
            const mid = base.clone().addScaledVector(out, (length * k) / 4)
            mid.y += Math.sin((Math.PI * k) / 4) * 0.027
            const s = width * Math.sin((Math.PI * k) / 4)
            v(mid.clone().addScaledVector(across, -s), leaf)
            mid.y += 0.012
            v(
              mid,
              leaf.map((c) => c * 1.25),
            )
            mid.y -= 0.012
            v(
              mid.addScaledVector(across, s),
              leaf.map((c) => c * 0.74),
            )
          }
          v(base.addScaledVector(out, length), leaf)
          tri.push(i, i + 1, i + 2, i, i + 2, i + 3)
          for (const j of [1, 2, 4, 5]) tri.push(i + j, i + j + 1, i + j + 3, i + j + 1, i + j + 3, i + j + 4)
          tri.push(i + 7, i + 8, i + 10, i + 8, i + 9, i + 10)
        }
      }
    }
    stem(new V(0, 0, 0), new V(0.11, species === 1 ? 1.54 : 1.04, -0.09), 0.068, 3)
    const g = new T.BufferGeometry()
    g.setIndex(tri)
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(colour, 3))
    return g
  }
  const geo = [tuft(false), tuft(true)],
    o = new T.Object3D()
  for (const field of w.fields) {
    await budget()
    const patch = { field, meshes: [] }
    patches.push(patch)
    for (const flora of [0, 1]) {
      const count = flora ? 254 : 1660,
        g = geo[flora].clone()
      const mesh = new T.InstancedMesh(g, mat, count)
      const roots = new Float32Array(count * 2),
        face = w.faces[field.floor]
      let i = 0
      for (let sample = 0; sample < count; sample++) {
        const a = rng(),
          b = rng(),
          x = (a - 0.5) * S,
          z = (b - 0.5) * S
        const wx = x + field.x,
          wz = z + field.z,
          lush = growth(wx, wz)
        const large = Math.sin(wx * 1.72 + wz * 0.49) * Math.cos(wz * 1.13 + wx * 0.7)
        const density = w.index === 3 ? T.MathUtils.smoothstep(lush + rng() * 0.26, 0.33, 1.35) : 1
        if (density < 0.1 || rng() > density + 0.25) continue
        if (w.index === 5 && Math.abs(wx - w.ex) < 1.32 && wz < w.bottom + 0.57 && wz > w.bottom - 6.82)
          continue
        if (w.index === 3 && w.blocks.some((b) => Math.abs(wx - b.x) < b.w && Math.abs(wz - b.z) < b.l))
          continue
        const k = (0.54 + 0.71 * rng() + 0.23 * large) * (0.78 + 0.18 * lush) * (0.36 + 0.64 * density)
        o.position.set(wx, -0.013, wz)
        o.rotation.set(0, 6.28 * rng(), 0)
        o.scale.set(1, k, 1)
        if (flora) {
          o.rotation.z = (rng() - 0.5) * 0.51
          o.scale.multiplyScalar(0.57 + rng() * 0.61)
        }
        o.updateMatrix()
        mesh.setMatrixAt(i, o.matrix)
        const c = new T.Color(0.7 + rng() * 0.35, 0.7 + rng() * 0.35, 0.62 + rng() * 0.42)
        if (flora && large < 0.08) c.setRGB(1, 0.76, 0.045)
        if (flora && large < -0.47) c.setRGB(0.91, 0.065, 0.016)
        if (flora && large > 0.67) c.setRGB(0.42, 0.35, 1.02)
        if (!flora && large < -0.33) c.multiply(new T.Color(1.26, 0.87, 1.19))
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
      mesh.userData.total = i
      const range = Float32Array.from({ length: i }, (_, j) => 7 + 14 * (1 - j / i) ** 2)
      g.setAttribute('range', new T.InstancedBufferAttribute(range, 1))
      g.setAttribute('rootUv', new T.InstancedBufferAttribute(roots, 2))
      mesh.computeBoundingSphere()
      patch.meshes.push(mesh)
      scene.add(mesh)
    }
  }
  // Narrow poplars in the gallery, rounder branching trees in the open meadow.
  for (const species of [0, 1]) {
    const shrubs = []
    for (const f of w.fields) {
      const put = (x, z, size) => shrubs.push({ field: f, x: f.x + x, z: f.z + z, size })
      if (f.kind === 'yard') {
        if (f.z < w.bottom - 7) {
          put((species ? 1 : -1) * (1.56 + rng() * 0.76), rng() * 3.8 - 1.85, 0.89 + rng() * 1.23)
          if (f.x !== w.ex || !species) put((species ? 1 : -1) * 2.16, -4 - rng() * 4, 0.96 + rng() * 1.35)
        } else if (Math.abs(f.x - w.ex) > 2 && species === 0) put(-Math.sign(f.x - w.ex) * 1.89, -1.65, 1.43)
      }
      if (f.tree?.species === species)
        put(f.tree.x, f.tree.z, species === 1 ? 0.75 + rng() * 0.46 : 0.89 + rng() * 0.4)
    }
    if (!shrubs.length) continue
    await budget()
    const g = branches(species)
    for (const s of shrubs) {
      await budget()
      const face = w.faces[s.field.floor]
      const geometry = g.clone()
      const roots = new Float32Array([(face.x + face.w * 0.5) / W, (face.y + face.h * 0.5) / H])
      geometry.setAttribute('range', new T.InstancedBufferAttribute(new Float32Array(1), 1))
      geometry.setAttribute('rootUv', new T.InstancedBufferAttribute(roots, 2))
      const tree = new T.InstancedMesh(geometry, mat, 1)
      o.position.set(s.x, 0, s.z)
      o.rotation.set((rng() - 0.5) * 0.24, rng() * 6.28, (rng() - 0.5) * 0.27)
      o.scale.set(s.size * (0.84 + rng() * 0.61), s.size, s.size * (0.81 + rng() * 0.51))
      o.updateMatrix()
      // Keep every wind-blown leaf on the correct side of the nearest solid wall.
      const bounds = new T.Box3().setFromBufferAttribute(geometry.attributes.position).applyMatrix4(o.matrix)
      if (s.field.kind === 'yard') {
        o.position.z -= Math.max(0, bounds.max.z - w.bottom + 0.26)
      } else {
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
    }
    g.dispose()
  }
  // A floor patch behind two closed corners cannot be seen at walking height.
  const neighborhoods = new Map()
  return (p) => {
    const room = '' + Math.round(p.x / S) + Math.round(p.z / S)
    if (w.rooms[room] && !neighborhoods.has(room)) {
      const nearby = new Map([[room, 0]])
      for (const [id, d] of nearby)
        if (d < 4) {
          for (const next of w.rooms[id].links) if (next && !nearby.has(next)) nearby.set(next, d + 1)
        }
      neighborhoods.set(room, nearby)
    }
    const nearby = neighborhoods.get(room)
    for (const { field, meshes } of patches) {
      const d = Math.hypot(field.x - p.x, field.z - p.z)
      for (const o of meshes) {
        o.visible = d < 25.7 && (field.kind === 'yard' || !nearby || nearby.has(field.id))
        // Conservative bound. Only skip instances that have already faded underground.
        const firstInvisible = 1 - Math.sqrt(Math.max(0, d - 4.62 - 7) / 14)
        o.count = Math.ceil(o.userData.total * Math.max(0, firstInvisible))
      }
    }
  }
}
