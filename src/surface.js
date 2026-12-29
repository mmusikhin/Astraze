import * as T from 'three'
import { pack } from './world.js'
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
export function architecture(world, uniforms) {
  const [width, height] = pack(world.faces)
  const pos = [],
    nrm = [],
    uv = [],
    types = [],
    idx = [],
    bounds = []
  for (const q of world.faces) {
    const start = types.length
    idx.push(start, start + 1, start + 2, start + 2, start + 3, start)
    for (let i = 0; i < 4; i++) {
      const x = q.x + (i === 1 || i === 2 ? q.w : 0),
        y = q.y + (i >= 2 ? q.h : 0)
      uv.push(x / width, y / height)
      pos.push(...q.p[i])
      nrm.push(...(q.corners?.[i] || q.n))
      types.push(q.m)
      bounds.push(
        (q.x + 0.5) / width,
        (q.y + 0.5) / height,
        (q.x + q.w - 0.5) / width,
        (q.y + q.h - 0.5) / height,
      )
    }
  }
  const geo = new T.BufferGeometry()
  geo.setIndex(idx)
  for (const [k, v, s] of [
    ['position', pos, 3],
    ['normal', nrm, 3],
    ['uv', uv, 2],
    ['kind', types, 1],
    ['bounds', bounds, 4],
  ])
    geo.setAttribute(k, new T.Float32BufferAttribute(v, s))
  const mat = new T.ShaderMaterial({
    uniforms,
    side: T.DoubleSide,
    vertexShader: `
    attribute float kind;
    attribute vec4 bounds;
    varying vec4 limits;
    varying vec3 p,n;
    varying vec2 lm;
    varying float m;
    void main(){
      p=position;n=normal;m=kind;lm=uv;limits=bounds;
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
    uniform float mirror;
    uniform vec3 beacons[3], fault[6];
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
      if(mirror>.5 && p.y<water-.008) discard;
      if(m>6.5 && cameraPosition.z>p.z) discard;
      float material=m>6.5?(level<2.5?0.:level>3.5&&level<4.5?3.:2.):m;
      vec3 eye=cameraPosition-p;
      float d=length(eye);
      vec3 v=eye/d;
      vec3 l=texture2D(baked,clamp(lm,limits.xy,limits.zw)).rgb;
      l=4.*l*l;
      if(level<.5) {
        l*=vec3(.195,.215,.194);
        if(p.z>28.79 && p.x>=16. && p.x<22.3){
          l*=.24;
          // Slanted light through the east windows, including the transom and mullions.
          float run=22.18-p.x;
          vec2 at=p.zy+vec2(-.34,.64)*run;
          float off=mod(at.x+3.2,6.4)-3.2;
          float softness=.025+run*.012;
          float windowMask=1.-smoothstep(1.05-softness,1.05+softness,abs(off));
          windowMask*=1.-smoothstep(1.98-softness,1.98+softness,abs(at.y-2.65));
          windowMask*=smoothstep(.01,.055+softness,abs(abs(off)-.598));
          windowMask*=smoothstep(.012,.065+softness,abs(at.y-3.445));
          windowMask*=smoothstep(28.8,29.,at.x);
          vec3 beam=at.x<28.8?vec3(.38,.72,.68):at.x<35.2?vec3(2.42,2.13,1.46):vec3(.46,.79,.78);
          l+=beam*max(dot(n,normalize(vec3(1.,.64,-.34))),0.)*windowMask;
        }
      } else if(level<1.5)l*=.40;
      else if(level<2.5)l*=.74;
      else if(level<3.5)l*=.7;
      else if(level<4.5) l*=vec3(1.,.90,.84);
      else l*=.87;
      // Local ballast faults attenuate nearby reflected light as well as the diffuser.
      if(level<3.5)for(int j=0;j<6;j++){
        vec3 lamp=fault[j];
        vec2 delta=p.xz-lamp.xz;
        l*=1.-lamp.y*max(0.,1.-dot(delta,delta)*.072);
      }
      vec2 st=abs(n.y)>.75?p.xz:abs(n.x)>.7?p.zy:p.xy;
      vec4 micro=texture2D(grain,st*.65);
      vec4 macro=texture2D(grain,st*.122);
      float grainV=texture2D(grain,st*3.).a;
      vec3 base=vec3(.78,.76,.69);
      float ao=1.,spec=0.;
      if(material<1.5 || material>4.5){
        float tile=material<.5?(level<.5?.245:.16):material<1.5?.213333:material<5.5?.64:.40;
        vec2 coord=st/tile;
        vec2 edge=ceramic(coord);
        float tileNoise=texture2D(grain,(floor(coord)+.5)/256.,-8.).a-.5;
        if(material<.5)base=level<.5?vec3(.69,.755,.696):level<1.5?vec3(.71,.81,.9):vec3(.84,.80,.69);
        else if(material<1.5)base=level<.5?vec3(.24,.57,.53):vec3(.34,.62,.68);
        else if(material<5.5)base=vec3(.65,.62,.54);
        else base=level>1.5&&level<2.5?vec3(.68,.66,.54):vec3(.57,.48,.36);
        if(material>.5&&material<1.5&&level>.5&&level<1.5&&abs(mod(p.x+3.2,6.4)-3.2)<.18)base*=vec3(.12,.22,.33);
        float dirt=mix(.36,.59,macro.r);
        base*=mix(dirt,1.,edge.x)*(1.+tileNoise*.135+(micro.r-.5)*.09+edge.y*.065+.045*(grainV-.5));
        if(level>2.5 && level<3.5 && material>5.5 && p.y<.02){
          float x=p.x,z=p.z;
          float growth=sin(x*.88+sin(z*1.11)*1.32)+.82*cos(.82*z-.52*x)
            +.47*sin(z*1.8+x*1.69)+.19*sin(4.5*x-3.85*z);
          float damp=growth+.43*(micro.r-.5)+.19*(grainV-.5)+(.5-edge.x)*.18;
          base*=1.-.39*smoothstep(-.05,.73,damp);
          base=mix(base,mix(vec3(.036,.039,.013),vec3(.14,.155,.037),micro.r*grainV),smoothstep(.46,.93,damp));
        }
        if(material<.5){
          float wet=exp(-abs(p.y-water)*3.);
          base*=1.-wet*(.12+macro.r*.18);
          float stain=smoothstep(.57,.82,micro.r*.39+macro.r*.55+grainV*.12);
          base*=1.-vec3(.25,.19,.09)*stain*(.3+wet);
          if(level>.5 && level<1.5 && abs(n.y)<.2 && abs(p.y-1.11)<.095)
            base*=vec3(.17,.43,.61);
          vec3 b=normalize(n+vec3(micro.g-.5,micro.b-.5,micro.r-.5)*.046);
          float fres=pow(1.-clamp(dot(b,v),0.,1.),4.);
          spec=(.016+.30*fres)*edge.x;
          vec3 rv=reflect(-v,b);
          for(int i=0;i<3;i++){
            vec3 delta=beacons[i]-p;
            float shininess=max(0.,dot(rv,normalize(delta)));
            spec+=pow(shininess,80.)*6./(3.+dot(delta,delta))*(.38+edge.x);
          }
        }
        if(material>4.5&&material<5.5)base*=.94+.12*grainV;
      }else if(material<3.5){
        base=material>2.5?vec3(.89,.74,.69):level>4.5?vec3(.92,.9,.82):vec3(.82,.71,.55);
        float uneven=.87+.1*micro.r+.08*macro.r+.13*(grainV-.5)+.07*(micro.a-.5);
        float wear=smoothstep(.57,.87,macro.r+micro.r*.16+grainV*.03);
        base*=uneven*(1.-wear*.19);
        if(level>4.5&&abs(n.y)<.2){
          vec2 coords=vec2(st.x/.85+mod(floor(st.y/.425),2.)*.5,st.y/.425);
          base*=.91+.09*ceramic(coords).x;
        }
        if(level<3.5&&p.y<.122)base=vec3(.135,.076,.044);
        ao=.72+.28*smoothstep(0.,.72+macro.r,p.y);
      }else{
        base=mix(vec3(.027,.047,.013),vec3(.143,.19,.043),micro.r*macro.r*1.35);
        base*=.5+grainV*.7+micro.a*.39;
      }
      if(water>.01 && !(level>1.5 && p.y>.285)){
        float fall=exp(-max(0.,p.y-water)*1.4);
        vec2 u=(p.xz+vec2(.58,-.34)*p.y)*.37;
        vec2 w=texture2D(grain,u*.5+time*.013).gb;
        float a=noise(u+w*.037+vec2(.04,-.032)*time);
        float c=noise(u.yx*1.34-w*.054+time*.048);
        float filaments=pow(max(0.,1.-abs(a+c-1.)),13.);
        l*=1.+fall*(filaments*.43+.12*(a-.5));
        if(p.y<water)base*=vec3(.33,.86,.81);
      }
      vec3 ambient=level<.5?vec3(.007,.013,.017):level<2.5?vec3(.023,.037,.045):vec3(.057,.056,.059);
      if(level>3.5 && abs(n.y)<.1){
        float damp=(1.-smoothstep(.01,.5+macro.r*.65,p.y))*(.12+.55*micro.r+.25*grainV);
        base=mix(base,vec3(.09,.095,.025),damp*.67);
      }
      vec3 color=base*(l+ambient)*ao+spec*(l+.027);
      if(level>3.5){
        float beam=smoothstep(.44,1.8,dot(l,vec3(.31,.53,.16)));
        color+=vec3(.11,.077,.042)*beam*min(1.,d*.17);
      }
      if(level<.5 && p.z>22.4 && cameraPosition.z>22.4 && abs(p.x-19.2)<3.2 && abs(cameraPosition.x-19.2)<3.2){
        float fog=0.;
        for(int i=0;i<10;i++){
          vec3 pos=mix(p,cameraPosition,(float(i)+grainV)*.1);
          vec2 strike=pos.zy+vec2(-.34,.64)*(22.18-pos.x);
          fog+=(1.-smoothstep(.84,1.34,abs(strike.x-32.)))*(1.-smoothstep(1.59,2.1,abs(strike.y-2.65)));
        }
        color+=vec3(.011,.009,.0058)*fog*d*.15;
      }
      color=haze(color,d);
      if(level>4.5 && p.z< -9.){
        float depth=smoothstep(12.,32.,-p.z);
        // Fade into the tree line below the skyline without a hard far-plane edge.
        color=mix(color,vec3(.76,.87,.725),depth);
      }
      gl_FragColor=vec4(color,1.);
    }`,
  })
  return new T.Mesh(geo, mat)
}

