import * as T from 'three'
import { pack } from './world.js'
import { roomIndex } from './visibility.js'
import { random } from './layout.js'

// Periodic multiscale noise. G/B store derivatives for animated water normals.
// The same tile supplies plaster grain, clouds, grout wear and leaf variation.
let sharedGrain
export function noiseMap() {
  if (sharedGrain) return sharedGrain.clone()
  const size = 256,
    rng = random(12929),
    data = new Uint8Array(size * size * 4)
  const heights = new Float32Array(size * size)
  for (let n = 4; n <= size; n *= 2) {
    const g = Float32Array.from({ length: n * n }, () => rng() - 0.5)
    const at = (x, y) => g[(x % n) + (y % n) * n]
    for (let i = 0; i < heights.length; i++) {
      const u = ((i % size) * n) / size,
        v = ((i >> 8) * n) / size,
        x = u | 0,
        y = v | 0
      const a = T.MathUtils.smoothstep(u - x, 0, 1),
        b = T.MathUtils.smoothstep(v - y, 0, 1)
      heights[i] +=
        ((at(x, y) * (1 - a) + at(x + 1, y) * a) * (1 - b) +
          (at(x, y + 1) * (1 - a) + at(x + 1, y + 1) * a) * b) *
        Math.pow(4 / n, 0.86)
    }
  }
  const at = (i, x, y) => heights[((i + x) & 255) + ((((i >> 8) + y) & 255) << 8)]
  for (let i = 0; i < heights.length; i++) {
    data[i * 4] = T.MathUtils.clamp(128 + heights[i] * 178, 0, 255)
    data[i * 4 + 1] = T.MathUtils.clamp(128 + (at(i, -1, 0) - at(i, 1, 0)) * 1150, 0, 255)
    data[i * 4 + 2] = T.MathUtils.clamp(128 + (at(i, 0, -1) - at(i, 0, 1)) * 1150, 0, 255)
    data[i * 4 + 3] = rng() * 255
  }
  const t = new T.DataTexture(data, size, size)
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.magFilter = T.LinearFilter
  t.minFilter = T.LinearMipMapLinearFilter
  t.generateMipmaps = true
  t.needsUpdate = true
  sharedGrain = t
  return t
}

export const sharedGLSL = `
uniform sampler2D grain;
uniform float time,water,level;
uniform vec3 mist;
float noise(vec2 p){return texture2D(grain,p).r;}
vec3 haze(vec3 col,float d){
  float density=level<.5?.036:level<2.5?.046:level<3.5?.032:.029;
  float f=1.-exp(-d*d*density*density);
  return mix(col,mist,f*.94);
}
`
export function clipBatch(geo, ranges) {
  const attr = geo.index
  const { active, select } = roomIndex(ranges, attr.array)
  const indices = new T.BufferAttribute(active, 1).setUsage(T.DynamicDrawUsage)
  geo.setIndex(indices)
  return (visible) => {
    const count = select(visible)
    if (count === null) return
    geo.setDrawRange(0, count)
    if (!count) return
    indices.clearUpdateRanges()
    indices.addUpdateRange(0, count)
    indices.needsUpdate = true
  }
}

