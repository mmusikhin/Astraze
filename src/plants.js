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

// Each vertex carries a material ID in detail.z. The root, blade and flower
// geometry is shared across all rooms on one floor, including the close views.
const radial = (a, h = 0) => new V(Math.cos(a), h, Math.sin(a))
const across = (d) => new V(-d.z, 0, d.x)

function tussock(rng) {
  const { v, strip, indices, geo } = meshData()
  // Short, arcing leaf ribbons cover the view down into each clump.
  for (let i = 0; i < 5; i++) {
    const d = radial(i * 2.3999),
      side = across(d)
    const foot = radial(i * 1.72).multiplyScalar(rng() * 0.135)
    const reach = 0.062 + 0.108 * rng(),
      h = 0.176 + 0.204 * rng(),
      w = 0.0031 + 0.0028 * rng()
    for (let j = 0; j <= 3; j++) {
      const s = j / 3
      const p = foot
        .clone()
        .addScaledVector(d, reach * s * s)
        .setY(h * (s + (i % 2 ? 0.13 : 0.24) * Math.sin(s * Math.PI)))
      if (j === 3) {
        const tip = v(p, [0.196, 0.29, 0.05])
        indices.push(tip - 2, tip - 1, tip)
        continue
      }
      const width = w * (1 - 0.65 * s * s)
      const b = v(p.clone().addScaledVector(side, -width), [
        0.034 + 0.087 * s,
        0.071 + 0.151 * s,
        0.012 + 0.016 * s,
      ])
      v(p.clone().addScaledVector(side, width), [0.056 + 0.13 * s, 0.106 + 0.17 * s, 0.023 + 0.048 * s])
      if (j) strip(b - 2)
    }
  }
  // Root the fans at different depths and incline them outwards. Keep the
  // second fan thinner, so that it recedes behind the individual blades.
  for (const [angle, u0, u1, base, top, h, lean] of [
    [0.8, 0.199, 0.486, 0.881, 0.747, 0.232, 0.123],
    [3.05, 0.578, 0.813, 0.853, 0.746, 0.181, 0.159],
  ]) {
    const d = radial(angle),
      side = across(d)
    for (let j = 0; j < 3; j++) {
      const s = j * 0.5,
        t = s - 0.5,
        u = u0 + (u1 - u0) * s
      const root = side
        .clone()
        .multiplyScalar(t * 0.29)
        .addScaledVector(d, t * t * 0.14)
      const tip = side
        .clone()
        .multiplyScalar(t * 0.416)
        .addScaledVector(d, lean + t * t * 0.19)
      tip.y = h * (1 - 0.43 * t * t)
      const b = v(root, [0.65, 0.68, 0.67], u, base, 1)
      v(tip, [1.09, 1.15, 0.97], u, top, 1)
      if (j) strip(b - 2)
    }
  }
  return geo()
}