export function skyDome(uniforms) {
  return new T.Mesh(
    new T.SphereGeometry(57, 32, 18),
    new T.ShaderMaterial({
      uniforms,
      side: T.BackSide,
      depthWrite: false,
      vertexShader: `varying vec3 world;void main(){world=position;gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);}`,
      fragmentShader:
        sharedGLSL +
        `
    varying vec3 world;
    void main(){
      vec3 dir=normalize(world);
      float h=max(.01,dir.y);
      vec2 s=dir.xz/(h+.16)*.22;
      float f=noise(s)+.35*noise(s*2.7)+.15*noise(s*6.8)+.065*noise(s*16.);
      vec3 col=mix(vec3(1.86,1.97,2.4),vec3(.28,.65,1.45),sqrt(h));
      col=mix(col,vec3(3.35,3.15,3.05),smoothstep(.74,1.05,f));
      col+=vec3(9.,7.,4.)*pow(max(0.,dot(dir,normalize(vec3(.73,1.,-.38)))),32.);
      if(level>4.5 && dir.z<0.){
        float az=atan(dir.x,-dir.z);
        if(dir.y<.34){
          float ridge=.132+.082*sin(az*5.6-.32)+.064*noise(vec2(az*1.6,.5))+.019*noise(vec2(az*7.7,.1));
          float hill=.052+.046*cos(az*8.15-.95)+.029*noise(vec2(az*2.9,.26))+.015*noise(vec2(az*13.9,.36));
          float grove=.009+.022*sin(az*19.4)+.036*noise(vec2(az*8.3,.5))+.023*noise(vec2(az*61.,.95));
          col=mix(col,vec3(.69,.85,.98)+.34*smoothstep(0.,.12,ridge-dir.y),1.-smoothstep(ridge-.008,ridge+.001,dir.y));
          col=mix(col,vec3(.51,.65,.64)+.5*smoothstep(0.,.128,hill-dir.y),1.-smoothstep(hill-.008,hill+.002,dir.y));
          col=mix(col,vec3(.33,.45,.29)+.54*smoothstep(0.,.087,grove-dir.y),1.-smoothstep(grove-.007,grove+.001,dir.y));
          col=mix(vec3(.76,.87,.725),col,smoothstep(-.044,.013,dir.y));
        }
        float sun=max(0.,dot(dir,normalize(vec3(.084,.19,-1.))));
        col+=vec3(1.58,1.23,.7)*pow(sun,71.)*smoothstep(-.04,.046,dir.y)+vec3(8.,6.,4.)*pow(sun,1810.);
      }
      gl_FragColor=vec4(col,1.);
    }`,
    }),
  )
}