export function architecture(world, uniforms) {
  const [width, height] = pack(world.faces)
  const pos = [],
    nrm = [],
    uv = [],
    types = [],
    idx = [],
    bounds = [],
    smooth = [],
    arc = [],
    seams = new Map(),
    edges = [],
    mapping = []
  for (const q of world.faces) {
    const start = types.length
    idx.push(start, start + 1, start + 2, start + 2, start + 3, start)
    for (let i = 0; i < 4; i++) {
      const x = q.x + (i === 1 || i === 2 ? q.w : 0),
        y = q.y + (i >= 2 ? q.h : 0)
      uv.push(x / width, y / height)
      // Joining only normals leaves a seam between two independent light charts.
      // Resolve the irradiance on each side of a curved edge before interpolation.
      const pt = q.p[i],
        nn = q.corners?.[i]
      const at = smooth.length
      smooth.push((x + (i === 1 || i === 2 ? -0.5 : 0.5)) / width, (y + (i >= 2 ? -0.5 : 0.5)) / height, 0)
      if (nn) {
        const key = pt.map((v) => Math.round(v * 10000)).join()
        const other = seams.get(key)
        if (other != null) {
          for (let j = 0; j < 2; j++)
            [smooth[other + j], smooth[at + j]] = [smooth[at + j], smooth[other + j]]
          smooth[at + 2] = smooth[other + 2] = 1
        } else seams.set(key, at)
      }
      arc.push(nn ? (q.h <= 4 ? 1 : 2) : 0)
      mapping.push(...(q.wrap?.[i] || [0, 0]))
      pos.push(...q.p[i])
      nrm.push(...(q.corners?.[i] || q.n))
      types.push(q.m)
      const trim = Math.min(2, q.w - 1)
      bounds.push(
        (q.x + 0.5 + (q.trimStart ? trim : 0)) / width,
        (q.y + 0.5) / height,
        (q.x + q.w - 0.5 - (q.trimEnd ? trim : 0)) / width,
        (q.y + q.h - 0.5) / height,
      )
    }
  }
  // Tall cylinders interpolate the two neighboring charts along the full column.
  for (let i = 0; i < arc.length; i += 4) {
    for (let k = 0; k < 4; k++) {
      const left = (i + (k >= 2 ? 3 : 0)) * 3,
        right = (i + (k >= 2 ? 2 : 1)) * 3
      edges.push(smooth[left], smooth[left + 1], smooth[right], smooth[right + 1])
    }
  }
  const geo = new T.BufferGeometry()
  geo.setIndex(idx)
  for (const [k, v, s] of [
    ['position', pos, 3],
    ['normal', nrm, 3],
    ['uv', uv, 2],
    ['kind', types, 1],
    ['mapping', mapping, 2],
    ['columnEdges', edges, 4],
    ['bounds', bounds, 4],
    ['seam', smooth, 3],
    ['curve', arc, 1],
  ])
    geo.setAttribute(k, new T.Float32BufferAttribute(v, s))
  const mat = new T.ShaderMaterial({
    uniforms,
    side: T.DoubleSide,
    depthFunc: T.EqualDepth,
    depthWrite: false,
    vertexShader: `
    attribute float kind,curve;
    attribute vec3 seam;
    attribute vec4 columnEdges;
    attribute vec2 mapping;
    varying vec4 edgeUv;
    varying vec3 wrapUv;
    uniform sampler2D baked;
    varying vec4 edgeLight;
    attribute vec4 bounds;
    varying vec4 limits;
    varying vec3 p,n;
    varying vec2 lm;
    varying float m;
    void main(){
      p=position;n=normal;m=kind;lm=uv;limits=bounds;
      edgeLight=vec4(0.);
      edgeUv=columnEdges;
      wrapUv=vec3(mapping,curve);
      if(curve>.5&&curve<1.5){
        vec3 a=texture2D(baked,clamp(uv,bounds.xy,bounds.zw)).rgb;
        vec3 b=texture2D(baked,seam.xy).rgb;
        edgeLight=vec4(mix(a,b,.5*seam.z),1.);
      }
      gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
    }`,
    fragmentShader:
      sharedGLSL +
      `
    varying vec3 p,n;
    varying vec2 lm;
    varying float m;
    varying vec4 limits;
    uniform sampler2D baked;
    uniform vec3 fault[8];
    varying vec4 edgeLight;
    uniform sampler2D lampMap,tilesMap,paintMap,groundMap,causticMap;
    uniform sampler2D groundNormalMap,rootShadeMap;
    varying vec4 edgeUv;
    varying vec3 wrapUv;
    vec2 ceramic(vec2 coord) {
      vec2 a=abs(fract(coord)-.5);
      vec2 fw=max(fwidth(coord),vec2(.0001));
      vec2 mask=1.-smoothstep(.481-fw*.49,.481+fw*.49,a);
      float fade=1.-smoothstep(.35,1.,max(fw.x,fw.y));
      float joint=mix(.955,mask.x*mask.y,fade);
      float rim=exp(-abs(max(a.x,a.y)-.456)*110.)*fade;
      return vec2(joint,rim);
    }
    void main(){
      // The clipped prepass already excluded submerged reflections and hidden faces.
      float material=m;
      bool tunnel=level>4.5 && p.z< -3.2;
      vec3 eye=cameraPosition-p;
      float d=length(eye);
      vec3 v=eye/d;
      vec3 l=texture2D(baked,clamp(lm,limits.xy,limits.zw)).rgb;
      l=mix(l,edgeLight.rgb,edgeLight.w);
      if(wrapUv.z>1.5){
        vec3 a=texture2D(baked,edgeUv.xy).rgb;
        vec3 b=texture2D(baked,edgeUv.zw).rgb;
        l=mix(l,mix(a,b,smoothstep(limits.x,limits.z,lm.x)),.5);
      }
      l=4.*l*l;
      if(level<.5) l*=vec3(.271,.302,.277);
      else if(level<1.5)l*=.40;
      else if(level<2.5)l*=.59;
      else if(level<3.5)l*=.7;
      else if(level<4.5) l*=vec3(.87,.75,.70);
      else l*=.87;
      // Local ballast faults attenuate nearby reflected light as well as the diffuser.
      if(level<3.5)for(int j=0;j<8;j++){
        vec3 lamp=fault[j];
        vec2 delta=p.xz-lamp.xz;
        l*=1.-lamp.y*max(0.,1.-dot(delta,delta)*.072);
      }
      vec2 st=abs(n.y)>.75?p.xz:abs(n.x)>.7?p.zy:p.xy;
      if(wrapUv.z>.5)st=wrapUv.xy;
      vec4 micro=texture2D(grain,st*.65);
      vec4 macro=texture2D(grain,st*.122);
      float grainV=texture2D(grain,st*3.).a;
      vec3 base=vec3(.78,.76,.69);
      float ao=1.,spec=0.;
      if(material<1.5 || material>4.5){
        float tile=material<.5?(level<.5?.20:.16):material<1.5?(level<.5?.20:.213333):material<5.5?.6:.40;
        vec2 coord=st/tile;
        vec2 edge=ceramic(coord);
        float tileNoise=texture2D(grain,(floor(coord)+.5)/256.,-8.).a-.5;
        if(material<.5)base=level<.5?vec3(.69,.755,.696):level<1.5?vec3(.71,.81,.9):vec3(.84,.80,.69);
        else if(material<1.5)base=level<.5?vec3(.24,.57,.53):vec3(.34,.62,.68);
        else if(material<5.5)base=vec3(.65,.62,.54);
        else base=level>1.5&&level<2.5?vec3(.68,.66,.54):vec3(.57,.48,.36);
        if(material>.5&&material<1.5&&level>.5&&level<1.5&&abs(mod(p.x+3.2,6.4)-3.2)<.18)base*=vec3(.12,.22,.33);
        float dirt=mix(.23,.61,macro.r);
        vec3 ceramicScan=texture2D(tilesMap,coord*.125).rgb;
        base*=clamp(.65+ceramicScan.r*1.11+ceramicScan.g*.45,.45,1.18);
        if(material<.5 && abs(n.y)<.2 && edgeLight.w<.1) {
          float line=floor(p.y/tile);
          float sea=level<.5?3.:level<1.5?9.:8.;
          if(level<.5){
            // A single course of glazed bottle green just touches the water.
            if(line<sea && abs(p.x-19.2)>3.2)base*=vec3(.21,.49,.485);
          }else if(line==sea||line==sea-3.)base*=level<1.5?vec3(.18,.44,.68):vec3(.35,.47,.29);
          float run=exp(-abs(p.y-water)*1.44);
          float streaks=noise(st*vec2(2.4,.155)+micro.gb*.015)*smoothstep(.15,.55,macro.r+.27*micro.r);
          float scale=smoothstep(.45,.85,.39*micro.r+.43*streaks+.29*macro.r)*run;
          base=mix(base,vec3(.13,.11,.056),scale*.66);
          base*=1.-.095*streaks*(.24+run);
        }
        base*=mix(dirt,1.,edge.x)*(1.+tileNoise*.135+(micro.r-.5)*.09+edge.y*.095+.045*(grainV-.5));
        if(material<.5){
          float wet=exp(-abs(p.y-water)*3.);
          base*=1.-wet*(.12+macro.r*.18);
          float stain=smoothstep(.57,.82,micro.r*.39+macro.r*.55+grainV*.12);
          base*=1.-vec3(.25,.19,.09)*stain*(.3+wet);

          // The glaze rounds over the mortar. The tile's face is almost flat but
          // individual kiln distortions break the light along a grazing angle.
          vec2 tc=fract(coord)-.5;
          vec2 bevel=sign(tc)*smoothstep(.405,.486,abs(tc))*edge.x;
          vec2 bow=bevel*.112+tc*(.019+.019*tileNoise)+.017*(micro.gb-.5);
          vec3 tilt=abs(n.y)>.75?vec3(bow.x,0.,bow.y):abs(n.x)>.7?vec3(0.,bow.y,bow.x):vec3(bow,0.);
          vec3 b=normalize(n+tilt);
          float fres=pow(1.-clamp(abs(dot(b,v)),0.,1.),4.);
          vec3 rv=reflect(-v,b);
          vec2 cell=floor((p.xz+n.xz*.08)/6.4+.5);
          vec4 lamp=texture2D(lampMap,(cell+.5)/7.);
          vec3 delta=lamp.xyz-p;
          vec2 spread=abs(rv.xz*max(0.,delta.y)/max(.015,rv.y)-delta.xz);
          vec2 ext=lamp.w>1.5?vec2(1.24,.87):vec2(.86,.5);
          vec2 bound=spread-ext;
          float rough=.22+length(delta)*(.041+micro.r*.055);
          float streak=1.-smoothstep(-rough,rough,max(bound.x,bound.y));
          float gloss=streak*smoothstep(.02,.15,rv.y)*step(.02,delta.y)*clamp(lamp.w,0.,1.);
          float spot=max(0.,dot(rv,normalize(delta)));
          float local=1.-smoothstep(2.96,3.35,max(abs(p.x-cell.x*6.4),abs(p.z-cell.y*6.4)));
          spec=(.014+.29*fres+local*(.44*gloss+pow(spot,42.)*8.*max(0.,lamp.w)/(5.+dot(delta,delta))))*edge.x;
        }
        if(material>4.5&&material<5.5)base*=.94+.12*grainV;
      }else if(material<3.5){
        // Offset continuous wall planes independently. Change orientation and
        // scale across floors so even the long parapets have no repeating band.
        float plane=dot(n,p);
        float shift=fract(plane*.3271+level*.618);
        vec2 axis=mix(vec2(.184,.193),vec2(.29,.239),shift);
        vec2 worn=st*axis+vec2(shift,fract(plane*.517-level*.39));
        worn.y+=(shift-.5)*.27*st.x;
        if(shift<.5)worn.x=-worn.x;
        vec3 chip=texture2D(paintMap,worn+.09*macro.gb).rgb;
        float island=smoothstep(.33,.76,noise(st*.081)+.21*micro.r);
        chip=mix(vec3(.536,.37,.31),chip,.16+.84*island);
        float flake=smoothstep(.014,.19,.56-chip.r)+.35*smoothstep(.04,.23,chip.g-chip.r+.15);
        base=material>2.5?vec3(.89,.74,.69):level>4.5?vec3(.92,.9,.82):vec3(.82,.71,.55);
        float uneven=.87+.1*micro.r+.08*macro.r+.13*(grainV-.5)+.07*(micro.a-.5);
        float wear=smoothstep(.57,.87,macro.r+micro.r*.16+grainV*.03);
        base*=uneven*(1.-wear*.19)*(.56+chip.r*.82);
        base*=1.-(.31+.36*(1.-smoothstep(.1,2.2,p.y)))*flake;
        if(level>4.5){
          // Chalky cast concrete continues through the last bend and the passage.
          float pits=smoothstep(.78,.97,micro.a*.42+.58*grainV);
          base*=1.-.24*pits;
          base*=.98+.045*noise(st*vec2(.55,.16));
        }
        if(level<3.5&&p.y<.122)base=vec3(.135,.076,.044);
        ao=.72+.28*smoothstep(0.,.72+macro.r,p.y);
      }else{
        // Ground cover continues through the doors. Distort the short turf
        // and its matching relief together to avoid a visible repeat grid.
        vec2 uv=p.xz*.61+macro.gb*.018;
        vec3 sod=texture2D(groundMap,uv).rgb;
        vec3 grassNormal=texture2D(groundNormalMap,uv).rgb*2.-1.;
        float warmth=smoothstep(.22,.88,macro.r+.11*micro.g);
        vec3 shade=mix(vec3(.36,.59,.56),vec3(.79,.76,.53),warmth);
        float light=dot(grassNormal,vec3(.51,.28,.81));
        float tuft=texture2D(rootShadeMap,(p.xz+3.2)/44.8).r;
        base=sod*sod*shade*(.71+.49*micro.r);
        ao=(.78+.43*light)*(1.-.74*tuft);
      }
      if(water>.01 && p.y<water+2.6 && !(level>1.5 && p.y>.285)){
        // Sunlight crosses the moving surface once on the way down and the bounced
        // light grazes the lower tiles. Use a second drifting lobe to avoid a flat scroll.
        float fall=exp(-max(0.,p.y-water)*1.44);
        vec2 u=(p.xz+vec2(.49,-.41)*p.y)*.36;
        vec2 warp=(texture2D(grain,u*.49+time*.021).gb-.5)*.069;
        float ca=texture2D(causticMap,u+warp+time*vec2(.012,-.026)).r;
        float cb=texture2D(causticMap,u.yx*.88-warp.yx+time*vec2(.026,.017)).r;
        float filaments=ca*cb+.45*max(ca,cb);
        float energy=smoothstep(.075,.86,l.g);
        l*=1.+fall*(filaments-.31)*(.39+.75*energy);
        if(p.y<water)base*=vec3(.44,.9,.855);
        else l+=vec3(.016,.052,.045)*fall*filaments*(.38+energy);
      }
      vec3 ambient=level<.5?vec3(.007,.013,.017):level<2.5?vec3(.023,.037,.045):vec3(.057,.056,.059);
      if(level>3.5 && !tunnel && abs(n.y)<.1){
        float damp=(1.-smoothstep(.01,.5+macro.r*.65,p.y))*(.12+.55*micro.r+.25*grainV);
        base=mix(base,vec3(.09,.095,.025),damp*.67);
      }
      vec3 color=base*(l+ambient)*ao+spec*(l+.027);
      if(level>3.5){
        float beam=smoothstep(.44,1.8,dot(l,vec3(.31,.53,.16)));
        color+=vec3(.11,.077,.042)*beam*min(1.,d*.17);
      }
      color=haze(color,d);
      if(tunnel) {
        float run=-p.z-3.2;
        float pool=smoothstep(4.,12.8,run);
        float veil=pool*pool;
        float rim=1.-smoothstep(0.,.19,min(p.y,3.-p.y));
        color*=1.-.22*rim*step(.5,1.-abs(n.y));
        color+=vec3(1.,.992,.935)*(veil*(.28+2.3*pool)+.049*pool);
        if(n.y>.9) {
          float glint=1.-smoothstep(.0,.73,abs(p.x-25.6)+.082*(micro.g-.5));
          color+=vec3(.49,.54,.48)*glint*pool;
        }
      }
      gl_FragColor=vec4(color,1.);
    }`,
  })
  const rooms = Object.values(world.rooms)
  const ranges = rooms.map((r, i) => ({
    id: r.id,
    start: r.floor * 6,
    end: (rooms[i + 1]?.floor ?? world.join) * 6,
  }))
  if (world.join < world.tail) ranges.push({ id: null, start: world.join * 6, end: world.tail * 6 })
  ranges.push({ id: world.f.end, start: world.tail * 6, end: idx.length })
  const mesh = new T.Mesh(geo, mat)
  mesh.userData.select = clipBatch(geo, ranges)
  return mesh
}

