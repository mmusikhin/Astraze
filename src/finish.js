import * as T from 'three'

// One shader shared by static batches, moving parts, brass and painted steel.
// Finish stores floor UV and material type (paint, steel, brass, milled brass).
export function hardware(u) {
  const mat = new T.MeshPhongMaterial({ vertexColors: true, shininess: 47, specular: 0x303337 })
  mat.onBeforeCompile = (shader) => {
    for (const name of ['probeMap', 'ceiling', 'metalMap', 'grain', 'baked', 'water', 'level', 'fault'])
      shader.uniforms[name] = u[name]
    shader.vertexShader =
      `
      attribute vec3 finish;
      uniform sampler2D baked;
      varying vec3 fixture,irr,localSurface;
      varying float alloy;
    ` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      fixture=(modelMatrix*vec4(position,1.)).xyz;
      alloy=finish.z;
      localSurface=position;
      vec3 l=texture2D(baked,finish.xy).rgb;
      irr=l*l*4.;
    `,
      )
    shader.fragmentShader =
      `
      uniform sampler2D grain,probeMap,metalMap;
      uniform float ceiling;
      uniform float water,level;
      uniform vec3 fault[8];
      varying vec3 fixture,irr,localSurface;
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
      // Parallax-correct the room probe against the local ceiling, walls and floor.
      // Keep the bilinear filter inside this cell, including at the azimuth seam.
      vec2 cell=clamp(floor(fixture.xz/6.4+.5),vec2(0.),vec2(6.));
      vec3 localPos=vec3(fixture.x-cell.x*6.4,fixture.y,fixture.z-cell.y*6.4);
      vec3 bounds=mix(vec3(-3.2,0.,-3.2),vec3(3.2,ceiling,3.2),step(vec3(0.),R));
      vec3 t=(bounds-localPos)/(R+vec3(1.e-7));
      vec3 dir=normalize(localPos-vec3(0.,1.42,0.)+R*max(.02,min(min(t.x,t.z),t.y)));
      vec2 atProbe=vec2(atan(dir.z,dir.x)*.15915494,asin(clamp(dir.y,-1.,1.))*.31830989)+.5;
      vec2 pad=.51/vec2(96.,48.);
      vec3 env=texture2D(probeMap,(cell+clamp(atProbe,pad,1.-pad))/7.).rgb;
      float metal=step(.5,alloy), gold=step(1.5,alloy);
      float fres=pow(max(0.,1.-abs(dot(normal,V))),4.);
      vec3 incoming=8.*env*env;
      float lum=dot(incoming,vec3(.27,.59,.14));
      vec3 reflection=.012+mix(vec3(lum),incoming,.67)*(.62+.52*fres);
      if(level<2.5&&R.y<0.)reflection*=vec3(.62,.95,1.);
      vec3 tint=mix(vec3(.86,.95,1.),vec3(1.,.592,.164),gold);
      vec3 painted=outgoingLight*(.72+.28*scale);
      painted+=reflection*vec3(.07,.08,.08)*(.37+fres);
      vec3 conductor=tint*(.027+reflection*(.58+.4*scale)+.33*fres+.07*max(0.,R.y));
      conductor+=outgoingLight*(.18+gold*.22);
      if(alloy>2.5) {
        // Milling marks travel with the brass blank as it bobs, even under a bright panel.
        vec2 uv=localSurface.xz*vec2(1.7,13.);
        vec3 grooves=texture2D(grain,uv).rgb;
        float burnish=smoothstep(.19,.85,grooves.r+.22*grooves.g);
        float glint=pow(max(0.,dot(R,normalize(vec3(.32,1.,-.53)))),65.);
        conductor*=vec3(.53,.43,.32)*(.64+.6*burnish);
        conductor+=tint*glint*.65;
      }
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
