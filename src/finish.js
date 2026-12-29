import * as T from 'three'

// One shader shared by static batches, moving parts, brass and painted steel.
// "finish" marks dielectric, stainless and brass. The baked probe is in floor UVs.
export function hardware(u) {
  const mat = new T.MeshPhongMaterial({ vertexColors: true, shininess: 47, specular: 0x303337 })
  mat.onBeforeCompile = (shader) => {
    for (const name of ['parkMap', 'metalMap', 'grain', 'baked', 'water', 'level', 'fault'])
      shader.uniforms[name] = u[name]
    shader.vertexShader =
      `
      attribute vec3 finish;
      uniform sampler2D baked;
      varying vec3 fixture,irr;
      varying float alloy;
    ` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      fixture=(modelMatrix*vec4(position,1.)).xyz;
      alloy=finish.z;
      vec3 l=texture2D(baked,finish.xy).rgb;
      irr=l*l*4.;
    `,
      )
    shader.fragmentShader =
      `
      uniform sampler2D grain,parkMap,metalMap;
      uniform float water,level;
      uniform vec3 fault[8];
      varying vec3 fixture,irr;
      varying float alloy;
    ` +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      vec3 V=normalize(vViewPosition);
      vec3 N=inverseTransformDirection(normal,viewMatrix);
      vec2 at=abs(N.y)>.78?fixture.xz:abs(N.x)>.68?fixture.zy:fixture.xy;
      vec3 fleck=texture2D(metalMap,at*.63).rgb;
      vec4 grainM=texture2D(grain,at*vec2(.6,9.)).rgba;
      float scratch=grainM.a-.5;
      float scale=clamp(.26+fleck.g*2.7+.084*scratch,.46,1.31);
      float patina=smoothstep(.04,.19,fleck.r-fleck.g+.018);
      vec3 radiance=.22+min(irr,vec3(2.))*vec3(.92,.9,.82);
      radiance+=vec3(.11,.14,.15)*max(0.,N.y);
      if(level<3.5)for(int j=0;j<8;j++){
        vec2 delta=fixture.xz-fault[j].xz;
        radiance*=1.-fault[j].y*max(0.,1.-dot(delta,delta)*.072);
      }
      vec3 R=inverseTransformDirection(reflect(-V,normal),viewMatrix);
      R=normalize(R+.025*(grainM.gbr-.5));
      vec2 uvEnv=vec2(atan(R.z,R.x)*.15915494+.5,asin(clamp(R.y,-1.,1.))*.31830989+.5);
      float metal=step(.5,alloy), gold=step(1.5,alloy);
      vec3 env=texture2D(parkMap,uvEnv,1.1+.7*gold+1.6*(1.-metal)).rgb;
      float lum=dot(env,vec3(.27,.59,.14));
      float fres=pow(max(0.,1.-abs(dot(normal,V))),4.);
      float reflection=.023+1.25*lum*lum*lum;
      // The highlight is cut by the edges of a rectangular ceiling fixture.
      vec2 hit=R.xz/max(.01,R.y);
      float soft=max(abs(hit.x)-.48,abs(hit.y)-.19);
      float panel=R.y>.0?1.-smoothstep(.0,.08+.14*gold,soft):0.;
      reflection+=panel*1.72;
      vec3 tint=mix(vec3(.86,.95,1.),vec3(1.,.592,.164),gold);
      vec3 painted=outgoingLight*(.72+.28*scale);
      painted+=reflection*vec3(.07,.08,.08)*(.37+fres);
      vec3 conductor=tint*(.027+reflection*(.58+.4*scale)+.33*fres+.07*max(0.,R.y));
      conductor+=outgoingLight*(.18+gold*.35);
      outgoingLight=mix(painted,conductor,metal);
      outgoingLight=mix(outgoingLight,vec3(.20,.096,.043),patina*.73);
      outgoingLight*=radiance*scale*(.78+.22*smoothstep(0.,.26,fixture.y));
      if(level<2.5&&fixture.y<water)outgoingLight*=vec3(.31,.63,.61);
      #include <opaque_fragment>
    `,
      )
  }
  return mat
}

export function glazing(u) {
  return new T.ShaderMaterial({
    uniforms: u,
    vertexShader: `
    varying vec3 p;varying vec2 coord;
    void main(){coord=uv;p=(modelMatrix*vec4(position,1.)).xyz;
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader: `
    varying vec3 p;varying vec2 coord;
    uniform sampler2D parkMap,grain,paintMap;
    void main(){
      vec2 pane=fract(coord*vec2(4.,6.));
      vec2 uv=coord*vec2(.8,1.6);
      vec4 pits=texture2D(grain,uv*2.);
      float streak=texture2D(grain,uv*vec2(7.,.42)).r;
      float rim=min(.5-abs(pane.x-.5),.5-abs(pane.y-.5));
      vec2 dust=texture2D(paintMap,uv+.011*pits.gb).rg;
      float grime=clamp(.12+.37*streak+.25*pits.r+.21*pits.a+.9*(.52-dust.r),.0,.95);
      float buildUp=1.-smoothstep(.0,.19*grime,rim);
      vec3 dir=normalize(p-cameraPosition);
      vec3 offset=vec3(0.,(p.y-1.6)*.065,(p.z-35.)*.082);
      vec3 ext=normalize(dir+offset+vec3(0.,.047,.18)+(pits.rgb-.5)*.021);
      vec2 panorama=vec2(atan(ext.z,ext.x)*.159155+.77,asin(ext.y)*.31831+.5);
      vec3 view=texture2D(parkMap,panorama,grime*1.6).rgb;
      float sunlight=pow(max(dot(dir,normalize(vec3(1.,.64,-.34))),0.),44.);
      vec3 light=p.z<35.2?vec3(1.33,1.04,.67):vec3(.72,1.04,.99);
      vec3 col=view*view*view*(3.52+sunlight*5.2);
      col+=.062+.094*grime+vec3(.68,.53,.27)*sunlight;
      col*=light*(1.-.56*buildUp)*(.82+.18*grime);
      col=mix(col,vec3(.064,.071,.059),smoothstep(.56,.92,grime)*(.83*buildUp+.18));
      gl_FragColor=vec4(col,1.);
    }`,
  })
}