// In an enclosed room, a ray that slips below the mirror clip plane must
// meet mist, never an infinite bright background. Give each light well a
// finite patch of sky at its upper lip, shared by both camera passes.
export function skyGeometry(world) {
  if (world.index === 5) return new T.SphereGeometry(57, 32, 18)
  const vertices = []
  const corners = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, -1],
    [1, 1],
    [-1, 1],
  ]
  for (const { x, y, z, halfX, halfZ } of world.skylights)
    for (const [i, j] of corners) vertices.push(x + i * halfX, y, z + j * halfZ)
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  return geometry
}

export function skyDome(uniforms, world) {
  const outdoors = world.index === 5
  const mesh = new T.Mesh(
    skyGeometry(world),
    new T.ShaderMaterial({
      uniforms,
      side: outdoors ? T.BackSide : T.FrontSide,
      depthWrite: false,
      vertexShader: `varying vec3 world;
      void main(){
        vec3 p=position${outdoors ? '+cameraPosition' : ''};
        world=p-cameraPosition;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
      fragmentShader:
        sharedGLSL +
        `
    varying vec3 world;
    uniform vec4 passage;
    void main(){
      vec3 dir=normalize(world);
      // The stair preview is composited later. Do not feed exterior sky
      // into bloom or edge filtering through the open end of a landing.
      if(dir.z*passage.w<0.){
        float t=(passage.z-cameraPosition.z)/dir.z;
        vec2 loc=cameraPosition.xy+t*dir.xy-passage.xy;
        if(t>=0. && abs(loc.x)<1.405 && loc.y>-.025 && loc.y<2.965) {
          gl_FragColor=vec4(mist,1.);
          return;
        }
      }
      float h=max(.01,dir.y);
      vec2 s=dir.xz/(h+.16)*.22;
      float f=noise(s)+.35*noise(s*2.7)+.15*noise(s*6.8)+.065*noise(s*16.);
      vec3 col=mix(vec3(1.86,1.97,2.4),vec3(.28,.65,1.45),sqrt(h));
      col=mix(col,vec3(3.35,3.15,3.05),smoothstep(.74,1.05,f));
      col+=vec3(9.,7.,4.)*pow(max(0.,dot(dir,normalize(vec3(.73,1.,-.38)))),32.);
      if(level<.5){
        col=mix(vec3(1.03,1.59,2.13),vec3(3.12,3.35,3.31),smoothstep(.54,.94,f));
        col+=vec3(8.,7.6,6.1)*pow(max(0.,dot(dir,normalize(vec3(.54,1.,.30)))),46.);
      }
      gl_FragColor=vec4(col,1.);
    }`,
    }),
  )
  mesh.name = 'Sky'
  mesh.frustumCulled = !outdoors
  return mesh
}