// Poly Haven weed leaves. Each bends down from its midrib to cast a
// different silhouette, and shares the same dry centre as the other leaves.
function rosette(rng) {
  const { v, strip, indices, geo } = meshData()
  for (let i = 0; i < 6; i++) {
    const d = radial(i * 2.4),
      acrossLeaf = across(d)
    const [u0, u1, mid, width] = i % 2 ? [0.715, 0.235, 0.151, 0.146] : [0.714, 0.255, 0.373, 0.076]
    const len = 0.102 + rng() * 0.072,
      rise = 0.16 + 0.72 * rng(),
      span = len * width * 2.34
    for (let j = 0; j < 3; j++) {
      const t = j * 0.5
      const p = d.clone().multiplyScalar(len * t)
      p.y = 0.022 + len * (t * rise + 0.29 * Math.sin(Math.PI * t))
      const u = u0 + (u1 - u0) * t
      const b = v(p.clone().addScaledVector(acrossLeaf, -span), [0.69, 0.99, 1.06], u, mid - width, 5)
      v(p.clone().addScaledVector(acrossLeaf, span), [1.07, 1.23, 1.14], u, mid + width, 5)
      if (j) strip(b - 2)
    }
  }
  // Fine seed stalks occupy the gaps between rosettes. Give them a
  // separate growth curve so only a fraction rise above the grass.
  const stalk = (t) => new V(-0.077 - 0.119 * t * t, 0.42 * t, -0.06 + 0.05 * t)
  for (let j = 0; j <= 2; j++) {
    const p = stalk(j * 0.5)
    const b = v(p.clone().add(new V(-0.0018, 0, 0)), [0.16, 0.19, 0.037], 0, 0, -3)
    v(p.clone().add(new V(0.0018, 0, 0)), [0.31, 0.32, 0.081], 0, 0, -3)
    if (j) strip(b - 2)
  }
  for (let j = 0; j < 7; j++) {
    const t = 0.84 + 0.023 * j
    const base = stalk(t)
    const d = radial(j * 2.39),
      edge = across(d)
    const b = v(base, [0.204, 0.202, 0.069], 0, 0, -3)
    v(
      stalk(t + 0.04)
        .addScaledVector(d, 0.008)
        .addScaledVector(edge, -0.004),
      [0.43, 0.34, 0.12],
      0,
      0,
      -3,
    )
    v(stalk(t + 0.079).addScaledVector(d, 0.012), [0.71, 0.59, 0.22], 0, 0, -3)
    v(
      stalk(t + 0.037)
        .addScaledVector(d, 0.011)
        .addScaledVector(edge, 0.003),
      [0.55, 0.47, 0.14],
      0,
      0,
      -3,
    )
    indices.push(b, b + 1, b + 2, b, b + 2, b + 3)
  }
  return geo()
}

