import * as T from 'three'
import { architecture, noiseMap, skyDome, sharedGLSL } from './surface.js'
import { decorate, submergedLayer } from './props.js'
import { materials, asset } from './materials.js'
import { cross, exitLight } from './play.js'
import { slot } from './world.js'
import { visibleRooms } from './visibility.js'
import { meadow } from './plants.js'

const vert = `varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`
// Integrate sunlight into the bloom buffer's spare alpha channel at 1/5 scale.
const bright = `
uniform sampler2D frame,depthTex,lampMap,grain;
uniform mat4 rayMatrix;
uniform vec3 eye;
uniform float nearZ,farZ,level;
float sunVolume(vec2 uv, float depth){
  vec3 ray=(rayMatrix*vec4(uv*2.-1.,1.,1.)).xyz-eye/farZ;
  float span=min(15.,depth*length(ray));
  vec3 strideV=normalize(ray)*span/12.;
  float seed=texture2D(grain,gl_FragCoord.xy/256.).a;
  vec3 p=eye+strideV*seed;
  float shaft=0.;
  float height=level<.5?5.6:level<3.?6.25:6.4;
  for(int j=0;j<12;j++){
    vec2 cell=floor(p.xz/6.4+.5);
    if(level<.5) {
      // Intersect both lips of a tiled shaft. Only light that gets through both
      // reaches the humid air below the opening.
      vec2 dir=vec2(.54,.30);
      vec2 entry=p.xz+dir*(height-p.y)-cell*6.4-vec2(${slot.x},${slot.z});
      vec2 sides=max(abs(entry),abs(entry+dir*${slot.depth}))-vec2(${slot.halfX},${slot.halfZ});
      float inside=step(abs(cell.x-3.),.1)*step(4.,cell.y)*step(cell.y,6.);
      shaft+=inside*(1.-smoothstep(-.095,.19,max(sides.x,sides.y)))*(1.-smoothstep(height-.1,height,p.y));
      p+=strideV;
      continue;
    }
    float radius=-textureLod(lampMap,(cell+.5)/7.,0.).w;
    vec2 projected=p.xz-cell*6.4+vec2(.73,-.38)*(height-p.y+.25);
    float edge=max(abs(projected.x),abs(projected.y));
    float cone=1.-smoothstep(radius-.22,radius+.17,edge);
    shaft+=cone*step(.5,radius)*smoothstep(0.,2.3,p.y+.25)*(1.-smoothstep(height-.4,height,p.y));
    p+=strideV;
  }
  return shaft*span*.08333;
}
uniform vec2 pixel;
varying vec2 vUv;
void main(){
  vec3 c=vec3(0.);
  for(int i=-1;i<2;i++)for(int j=-1;j<2;j++){
    vec3 b=texture2D(frame,vUv+vec2(float(i),float(j))*pixel*1.35).rgb;
    c+=max(vec3(0.),min(b,vec3(8.))-.66);
  }
  float scattering=0.;
  if(level<.5||(level>1.5&&level<2.5)||(level>3.5&&level<4.5)){
    float z=texture2D(depthTex,vUv).r;
    float depth=nearZ*farZ/(farZ-z*(farZ-nearZ));
    scattering=sunVolume(vUv,depth)/15.;
  }
  gl_FragColor=vec4(c/9.,scattering);
}`
const blur = `
varying vec2 vUv;
uniform sampler2D source;
uniform vec2 spread;
void main(){
  vec4 c=texture2D(source,vUv)*.2;
  for(int j=1;j<=4;j++){
    float s=float(j);
    vec2 d=spread*(s*1.95-1.);
    c+=(texture2D(source,vUv-d)+texture2D(source,vUv+d))*(.2-.04*s);
  }
  gl_FragColor=c;
}`
const composite =
  sharedGLSL +
  `
uniform sampler2D frame,depthTex,refl,bloom;
uniform mat4 rayMatrix;
uniform vec3 eye;
uniform vec4 rings[5], stride[5], passage, gait;
uniform vec2 buoy;
uniform sampler2D upstairs;
uniform float nearZ,farZ,exposure;

uniform float dazzle;

uniform vec2 pixel;
varying vec2 vUv;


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
  if(p.z>41.60)return color;
  vec2 q=p.xz;
  vec2 drift=vec2(time*.013,time*.023);
  vec2 wave=(texture2D(grain,q*.061+drift).gb-.5)*.81;
  wave+=(texture2D(grain,q.yx*.145-drift*.71).bg-.5)*.64;
  wave+=(texture2D(grain,q*.33-drift*1.13).gb-.5)*.34;
  wave+=(texture2D(grain,q.yx*.78+drift*2.).bg-.5)*.22;
  // A foot drives water ahead and to both sides, then leaves a turbulent trough.
  float rip=0.,foam=0.;
  if(dot(q-eye.xz,q-eye.xz)<28.)for(int i=0;i<5;i++){
    vec4 r=rings[i];
    float age=time-r.z;
    if(age<0. || age>1.55)continue;
    vec2 fw=stride[i].xy,side=vec2(-fw.y,fw.x);
    vec2 offset=q-r.xy;
    // The wake is exponentially small beyond the expanding front.
    float extent=.68+age*1.25;
    if(dot(offset,offset)>extent*extent)continue;
    vec2 at=vec2(dot(side,offset),dot(fw,offset));
    at+=.026*wave+.018*(textureLod(grain,offset*.74+age*.12,0.).gb-.5);
    float radius=.09+age*1.14;
    float along=at.y-.21*(1.-exp(-age*5.))*r.w;
    vec2 shaft=vec2(at.x,along*(along>0.? .88:.57));
    float l=length(shaft);
    float front=l-radius;
    float thrust=(.62+.36*shaft.y/max(.06,l)+.14*stride[i].z*sign(at.x));
    float crest=sin(front*31.+.38)*exp(-abs(front)*8.-age*2.35)*r.w*thrust;
    float trail=exp(-abs(abs(at.x)-.105+min(0.,along)*.32)*18.-abs(along)*2.9-age*4.)*r.w;
    vec2 eddy=textureLod(grain,q*1.51+age*.38,0.).gb-.5;
    wave+= (side*shaft.x+fw*shaft.y)/max(.06,l)*crest*2.7;
    wave+= (eddy*2.8+side*sign(at.x)*.8)*trail;
    rip+=abs(crest)*.52+trail*.27;
    foam+=smoothstep(.2,.82,trail+abs(crest)*.71)*smoothstep(.12,.48,length(eddy))*.78;
  }
  // Displace a small wedge ahead of each shin between heel strikes.
  vec2 offsetLeg=q-eye.xz;
  if(gait.z>.01 && dot(offsetLeg,offsetLeg)<2.25){
    vec2 side=vec2(-gait.y,gait.x);
    vec2 uvLeg=vec2(dot(offsetLeg,side),dot(offsetLeg,gait.xy));
    for(int j=0;j<2;j++){
      float leg=float(j)*2.-1.;
      vec2 at=uvLeg-vec2(.132*leg,leg*gait.w*.18);
      float bow=at.y-.14+abs(at.x)*.71;
      float amount=gait.z*exp(-abs(bow)*19.-abs(at.x)*5.5);
      wave+=amount*(gait.xy*.79+side*sign(at.x))*(1.+wave.x*.65);
      foam+=amount*smoothstep(.35,.91,textureLod(grain,q*1.9+time*.143,0.).r);
    }
  }
  float amp=level<.5?.71:level<1.5?1.39:.93;
  vec3 normal=normalize(vec3(wave.x*.19*amp,1.,wave.y*.19*amp));
  float facing=clamp(dot(normal,-normalize(ray)),0.,1.);
  float F=.066+.91*pow(1.-facing,4.35);
  // Measure clearance in metres below the surface. At a shallow viewing
  // angle a tiny vertical UV shift can otherwise see past the foot of a wall.
  float clearance=(depth-t)*(-ray.y);
  float calm=smoothstep(.012,min(water*.82,.095+.015*t),clearance);
  vec2 delta=wave*vec2(.055,.107)*amp*calm/(1.+.11*t);
  float rimDist=length(q-buoy);
  float nearRing=1.-smoothstep(.48,.84,rimDist);
  vec2 mr=vec2(uv.x,1.-uv.y)+delta*(1.-nearRing*.88);
  vec3 reflection=texture2D(refl,clamp(mr,vec2(.003),vec2(.997))).rgb;
  // Shorten the refracted ray at solid edges so it cannot sample under a wall.
  float contact=smoothstep(.0,.085+.014*t,depth-t);
  vec2 refractUV=uv+contact*(delta*.41+vec2(0.,-.021/(1.+.1*t)));
  if(depthAt(refractUV)<t)refractUV=uv;
  vec3 floorCol=texture2D(frame,refractUV).rgb;
  float len=max(0.,min(depth-t,water/max(.01,facing)));
  vec3 trans=exp(-len*vec3(1.7,.58,.49));
  vec3 scatter=level<.5?vec3(.001,.036,.034):vec3(.018,.19,.24);
  vec3 body=floorCol*trans+scatter*(1.-trans)*(.26+min(1.,length(floorCol)));
  // A crest scatters the available light. Leave reflected lamps to Fresnel.
  float incident=dot(body,vec3(.2126,.7152,.0722));
  vec3 froth=mix(body,vec3(incident),.73)*2.65;
  body*=1.+.26*min(1.,rip);
  body=mix(body,froth,min(.66,foam*.85));
  vec3 surface=mix(body,reflection,F)+reflection*.057;
  if(nearRing>0.){
    float contact=abs(rimDist-.355);
    float shadow=abs(length(q+vec2(.02,.04)-buoy)-.355);
    surface*=1.-.56*(1.-smoothstep(.084,.245,shadow));
    surface+=vec3(.11,.18,.17)*(1.-smoothstep(.002,.012,abs(contact-.112)));
    surface+=reflection*(1.-smoothstep(.078,.158,contact))*.17;
  }
  return mix(color*vec3(.72,.79,.78),surface,contact);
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
  if(z<10.){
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
  vec4 glow=texture2D(bloom,uv);
  vec3 light=glow.rgb;
  c+=light*.193+(level<.5?vec3(.036,.039,.029):vec3(.049,.039,.023))*glow.a*15.;
  c+=dazzle*(.061+c*1.75+light*1.7)*vec3(1.,.97,.91);
  c*=exposure*(1.-.56*dot(center,center));
  c=film(c);
  c=pow(c,vec3(.467));
  c=mix(c,vec3(dot(c,vec3(.24,.65,.11))),.09);
  c+=vec3(.007,.009,.011);
  float dust=texture2D(grain,(gl_FragCoord.xy+floor(time*19.)*vec2(17.,31.))/256.).a;
  c+=(dust-.5)*.022;
  if(abs(passage.w)>.5) {
    vec3 ray=(rayMatrix*vec4(uv*2.-1.,1.,1.)).xyz-eye/farZ;
    float t=(passage.z-eye.z)/ray.z;
    vec2 at=eye.xy+t*ray.xy-passage.xy;
    // At a jamb a bilinear sample can straddle the lower-resolution preview
    // and its clear colour. Keep its footprint inside the real opening.
    vec2 dx=vec2(dFdx(at.x),dFdy(at.x)),dy=vec2(dFdx(at.y),dFdy(at.y));
    if(ray.z*passage.w<0. && t>=0. && t<z+.003 && abs(at.x)<1.38 && at.y>=0. && at.y<2.94){
      vec2 margin=min(vec2(.048),1.46*(abs(dx)+abs(dy)));
      vec2 correction=clamp(at,vec2(-1.38,0.)+margin,vec2(1.38,2.94)-margin)-at;
      vec2 shift=dx*(correction.x/max(1.e-10,dot(dx,dx)))+dy*(correction.y/max(1.e-10,dot(dy,dy)));
      c=texture2D(upstairs,uv+pixel*shift).rgb;
    }
  }
  gl_FragColor=vec4(mix(c,vec3(1.),smoothstep(.15,1.,dazzle)),1.);
}`
export class View {
  constructor(canvas, sharedRenderer = null) {
    const r = (this.renderer =
      sharedRenderer ||
      new T.WebGLRenderer({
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
    this.preview = new T.WebGLRenderTarget(1, 1, { depthBuffer: false })
    this.glow = target(false)
    this.temp = target(false)
    this.frustum = new T.Frustum()
    this.proj = new T.Matrix4()
    this.doorway = new T.Box3()
    this.cam = new T.PerspectiveCamera(69, 1, 0.074, 70)
    this.refCam = this.cam.clone()
    this.cam.layers.enable(submergedLayer)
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
        ceiling: 0,
        probeMap: null,
        time: 0,
        water: 0,
        mirror: 0,
        grain,
        baked: null,
        mist: new T.Color(),
        pixel: new T.Vector2(),
        exposure: 1,
        dazzle: 0,
        buoy: new T.Vector2(-90, -90),
        passage: new T.Vector4(),
        upstairs: null,
        fault: Array.from({ length: 8 }, () => new T.Vector3(-100, 0, -100)),
        nearZ: this.cam.near,
        farZ: this.cam.far,
        eye: this.cam.position,
        rayMatrix: new T.Matrix4(),
        rings: Array.from({ length: 5 }, () => new T.Vector4(0, 0, -10, 0)),
        gait: new T.Vector4(),
        stride: Array.from({ length: 5 }, () => new T.Vector4()),
        lampMap: null,
        groundMap: null,
        groundNormalMap: null,
        rootShadeMap: null,
        paintMap: null,
        leavesMap: null,
        barkMap: null,
        causticMap: null,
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
    this.resize(!!sharedRenderer)
  }
  resize(preview = false) {
    const w = innerWidth,
      h = innerHeight
    const ratio = Math.min(devicePixelRatio, 1.35, Math.sqrt(2350000 / (w * h))) * this.scale
    const a = Math.max(2, Math.round(w * ratio)),
      b = Math.max(2, Math.round(h * ratio))
    this.cam.aspect = w / h
    this.cam.updateProjectionMatrix()
    if (!preview) this.renderer.setSize(a, b, false)
    if (preview) this.preview.setSize(a, b)
    this.main.setSize(a, b)
    this.ref.setSize(Math.ceil(a * 0.56), Math.ceil(b * 0.56))
    this.glow.setSize(Math.ceil(a / 5), Math.ceil(b / 5))
    this.temp.setSize(this.glow.width, this.glow.height)
    this.horizontal.material.uniforms.spread.value.set((0.006 * h) / w, 0)
    this.vertical.material.uniforms.spread.value.set(0, 0.006)
    this.u.pixel.value.set(1 / a, 1 / b)
  }
  disposeScene() {
    if (!this.scene) return
    const materials = new Set()
    this.scene.traverse((o) => {
      if (o.isInstancedMesh) o.dispose()
      o.geometry?.dispose()
      if (o.material) materials.add(o.material)
    })
    for (const m of materials) {
      m.map?.dispose()
      m.dispose()
    }
    this.u.baked.value.dispose()
    this.u.probeMap.value.dispose()
    this.u.lampMap.value?.dispose()
    this.u.rootShadeMap.value?.dispose()
    this.u.rootShadeMap.value = null
    this.scene = null
  }
  dispose() {
    this.disposeScene()
    for (const pass of [this.highlights, this.horizontal, this.vertical, this.post]) {
      pass.geometry.dispose()
      pass.material.dispose()
    }
    for (const target of [this.main, this.ref, this.temp, this.glow, this.preview]) target.dispose()
    this.u.grain.value.dispose()
  }
  async load(world, background = false) {
    // Split scene construction across frames while the current floor remains playable.
    let started = performance.now()
    const budget = async () => {
      if (!background || performance.now() - started < 1.6) return
      await new Promise((resolve) => requestAnimationFrame(resolve))
      started = performance.now()
    }
    const { index, f } = world
    const [light, probe] = await Promise.all([
      this.loader.loadAsync(asset('./light/' + index + '.png')),
      this.loader.loadAsync(asset('./light/probe' + index + '.png')),
      materials(index, this.u),
    ])
    light.flipY = false
    light.minFilter = T.LinearFilter
    light.generateMipmaps = false
    if (background) {
      await light.image.decode()
      await budget()
    }
    this.disposeScene()
    const scene = (this.scene = new T.Scene())
    this.world = world
    const u = this.u
    u.baked.value = light
    probe.flipY = false
    probe.minFilter = T.LinearFilter
    probe.generateMipmaps = false
    u.probeMap.value = probe
    u.ceiling.value = f.height
    // Index specular sources by room instead of choosing three relative to the moving camera.
    const cells = new Float32Array(7 * 7 * 4)
    for (const l of world.lights) {
      const [x, y, z] = l.c,
        i = (Math.round(x / 6.4) + 7 * Math.round(z / 6.4)) * 4
      if (z >= -3.2 && i >= 0 && i < cells.length)
        cells.set([x, y, z, l.kind === 'strip' ? 0.17 : l.kind === 'well' ? 2 : 1], i)
    }
    for (const room of Object.values(world.rooms))
      if (room.aperture)
        cells[(Math.round(room.x / 6.4) + 7 * Math.round(room.z / 6.4)) * 4 + 3] = -room.aperture
    const grid = (u.lampMap.value = new T.DataTexture(cells, 7, 7, T.RGBAFormat, T.FloatType))
    grid.needsUpdate = true
    u.water.value = f.water
    u.level.value = index
    u.fault.value.forEach((v) => v.set(-100, 0, -100))
    world.lights.filter((l) => l.flicker).forEach((l, i) => u.fault.value[i]?.fromArray(l.c))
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
    u.exposure.value = [1.01, 0.91, 1.06, 1.02, 1, 0.82][index]
    u.rings.value.forEach((v) => v.set(0, 0, -10, 0))
    scene.background = u.mist.value
    // Reject covered tile and plaster fragments before the expensive material shader.
    const shell = architecture(world, u)
    this.select = shell.userData.select
    const depth = new T.Mesh(
      shell.geometry,
      new T.ShaderMaterial({
        uniforms: u,
        side: T.DoubleSide,
        colorWrite: false,
        vertexShader: `varying float height;void main(){height=position.y;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
        fragmentShader: `uniform float mirror,water;varying float height;void main(){if(mirror>.5&&height<water-min(.085,water*.35))discard;gl_FragColor=vec4(0.);}`,
      }),
    )
    depth.renderOrder = -2
    shell.renderOrder = -1
    scene.add(depth, shell)
    if (f.water) scene.add(droplets(u))
    if (world.skylights.length || index === 5) scene.add(skyDome(u, world))
    await budget()
    this.animation = await decorate(scene, world, u, budget)
    this.plants = await meadow(scene, world, u, budget)
    if (background) {
      const textures = new Set([
        light,
        u.grain.value,
        ...Object.entries(u)
          .filter(([k, v]) => k.endsWith('Map') && v.value)
          .map(([, v]) => v.value),
      ])
      scene.traverse((o) => {
        if (o.material?.map) textures.add(o.material.map)
      })
      for (const map of textures) {
        await budget()
        if (map.image?.decode) await map.image.decode()
        this.renderer.initTexture(map)
      }
    }
    await budget()
    // Three compiles distinct programs for the linear HDR buffer and the output canvas.
    const renderer = this.renderer,
      previous = renderer.getRenderTarget()
    renderer.setRenderTarget(this.main)
    let compiled
    try {
      compiled = renderer.compileAsync(scene, this.cam)
    } finally {
      renderer.setRenderTarget(previous)
    }
    await compiled
    if (background) {
      // Allocate attachments ahead of the first frame that sees the landing.
      for (const target of [this.main, this.ref, this.glow, this.temp, this.preview]) {
        await budget()
        this.renderer.initRenderTarget(target)
      }
      // Queue vertex buffers in small groups instead of uploading an entire floor
      // at the first stair. Scissoring leaves only a single fragment to shade.
      const meshes = []
      scene.traverse((o) => {
        if (o.isMesh || o.isPoints) meshes.push(o)
      })
      const visible = meshes.map((o) => o.visible)
      const culled = meshes.map((o) => o.frustumCulled)
      // Warm the buffers without transforming several million grass vertices.
      const counts = meshes.map((o) => o.count)
      for (const o of meshes) if (o.isInstancedMesh) o.count = 1
      const camera = this.cam
      this.main.scissorTest = true
      this.main.scissor.set(0, 0, 1, 1)
      for (let j = 0; j < meshes.length; j += 14) {
        await budget()
        const previous = renderer.getRenderTarget()
        for (let i = 0; i < meshes.length; i++) {
          meshes[i].visible = i >= j && i < j + 14
          meshes[i].frustumCulled = false
        }
        try {
          renderer.setRenderTarget(this.main)
          renderer.render(scene, camera)
        } finally {
          renderer.setRenderTarget(previous)
        }
      }
      this.main.scissorTest = false
      this.main.scissor.set(0, 0, this.main.width, this.main.height)
      meshes.forEach((mesh, i) => {
        mesh.visible = visible[i]
        mesh.frustumCulled = culled[i]
        if (mesh.isInstancedMesh) mesh.count = counts[i]
      })
    }
  }
  splash(x, z, dx, dz, side) {
    const i = this.cursor++ % 5,
      speed = Math.max(0.01, Math.hypot(dx, dz))
    this.u.rings.value[i].set(x, z, this.u.time.value, Math.min(1.6, 0.64 * speed))
    this.u.stride.value[i].set(dx / speed, dz / speed, side, speed)
  }
  draw(player, t, dt, menu, next = null, preview = false) {
    const { renderer: r, cam, refCam: rc, world, scene, u } = this
    if (!world) return
    const { x, z, y, yaw, pitch, roll } = player
    const look = menu ? null : player.look
    const sway = menu ? 0 : (player.sway || 0) + (look?.side || 0)
    cam.position.set(x + Math.cos(yaw) * sway, y + (look?.lift || 0), z - Math.sin(yaw) * sway)
    const fov = 69 + (menu ? 0 : (player.sprintLens || 0) * 2.45)
    if (Math.abs(cam.fov - fov) > 0.001) {
      cam.fov = fov
      cam.updateProjectionMatrix()
    }
    cam.rotation.set(
      pitch + (menu ? 0 : player.nod || 0) + (look?.tilt.offset || 0),
      yaw + (look?.pan.offset || 0),
      roll + (look?.bank || 0),
      'YXZ',
    )
    u.dazzle.value = exitLight(world, player)
    u.passage.value.w = 0
    u.upstairs.value = null
    const visible = visibleRooms(world, cam.position)
    cam.updateMatrixWorld()
    if (next?.ready || this.plants)
      this.frustum.setFromProjectionMatrix(
        this.proj.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse),
      )
    if (next?.ready) {
      const back = next.w.index < world.index
      const [cx, cy, cz, sign] = back
        ? [world.entry.x, world.entry.height, world.entry.z, -1]
        : [world.ex, world.base + 2.56, world.landing, 1]
      // Check the whole opening, even at grazing angles. Never recurse into another portal.
      const distance = sign * (z - cz)
      this.doorway.min.set(cx - 1.383, cy, cz - 0.05)
      this.doorway.max.set(cx + 1.383, cy + 2.95, cz + 0.05)
      if (
        distance >= -0.01 &&
        (distance < 8 || visible.has(back ? world.f.start : world.f.end)) &&
        this.frustum.intersectsBox(this.doorway)
      ) {
        next.view.draw(
          {
            ...player,
            ...cross(world, next.w, player),
          },
          t,
          dt,
          false,
          null,
          true,
        )
        u.passage.value.set(cx, cy, cz, sign)
        u.upstairs.value = next.view.preview.texture
      }
    }
    if (menu) {
      cam.rotation.y += Math.sin(t * 0.12) * 0.026
      cam.position.y += Math.sin(t * 0.41) * 0.009
    }
    if (menu) cam.updateMatrixWorld()
    u.rayMatrix.value.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse)
    u.time.value = t
    const speed = Math.hypot(player.dx, player.dz) || 0.0001
    u.gait.value.set(
      player.dx / speed,
      player.dz / speed,
      u.water.value > player.ground + 0.018 && !preview ? Math.min(1.2, speed * 0.49) : 0,
      Math.cos(player.step * Math.PI),
    )
    u.buoy.value.set(-90, -90)
    this.select(visible)
    this.animation(player, t, dt, visible)
    this.plants?.(visible, this.frustum)
    r.info.reset()
    if (u.water.value > 0.01) {
      rc.position.set(cam.position.x, 2 * u.water.value - cam.position.y, cam.position.z)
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
    r.setRenderTarget(preview ? this.preview : null)
    r.render(this.post, this.screen)
    if (preview) r.setRenderTarget(null)
  }
}

function droplets(uniforms) {
  const g = new T.BufferGeometry()
  const data = []
  for (let i = 0; i < 5; i++) for (let j = 0; j < 52; j++) data.push(i, j, ((j * 31) % 53) / 53)
  g.setAttribute('position', new T.Float32BufferAttribute(data, 3))
  const points = new T.Points(
    g,
    new T.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      // Scatter a fraction of the scene colour at the drop, even in deep shadow.
      blending: T.CustomBlending,
      blendSrc: T.DstColorFactor,
      blendDst: T.OneFactor,
      blendSrcAlpha: T.ZeroFactor,
      blendDstAlpha: T.OneFactor,
      vertexShader: `
    uniform vec4 rings[5],stride[5];uniform float time,water,mirror;
    varying float alpha;
    void main(){
      int i=int(position.x);vec4 r=rings[i];
      float a=position.y*2.39996;float rnd=position.z;
      float t=time-r.z-.038*rnd;
      float h=(.42+rnd*1.26)*r.w*t-4.91*t*t;
      if(h<=0.||mirror>.5||water<.01){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;return;}
      vec2 dir=vec2(cos(a),sin(a));
      vec2 q=r.xy+dir*(.078+t*(.46+.33*sin(a*7.))*r.w)+stride[i].xy*t*r.w*.61;
      vec4 v=viewMatrix*vec4(q.x,water+h,q.y,1.);
      gl_Position=projectionMatrix*v;
      gl_PointSize=clamp((2.3+2.6*fract(a*2.))/(-v.z),1.,7.);
      alpha=smoothstep(0.,.04,h)*.47;
    }`,
      fragmentShader: `
    varying float alpha;
    void main(){
      float d=length(gl_PointCoord-.5);
      gl_FragColor=vec4(vec3(alpha*1.8*(1.-smoothstep(.23,.49,d))),1.);
    }`,
    }),
  )
  points.frustumCulled = false
  return points
}
