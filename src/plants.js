import * as T from 'three'
import { random, S } from './layout.js'
import { pack } from './world.js'
import { sharedGLSL } from './surface.js'

// Each tuft is a small instanced fan of curved blades. Flower petals turn up
// independently of the stems. Roots sample the floor's actual light atlas.
export function meadow(scene, w, u) {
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
    varying vec3 tint; varying float depth;
    void main(){
      vec3 world=(instanceMatrix*vec4(position,1.)).xyz;
      float height=world.y;
      float wave=sin(time*1.35+world.z*1.9+world.x)*.55+sin(time*2.7+world.x*3.2)*.23;
      world.x+=min(.14,height*height*.34)*wave;
      vec2 away=world.xz-cameraPosition.xz;
      world.xz+=away*max(0.,1.-length(away)*1.6)*height*.88;
      vec3 light=texture2D(baked,rootUv).rgb;
      float occlusion=.23+.82*smoothstep(0.,.30,height);
      vec3 hue=instanceColor;
      if(color.r<.75 && instanceColor.b<.1)hue=vec3(.78,.89,.73);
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
    const blades = flora ? 2 : 15
    for (let i = 0; i < blades; i++) {
      const a = i * 2.3999,
        x = Math.cos(a),
        z = Math.sin(a),
        l = flora ? 0.018 : 0.135 * rng()
      const h = flora ? 0.4 : 0.15 + rng() * 0.23,
        bend = flora ? 0.014 : 0.032 + rng() * 0.135
      const breadth = flora ? 0.005 : 0.005 + rng() * 0.006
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
      const cream = [1.6, 1.42, 1.2],
        center = [1, 0.52, 0.026]
      for (let j = 0; j < 8; j++) {
        const a = (j * Math.PI) / 4,
          x = Math.cos(a),
          z = Math.sin(a)
        const i = vertex(0, 0.394, 0, center)
        vertex(x * 0.032 - z * 0.014, 0.405 + z * 0.014, z * 0.032 + x * 0.014, cream)
        vertex(x * 0.032 + z * 0.014, 0.405 + z * 0.014, z * 0.032 - x * 0.014, cream)
        vertex(x * 0.052, 0.421 + z * 0.019, z * 0.052, cream)
        index.push(i, i + 1, i + 2, i + 1, i + 2, i + 3)
      }
    }
    const geo = new T.BufferGeometry()
    geo.setIndex(index)
    geo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    return geo
  }
  function branches() {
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
      for (let j = 0; j < 5; j++) {
        const d = side
          .clone()
          .multiplyScalar(Math.cos(j * 1.571))
          .addScaledVector(up, Math.sin(j * 1.571))
        const i = v(a.clone().addScaledVector(d, r), wood)
        v(b.clone().addScaledVector(d, r * 0.59), wood)
        if (j) tri.push(i - 2, i - 1, i, i, i - 1, i + 1)
      }
      if (depth) {
        for (let j = 0; j < 3; j++) {
          const theta = j * 2.094 + rng() * 1.5
          const vec = new V(Math.cos(theta), 0.4 + rng(), Math.sin(theta))
            .addScaledVector(forward, 1.3)
            .normalize()
          const begin = a.clone().lerp(b, 0.6 + j * 0.19)
          stem(
            begin,
            begin.clone().addScaledVector(vec, (0.3 + rng() * 0.19) * depth * 0.66),
            r * 0.59,
            depth - 1,
          )
        }
      } else {
        for (let j = 0; j < 22; j++) {
          const f = j / 22,
            point = a.clone().lerp(b, f)
          const theta = j * 2.39
          const out = new V(Math.cos(theta), rng() - 0.36, Math.sin(theta))
          const across = new V(-out.z, rng() * 0.42, out.x)
          const length = 0.085 + rng() * 0.11
          const base = 0.055 + 0.16 * rng(),
            green = [base * 0.53, base, 0.024]
          const i = v(point, [0.03, 0.044, 0.014])
          v(
            point
              .clone()
              .addScaledVector(out, length * 0.54)
              .addScaledVector(across, 0.034),
            green,
          )
          v(
            point
              .clone()
              .addScaledVector(out, length * 0.54)
              .addScaledVector(across, -0.034),
            [0.123, 0.206, 0.033],
          )
          v(point.clone().addScaledVector(out, length).addScaledVector(forward, 0.054), green)
          tri.push(i, i + 1, i + 2, i + 1, i + 2, i + 3)
        }
      }
    }
    stem(new V(0, 0, 0), new V(0.07, 1.22, 0.04), 0.054, 3)
    const g = new T.BufferGeometry()
    g.setIndex(tri)
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(colour, 3))
    return g
  }
  const geo = [tuft(false), tuft(true)],
    o = new T.Object3D()
  for (const field of w.fields) {
    const patch = { field, meshes: [] }
    patches.push(patch)
    for (const flora of [0, 1]) {
      const count = flora ? 254 : 1660,
        g = geo[flora].clone()
      const mesh = new T.InstancedMesh(g, mat, count)
      const roots = new Float32Array(count * 2),
        face = w.faces[field.floor]
      for (let i = 0; i < count; i++) {
        const a = rng(),
          b = rng(),
          x = (a - 0.5) * S,
          z = (b - 0.5) * S
        const large = Math.sin(x * 2 + field.z) * Math.cos(z * 1.74 + field.x)
        const trail = Math.min(Math.abs(x + 0.4 * Math.sin(z * 1.52)), Math.abs(z + 0.4 * Math.sin(x * 1.32)))
        const k =
          (0.35 + 0.81 * rng() + 0.28 * large) * (0.39 + 0.61 * T.MathUtils.smoothstep(trail, 0.03, 0.87))
        o.position.set(field.x + x, -0.019, field.z + z)
        o.rotation.y = 6.28 * rng()
        o.scale.set(1, k, 1)
        if (flora) o.scale.multiplyScalar(0.72 + rng() * 0.63)
        o.updateMatrix()
        mesh.setMatrixAt(i, o.matrix)
        const c = new T.Color(0.7 + rng() * 0.35, 0.7 + rng() * 0.35, 0.62 + rng() * 0.42)
        if (flora && large < 0.08) c.setRGB(1, 0.76, 0.045)
        if (flora && large < -0.49) c.setRGB(1, 0.077, 0.022)
        mesh.setColorAt(i, c)
        roots[i * 2] = (face.x + a * face.w) / W
        roots[i * 2 + 1] = (face.y + b * face.h) / H
      }
      g.setAttribute('rootUv', new T.InstancedBufferAttribute(roots, 2))
      patch.meshes.push(mesh)
      scene.add(mesh)
    }
  }
  const shrubs = w.props.filter((s) => s.type === 'bush')
  for (const field of w.fields) {
    if (w.index === 4 && field.kind === 'court') shrubs.push({ x: field.x - 1.6, z: field.z + 1.81 })
  }
  if (shrubs.length) {
    const g = branches(),
      roots = new Float32Array(shrubs.length * 2)
    const trees = new T.InstancedMesh(g, mat, shrubs.length)
    for (const [i, s] of shrubs.entries()) {
      const field = w.rooms['' + Math.round(s.x / S) + Math.round(s.z / S)],
        face = w.faces[field.floor]
      roots[i * 2] = (face.x + (0.5 + (s.x - field.x) / S) * face.w) / W
      roots[i * 2 + 1] = (face.y + (0.5 + (s.z - field.z) / S) * face.h) / H
      o.position.set(s.x, 0, s.z)
      o.scale.setScalar(w.index === 4 ? 0.92 : 0.42 + rng() * 0.37)
      o.rotation.y = rng() * 6.28
      o.updateMatrix()
      trees.setMatrixAt(i, o.matrix)
      trees.setColorAt(i, new T.Color(0.93, 1, 0.85))
    }
    g.setAttribute('rootUv', new T.InstancedBufferAttribute(roots, 2))
    scene.add(trees)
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
        o.visible = d < 22 && (!nearby || nearby.has(field.id))
        const n = o.instanceMatrix.count
        o.count = Math.ceil(n * (d < 8 ? 1 : d < 12 ? 0.57 : d < 16 ? 0.32 : 0.14))
      }
    }
  }
}
