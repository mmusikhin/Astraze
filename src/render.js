import * as T from 'three'
import { architecture, noiseMap, skyDome, sharedGLSL } from './surface.js'
import { decorate } from './props.js'
import { meadow } from './plants.js'

const vert = `varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`
const bright = `
uniform sampler2D frame;
uniform vec2 pixel;
varying vec2 vUv;
void main(){
  vec3 c=vec3(0.);
  for(int i=-1;i<2;i++)for(int j=-1;j<2;j++){
    vec3 b=texture2D(frame,vUv+vec2(float(i),float(j))*pixel*1.35).rgb;
    c+=max(vec3(0.),min(b,vec3(8.))-.66);
  }
  gl_FragColor=vec4(c/9.,1.);
}`
const blur = `
varying vec2 vUv;
uniform sampler2D source;
uniform vec2 spread;
void main(){
  vec3 c=texture2D(source,vUv).rgb*.2;
  for(int j=1;j<=4;j++){
    float s=float(j);
    vec2 d=spread*(s*1.95-1.);
    c+=(texture2D(source,vUv-d).rgb+texture2D(source,vUv+d).rgb)*(.2-.04*s);
  }
  gl_FragColor=vec4(c,1.);
}`
const composite =
  sharedGLSL +
  `
uniform sampler2D frame,depthTex,refl,bloom;
uniform mat4 rayMatrix;
uniform vec3 eye;
uniform vec4 rings[5];
uniform float nearZ,farZ,exposure;
uniform vec2 pixel;
varying vec2 vUv;

vec3 glow(vec2 uv) {
  return texture2D(bloom,uv).rgb;
}
float depthAt(vec2 uv){
  float z=texture2D(depthTex,uv).r;
  return nearZ*farZ/(farZ-z*(farZ-nearZ));
}
vec3 pool(vec3 color,vec2 uv){
  vec3 ray=(rayMatrix*vec4(uv*2.-1.,1.,1.)).xyz-eye/farZ;
  if(ray.y>=-.00001)return color;
  float t=(water-eye.y)/ray.y;
  float depth=depthAt(uv);
  if(t>depth||t<0.)return color;
  vec3 p=eye+t*ray;
  vec2 q=p.xz;
  vec2 drift=vec2(time*.013,time*.023);
  vec2 wave=(texture2D(grain,q*.061+drift).gb-.5)*.81;
  wave+=(texture2D(grain,q.yx*.145-drift*.71).bg-.5)*.64;
  wave+=(texture2D(grain,q*.33-drift*1.13).gb-.5)*.34;
  wave+=(texture2D(grain,q.yx*.78+drift*2.).bg-.5)*.22;
  float rip=0.;
  for(int i=0;i<5;i++){
    vec4 r=rings[i];
    float age=time-r.z;
    vec2 offset=q-r.xy;
    float dist=length(offset);
    float phase=dist-age*1.84;
    float pulse=sin(phase*28.)*exp(-abs(phase)*5.-age*1.9)*r.w;
    wave+=offset/max(.05,dist)*pulse;
    rip+=abs(pulse);
  }
  float amp=level>.5&&level<1.5?1.59:1.;
  vec3 normal=normalize(vec3(wave.x*.19*amp,1.,wave.y*.19*amp));
  float facing=clamp(dot(normal,-normalize(ray)),0.,1.);
  float F=.115+.84*pow(1.-facing,3.8);
  vec2 delta=wave*vec2(.055,.107)*amp/(1.+.11*t);
  vec2 mr=vec2(uv.x,1.-uv.y)+delta;
  vec3 reflection=texture2D(refl,clamp(mr,vec2(.003),vec2(.997))).rgb;
  vec2 refractUV=uv+delta*.41+vec2(0.,-.021/(1.+.1*t));
  if(depthAt(refractUV)<t)refractUV=uv;
  vec3 floorCol=texture2D(frame,refractUV).rgb;
  float len=max(0.,min(depth-t,water/max(.01,facing)));
  vec3 trans=exp(-len*vec3(1.7,.58,.49));
  vec3 scatter=level<.5?vec3(.001,.036,.034):vec3(.018,.19,.24);
  vec3 body=floorCol*trans+scatter*(1.-trans)*(.26+min(1.,length(floorCol)));
  body+=vec3(.06,.18,.19)*rip;
  return mix(body,reflection,F)+reflection*.085;
}
vec3 film(vec3 x){
  // Shoulder compression retains colour separation above middle grey.
  return clamp((x*(2.08*x+.12))/(x*(2.02*x+.73)+.20),0.,1.);
}
void main(){
  vec2 uv=vUv,center=uv-.5;
  vec3 c=texture2D(frame,uv).rgb;
  vec3 a=texture2D(frame,uv+pixel*vec2(.52,.52)).rgb;
  vec3 b=texture2D(frame,uv-pixel*vec2(.52,.52)).rgb;
  vec3 h=texture2D(frame,uv+pixel*vec2(.52,-.52)).rgb;
  vec3 k=texture2D(frame,uv-pixel*vec2(.52,-.52)).rgb;
  vec3 avg=(a+b+h+k)*.25;
  float contrast=length(c-avg)/(.14+length(c));
  c=mix(c,avg,smoothstep(.04,.44,contrast)*.52);
  // Opposed samples cancel the slope of a flat surface. Darken nearby contacts only.
  float z=depthAt(uv);
  if(z<11. && level>1.5){
    float shadow=0.;
    for(int j=0;j<4;j++){
      float r=float(j)*2.399;
      vec2 t=vec2(cos(r)*pixel.x/pixel.y,sin(r))*.014/(z+.5)*(1.+float(j));
      float a1=z-depthAt(uv+t),a2=z-depthAt(uv-t);
      float curvature=max(.0,a1+a2-.014*z);
      shadow+=smoothstep(.0,.13,curvature)*(1.-smoothstep(.16,.78,max(a1,a2)));
    }
    c*=1.-shadow*.083;
  }
  if(water>.01)c=pool(c,uv);
  vec3 light=glow(uv);
  c+=light*.21;
  c*=exposure*(1.-.56*dot(center,center));
  c=film(c);
  c=pow(c,vec3(.467));
  c=mix(c,vec3(dot(c,vec3(.24,.65,.11))),.09);
  c+=vec3(.007,.009,.011);
  float dust=texture2D(grain,(gl_FragCoord.xy+floor(time*19.)*vec2(17.,31.))/256.).a;
  c+=(dust-.5)*.031;
  gl_FragColor=vec4(c,1.);
}`
export class View {
  constructor(canvas) {
    const r = (this.renderer = new T.WebGLRenderer({
      canvas,
      alpha: false,
      antialias: false,
      powerPreference: 'high-performance',
    }))
    r.info.autoReset = false
    const hdr = r.extensions.has('EXT_color_buffer_float') ? T.HalfFloatType : T.UnsignedByteType
    const target = (depthBuffer = true) => new T.WebGLRenderTarget(1, 1, { depthBuffer, type: hdr })
    this.main = target()
    this.main.depthTexture = new T.DepthTexture(1, 1)
    this.ref = target()
    this.glow = target(false)
    this.temp = target(false)
    this.cam = new T.PerspectiveCamera(69, 1, 0.04, 70)
    this.refCam = this.cam.clone()
    this.screen = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
    this.loader = new T.TextureLoader()
    const grain = noiseMap()
    this.u = Object.fromEntries(
      Object.entries({
        frame: this.main.texture,
        depthTex: this.main.depthTexture,
        refl: this.ref.texture,
        bloom: this.glow.texture,
        level: 0,
        time: 0,
        water: 0,
        mirror: 0,
        grain,
        baked: null,
        mist: new T.Color(),
        pixel: new T.Vector2(),
        exposure: 1,
        nearZ: this.cam.near,
        farZ: this.cam.far,
        eye: this.cam.position,
        rayMatrix: new T.Matrix4(),
        rings: Array.from({ length: 5 }, () => new T.Vector4(0, 0, -10, 0)),
        beacons: Array.from({ length: 3 }, () => new T.Vector3()),
      }).map(([k, value]) => [k, { value }]),
    )
    const pass = (fragmentShader) =>
      new T.Mesh(
        new T.PlaneGeometry(2, 2),
        new T.ShaderMaterial({
          uniforms: this.u,
          vertexShader: vert,
          fragmentShader,
          depthTest: false,
          depthWrite: false,
        }),
      )
    this.highlights = pass(bright)
    this.post = pass(composite)
    const filter = (src, spread) => {
      const mesh = pass(blur)
      mesh.material.uniforms = { source: { value: src.texture }, spread: { value: spread } }
      return mesh
    }
    this.horizontal = filter(this.glow, new T.Vector2())
    this.vertical = filter(this.temp, new T.Vector2())
    this.scale = 1
    this.cursor = 0
    this.resize()
  }
  resize() {
    const w = innerWidth,
      h = innerHeight
    const ratio = Math.min(devicePixelRatio, 1.35, Math.sqrt(2350000 / (w * h))) * this.scale
    const a = Math.max(2, Math.round(w * ratio)),
      b = Math.max(2, Math.round(h * ratio))
    this.cam.aspect = w / h
    this.cam.updateProjectionMatrix()
    this.renderer.setSize(a, b, false)
    this.main.setSize(a, b)
    this.ref.setSize(Math.ceil(a * 0.56), Math.ceil(b * 0.56))
    this.glow.setSize(Math.ceil(a / 5), Math.ceil(b / 5))
    this.temp.setSize(this.glow.width, this.glow.height)
    this.horizontal.material.uniforms.spread.value.set((0.006 * h) / w, 0)
    this.vertical.material.uniforms.spread.value.set(0, 0.006)
    this.u.pixel.value.set(1 / a, 1 / b)
  }
  async load(world) {
    const { index, f } = world
    const light = await this.loader.loadAsync('./light/' + index + '.png')
    light.flipY = false
    light.minFilter = T.LinearFilter
    light.generateMipmaps = false
    if (this.scene) {
      const materials = new Set()
      this.scene.traverse((o) => {
        if (o.isInstancedMesh) o.dispose()
        if (o.geometry) o.geometry.dispose()
        if (o.material) materials.add(o.material)
      })
      for (const m of materials) {
        m.map?.dispose()
        m.dispose()
      }
      this.u.baked.value.dispose()
    }
    const scene = (this.scene = new T.Scene())
    this.world = world
    const u = this.u
    u.baked.value = light
    u.water.value = f.water
    u.level.value = index
    u.time.value = 0
    u.mist.value.fromArray(
      [
        [0.012, 0.035, 0.038],
        [0.133, 0.26, 0.38],
        [0.13, 0.21, 0.23],
        [0.25, 0.19, 0.13],
        [0.67, 0.52, 0.52],
        [0.74, 0.81, 1.01],
      ][index],
    )
    u.exposure.value = [1.01, 0.91, 1.06, 1.12, 1, 0.82][index]
    u.rings.value.forEach((v) => v.set(0, 0, -10, 0))
    scene.background = u.mist.value
    scene.add(architecture(world, u))
    if (index >= 2 && index !== 3) scene.add(skyDome(u))
    this.animation = decorate(scene, world, u)
    this.plants = meadow(scene, world, u)
    await this.renderer.compileAsync(scene, this.cam)
  }
  splash(x, z, size = 1) {
    this.u.rings.value[this.cursor++ % 5].set(x, z, this.u.time.value, size)
  }
  draw(player, t, dt, menu) {
    const { renderer: r, cam, refCam: rc, world, scene, u } = this
    if (!world) return
    const { x, z, y, yaw, pitch, roll } = player
    cam.position.set(x, y, z)
    cam.rotation.set(pitch, yaw, roll, 'YXZ')
    if (menu) {
      cam.rotation.y += Math.sin(t * 0.12) * 0.026
      cam.position.y += Math.sin(t * 0.41) * 0.009
    }
    cam.updateMatrixWorld()
    u.rayMatrix.value.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse)
    u.time.value = t
    if (world.index === 0) {
      const target = world.f.water - 0.087 * (Number(player.done[0]) + Number(player.done[1]))
      u.water.value = T.MathUtils.damp(u.water.value, target, 1.35, dt)
    }
    if (world.index === 3) {
      const power = 0.73 + Number(player.done[0]) * 0.19 + Number(player.done[1]) * 0.24
      u.exposure.value = T.MathUtils.damp(u.exposure.value, power, 4, dt)
    }
    this.animation(player, t, dt)
    this.plants?.(player)
    r.info.reset()
    if (world.f.water) {
      let a = 1e6,
        b = a,
        c = a
      const v = u.beacons.value
      for (const l of world.lights) {
        const d = (l.c[0] - x) ** 2 + (l.c[2] - z) ** 2
        if (d >= c) continue
        if (d < a) {
          c = b
          b = a
          a = d
          v[2].copy(v[1])
          v[1].copy(v[0])
          v[0].fromArray(l.c)
        } else if (d < b) {
          c = b
          b = d
          v[2].copy(v[1])
          v[1].fromArray(l.c)
        } else {
          c = d
          v[2].fromArray(l.c)
        }
      }
      rc.position.set(x, 2 * u.water.value - cam.position.y, z)
      rc.rotation.set(-cam.rotation.x, cam.rotation.y, -cam.rotation.z, 'YXZ')
      rc.projectionMatrix.copy(cam.projectionMatrix)
      u.mirror.value = 1
      r.setRenderTarget(this.ref)
      r.render(scene, rc)
      u.mirror.value = 0
    }
    r.setRenderTarget(this.main)
    r.render(scene, cam)
    r.setRenderTarget(this.glow)
    r.render(this.highlights, this.screen)
    r.setRenderTarget(this.temp)
    r.render(this.horizontal, this.screen)
    r.setRenderTarget(this.glow)
    r.render(this.vertical, this.screen)
    r.setRenderTarget(null)
    r.render(this.post, this.screen)
  }
}