function flower(rng, species, level) {
  const { v, strip, geo, indices } = meshData()
  const daisy = species === 1,
    poppy = !daisy && level === 5
  const head = 0.39,
    end = daisy || poppy ? head : 0.49
  const onStem = (t) => new V(0.062 * t * t, 0.39 * t, 0.012 * Math.sin(3 * t))
  // Crossed ribbons keep the full stem width right up to the calyx.
  for (const dir of [new V(1, 0, 0), new V(0, 0, 1)]) {
    for (let j = 0; j <= 3; j++) {
      const h = (j * head) / 3
      const p = onStem(h / head),
        w = 0.0038 - h * 0.0024
      const b = v(p.clone().addScaledVector(dir, -w), [0.061, 0.12, 0.021], 0, 0, -2)
      v(p.clone().addScaledVector(dir, w), [0.215, 0.31, 0.069], 0, 0, -2)
      if (j) strip(b - 2)
    }
    if (end > head) {
      const p = onStem(end / head)
      const b = v(p.clone().addScaledVector(dir, -0.0017), [0.078, 0.17, 0.029], 0, 0, -2)
      v(p.clone().addScaledVector(dir, 0.0017), [0.218, 0.29, 0.059], 0, 0, -2)
      strip(b - 2)
    }
  }
  // Lateral leaves from the gazania scan. Curve upward at each attachment.
  for (let i = 0; i < 5; i++) {
    const start = onStem(0.145 + i * 0.151),
      d = radial(2.4 * i),
      lateral = across(d)
    const len = 0.14 - 0.015 * i
    for (let j = 0; j < 3; j++) {
      const t = j * 0.5,
        p = start.clone().addScaledVector(d, len * t)
      p.y += len * (t * 0.4 + 0.26 * Math.sin(t * Math.PI))
      const u = 0.748 - t * 0.487
      const first = v(p.clone().addScaledVector(lateral, -0.157 * len), [0.68, 0.83, 0.62], u, 0.525, 6)
      v(p.clone().addScaledVector(lateral, 0.157 * len), [1.34, 1.24, 1.1], u, 0.683, 6)
      if (j) strip(first - 2)
    }
  }
  const center = onStem(1)
  if (daisy) {
    // Separate curled petals with the longitudinal veins of one scanned
    // petal. Tilt, length and curvature vary around the receptacle.
    for (let j = 0; j < 15; j++) {
      const a = (j * tau) / 15,
        d = radial(a),
        edge = across(d)
      const radius = 0.035 + 0.012 * rng(),
        half = 0.005 + 0.0014 * rng(),
        cup = 0.003 + 0.011 * rng()
      for (let k = 0; k <= 2; k++) {
        const s = k * 0.5,
          r = 0.008 + (radius - 0.008) * s
        const p = center.clone().addScaledVector(d, r)
        p.y += d.z * r * 0.38 + s * cup + 0.004 * Math.sin(s * 3)
        const width = half * [0.42, 1, 0.77][k]
        const u = 0.152 - 0.135 * s,
          y = 0.036 + 0.013 * s,
          dv = 0.004 + s * 0.011
        const c = [0.52 + 0.48 * s, 0.38 + 0.62 * s, 0.19 + 0.81 * s]
        const first = v(p.clone().addScaledVector(edge, -width), c, u, y - dv, 2)
        v(
          p
            .clone()
            .addScaledVector(edge, width)
            .add(new V(0, 0.002, 0)),
          c,
          u,
          y + dv,
          2,
        )
        if (k) strip(first - 2)
      }
    }
  } else if (poppy) {
    // Thin, overlapping bowls with torn, fluted rims and a dark throat.
    for (let j = 0; j < 4; j++) {
      const a = (tau * j) / 4
      for (let k = 0; k <= 5; k++) {
        const d = radial(a + (k - 2.5) * 0.381)
        const r = 0.045 + 0.008 * rng() - 0.0017 * (k - 2.5) ** 2
        const curl = 0.024 + 0.013 * rng() + 0.014 * d.z + 0.006 * (j % 2)
        const base = v(center.clone().addScaledVector(d, 0.006), [0.062, 0.019, 0.012], 0, 0, -2)
        v(
          center
            .clone()
            .addScaledVector(d, r * 0.76)
            .setY(head + curl * 0.37),
          [0.78, 0.41, 0.42],
          0,
          0,
          -1,
        )
        v(
          center
            .clone()
            .addScaledVector(d, r)
            .setY(head + curl),
          [1.42, 0.84, 0.63],
          0,
          0,
          -1,
        )
        if (k) for (const m of [base - 3, base - 2]) indices.push(m, m + 1, m + 3, m + 1, m + 4, m + 3)
      }
    }
  } else {
    // A loose spike of small outward-facing, scalloped violet bells.
    for (let j = 0; j < 9; j++) {
      const u = j / 9,
        a = j * 2.4,
        axis = radial(a, 0.34 + u * 0.88).normalize()
      const side = across(axis).normalize(),
        up = axis.clone().cross(side)
      const base = onStem(1 + (u * (end - head)) / head)
      const r = 0.014 - 0.005 * u
      const origin = v(base, [0.33, 0.23, 0.49], 0, 0, -1)
      const heart = v(base.clone().addScaledVector(axis, r * 1.35), [0.48, 0.29, 0.086], 0, 0, -2)
      for (let k = 0; k < 8; k++) {
        const phi = (tau * k) / 8
        const lip = base
          .clone()
          .addScaledVector(side, Math.cos(phi) * r)
          .addScaledVector(up, Math.sin(phi) * r)
        lip.addScaledVector(axis, r * (k % 2 ? 1.9 : 1.28))
        const b = v(lip, k % 2 ? [1.56, 1.43, 1.35] : [0.81, 0.72, 0.95], 0, 0, -1)
        const prev = k ? b - 1 : b + 7
        indices.push(origin, prev, b, heart, prev, b)
      }
    }
    return geo()
  }
  // Raised pollen disc and green reverse. No flat billboard when seen edge-on.
  const top = v(
    center.clone().setY(head + 0.009),
    poppy ? [0.132, 0.124, 0.038] : [1.1, 0.69, 0.083],
    0,
    0,
    -2,
  )
  const base = v(center.clone().setY(head - 0.009), [0.072, 0.125, 0.02], 0, 0, -2)
  for (let i = 0; i < 12; i++) {
    const p = center.clone().addScaledVector(radial((i * tau) / 12), poppy && i % 2 ? 0.016 : 0.011)
    p.y += 0.001 + (p.z - center.z) * 0.38 + (poppy && i % 2 ? 0.006 : 0)
    const ring = v(
      p,
      poppy ? [0.011, 0.005, 0.008] : [0.63 + rng() * 0.32, 0.26 + rng() * 0.13, 0.013],
      0,
      0,
      -2,
    )
    const left = i ? ring - 1 : ring + 11
    indices.push(top, left, ring, base, left, ring)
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

// A single-channel contact map for the entire floor, baked once at load.
// Use soft footprints narrower than the leaves, with no camera dependent LOD.
function contacts(u) {
  const size = 1024,
    cells = new Uint8Array(size * size),
    scale = size / (7 * S)
  const map = new T.DataTexture(cells, size, size, T.RedFormat)
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.generateMipmaps = true
  u.rootShadeMap.value = map
  map.needsUpdate = true
  return (x, z, r, strength) => {
    x = (x + S * 0.5) * scale - 0.5
    z = (z + S * 0.5) * scale - 0.5
    r *= scale
    const rr = r * r
    for (let b = Math.max(0, Math.ceil(z - r)); b <= z + r && b < size; b++) {
      const dz = (b - z) ** 2
      for (let a = Math.max(0, Math.ceil(x - r)); a <= x + r && a < size; a++) {
        const w = 1 - ((a - x) ** 2 + dz) / rr
        if (w <= 0) continue
        const i = a + size * b
        cells[i] = Math.min(255, cells[i] + strength * w * w)
      }
    }
  }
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
    attribute vec4 rootUv;
    uniform sampler2D rootShadeMap;
    attribute vec3 detail;
    varying vec3 tint,tex;varying float depth;
    void main(){
      vec3 local=position;
      // Break up silhouettes without switching models at a distance.
      // The seed varies per plant, independent of the camera and clock.
      float variant=rootUv.z;
      float sun=rootUv.w;
      if(detail.z< -2.5){
        local.y*=.27+variant*variant*(level>3.5?.96:.61);
      }else if(detail.z>-.5&&detail.z<1.5){
        local.xz+=vec2(variant-.4,variant*variant-.4)*position.y*.39;
        local.y*=1.+(variant-.5)*position.x*2.2;
      }else if(detail.z>1.5 && detail.z<2.5){
        float r=length(position.xz-vec2(.062,.0017));
        local.y+=(variant-.53)*max(0.,r-.011)*1.28;
        local.xz+=(variant-.53)*(local.xz-vec2(.062,.0017))*.39;
      }
      vec3 world=(instanceMatrix*vec4(local,1.)).xyz;
      vec3 root=instanceMatrix[3].xyz;
      bool tree=detail.z>2.5&&detail.z<4.5;
      float height=world.y;
      // Neighbouring blades sway together. The foot of a stalk never moves.
      vec2 wind=tree?world.xz:root.xz;
      float wave=sin(time*1.35+wind.y*1.9+wind.x)*.55+sin(time*2.7+wind.x*3.2)*.23;
      world.x+=min(tree?.051:.081,height*height*.3)*wave*(level>4.5?1.:.22);
      vec3 light=texture2D(baked,rootUv.xy).rgb;
      float occlusion=.41+.68*smoothstep(-.02,level<3.5?.137:.251,height);
      vec3 hue=instanceColor;
      if(tree){
        occlusion*=.42+.68*smoothstep(.57,3.8,height);
        light=mix(light,vec3(.59,.57,.49),.43*smoothstep(.2,2.,height));
      }else{
        if(detail.z< -1.5||detail.z>5.5)hue=vec3(1.);
        // Light on the sunward edge of a cluster and a thin transmitted rim.
        vec2 face=(world.xz-root.xz)*vec2(.73,-.38);
        float side=clamp((face.x+face.y)*6.,-1.,1.);
        float contact=texture2D(rootShadeMap,(world.xz+3.2)/44.8).r;
        occlusion*=1.-.37*contact*(1.-smoothstep(.01,.27,height));
        occlusion*=1.+side*(level>3.5?.42:.18);
        if(detail.z< -2.5)occlusion*=1.34;
        if((detail.z<1.5&&detail.z>-.5)||detail.z>4.5){
          float rim=smoothstep(.15,.43,height)*sun*max(0.,side+.25);
          occlusion*=.84+.37*variant+rim*.45;
          hue*=mix(vec3(.89,.99,1.23),vec3(1.14,1.,.79),sun);
          if(level<4.5)hue*=1.24;
        }
      }
      tint=color*hue*(light*light*4.+vec3(.078,.093,.092))*occlusion;
      tex=detail;
      depth=distance(world,cameraPosition);
      gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
    }`,
    fragmentShader:
      sharedGLSL +
      `
    varying vec3 tint,tex;varying float depth;
    uniform sampler2D grassMap,daisyMap,barkMap,leavesMap,rosetteMap;
    void main(){
      vec3 col=tint;
      if(tex.z>.5){
        vec4 photo;
        if(tex.z<1.5)photo=texture2D(grassMap,tex.xy);
        else if(tex.z<2.5||tex.z>5.5)photo=texture2D(daisyMap,tex.xy);
        else if(tex.z<3.5)photo=texture2D(barkMap,tex.xy);
        else if(tex.z<4.5)photo=texture2D(leavesMap,tex.xy,-.5);
        else photo=texture2D(rosetteMap,tex.xy);
        if(tex.z<1.5){
          // Recover colour lost to transparent black at the atlas edges.
          // Leave the finest mips in place to keep distant blades stable.
          if(photo.a<mix(.39,.21,smoothstep(2.,11.,depth)))discard;
          vec3 leaf=min(photo.rgb/max(.65,photo.a),vec3(.61));
          col*=leaf*leaf*vec3(1.07,1.42,1.36)+vec3(.024,.049,.015);
        }else if(tex.z<2.5){
          // Let the scanned silhouette round the tips of the ray florets.
          if(photo.a<.32)discard;
          float vein=min(.74,photo.g/max(.68,photo.a));
          col*=.19+vein*vein*2.43;
        }else{
          if(photo.a<mix(.45,.27,smoothstep(2.,11.,depth)))discard;
          if(tex.z<3.5)col*=photo.rgb*photo.rgb*vec3(.62,.54,.42);
          else if(tex.z<4.5)col*=photo.rgb*photo.rgb*vec3(1.34,1.55,1.12);
          else col*=photo.rgb*photo.rgb*vec3(1.08,1.77,1.39);
        }
      }
      gl_FragColor=vec4(haze(col,depth),1.);
    }`,
  })
  const c = new T.Color()
  const shade = contacts(u)
  const geo = [tussock(rng), flower(rng, 1, w.index), flower(rng, 2, w.index), rosette(rng)],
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
    const density = w.index - 3
    for (const flora of [0, 3, 1, 2]) {
      const blooming = flora === 1 || flora === 2
      const grid = 32
      const count = [grid * grid, [106, 194, 225][density], [47, 78, 84][density], 304][flora],
        g = new T.BufferGeometry()
      // Only the root lighting varies between bays. Share all the blade and petal data.
      g.setIndex(geo[flora].index)
      for (const [key, attr] of Object.entries(geo[flora].attributes)) g.setAttribute(key, attr)
      const mesh = new T.InstancedMesh(g, mat, count)
      const roots = new Float32Array(count * 4),
        face = w.faces[field.floor]
      let i = 0
      for (let sample = 0; sample < count; sample++) {
        const a = flora ? rng() : ((sample % grid) + rng()) / grid,
          b = flora ? rng() : (Math.floor(sample / grid) + rng()) / grid,
          wx = (a - 0.5) * S + field.x,
          wz = (b - 0.5) * S + field.z
        const lush = growth(wx, wz)
        // The tall, damp areas favour broader leaves. Flowers gather in
        // smaller drifts that continue uninterrupted across room boundaries.
        const zone =
          Math.sin(wx * 0.53 + wz * 0.31 + w.index) * 0.68 +
          Math.sin(wz * 0.86 + Math.cos(wx * 0.54) * 1.75) * 0.43
        const meadow = Math.sin(wx * 1.72 + wz * 0.49) * Math.cos(wz * 1.13 + wx * 0.7)
        const moisture = T.MathUtils.smoothstep(lush * 0.48 + zone * 0.6, -1.34, 1.46)
        const patchiness = 0.29 * Math.cos(wx * 4.5 + wz) * Math.cos(wz * 3.1)
        if (flora === 3) {
          if (rng() > 0.27 + 0.67 * moisture + 0.34 * meadow + patchiness) continue
        } else if (blooming) {
          const chance = flora === 2 ? 0.52 - 0.45 * zone - 0.39 * meadow : 0.62 + 0.39 * zone + 0.43 * meadow
          if (rng() > chance + patchiness) continue
        }
        if (w.entry && wz > w.entry.z - 0.68 && Math.abs(wx - w.entry.x) < 1.48) continue
        if (w.index === 5 && Math.abs(wx - w.ex) < 1.32 && wz < w.bottom + 0.57) continue
        if (barriers.length && barriers.some((b) => Math.abs(wx - b.x) < b.w && Math.abs(wz - b.z) < b.l))
          continue
        const height = [0.65, 0.89, 1.02][density]
        const k = (0.63 + 0.69 * rng()) * (0.68 + 0.69 * moisture + 0.17 * meadow) * height
        o.position.set(wx, -0.007, wz)
        o.rotation.set(0, tau * rng(), 0)
        const spread = 0.89 + 0.49 * rng()
        const blend = zone * 0.65 + meadow * 0.65 + (rng() - 0.5) * 0.49
        if (!blooming) {
          const warmth = [0.085, 0.21, 0.39][density] + 0.3 * blend
          c.setRGB(
            0.58 + 0.6 * warmth + 0.17 * rng(),
            0.74 + 0.22 * moisture + 0.16 * rng(),
            0.76 - 0.22 * warmth + 0.34 * rng(),
          )
          if (flora === 3) {
            const size = 0.49 + 0.46 * rng() + 0.36 * moisture
            o.scale.set(size, k * 0.91 + 0.36, size * spread)
            c.multiplyScalar(1.21)
            shade(wx, wz, 0.147 * size, 162)
          } else {
            o.scale.set(spread, k, 0.84 + 0.36 * rng())
            shade(wx, wz, 0.165 * spread, 84 + 35 * k)
            if (density > 0) shade(wx - 0.144 * k, wz + 0.075 * k, 0.159 * spread, 51)
          }
        } else {
          o.rotation.z = (rng() - 0.5) * 0.79
          const scale = (0.57 + rng() * 0.64) * (w.index === 3 ? 0.83 : 1)
          o.scale.set(scale, (0.51 + k * 0.58) * scale, scale * (0.83 + 0.28 * rng()))
          shade(wx, wz, 0.086 * scale, 112)
          if (flora === 1) {
            if (blend < -0.17) c.setRGB(1, 0.57 + 0.23 * rng(), 0.061)
            else if (w.index === 4 && blend > 0.35) c.setRGB(1, 0.51, 0.51)
            else c.setRGB(1, 0.96, 0.8 + 0.19 * rng())
          } else if (w.index === 5) {
            c.setRGB(1.05, 0.034 + 0.12 * Math.max(0, blend + 0.34), 0.013)
          } else {
            c.setRGB(0.37 + 0.21 * rng(), 0.26 + 0.16 * rng(), 1.13)
          }
        }
        c.multiplyScalar(0.73 + 0.43 * rng())
        o.updateMatrix()
        mesh.setMatrixAt(i, o.matrix)
        mesh.setColorAt(i, c)
        roots[i * 4] = (face.x + a * face.w) / W
        roots[i * 4 + 1] = (face.y + b * face.h) / H
        roots[i * 4 + 2] = rng()
        roots[i * 4 + 3] = T.MathUtils.clamp(zone * 0.5 + 0.56, 0, 1)
        i++
      }
      if (!i) {
        mesh.dispose()
        g.dispose()
        continue
      }
      mesh.count = i
      g.setAttribute('rootUv', new T.InstancedBufferAttribute(roots, 4))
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
      const roots = new Float32Array([(face.x + face.w * 0.5) / W, (face.y + face.h * 0.5) / H, 0, 0])

      geometry.setAttribute('rootUv', new T.InstancedBufferAttribute(roots, 4))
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
