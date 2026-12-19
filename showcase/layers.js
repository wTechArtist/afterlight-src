// Runtime injection for the Afterlight breakdown reel.
// Loaded into the page (?qa&hdr=0) after "Afterlight ready". Patches the
// existing RawShaderMaterials in place with extra "bd*" uniforms. With the
// defaults from FINAL_STATE every patched term is a multiply by 1 / mix to the
// original value, so the final state renders like the untouched engine.
(() => {
  const A = window.afterlight;
  if (!A) throw Error("window.afterlight missing (open the page with ?qa)");
  if (window.bd) return;
  const { pipeline, camera, world, s: settings } = A;
  const view = pipeline.set;
  const renderer = A.renderer;

  // ---- section ids -------------------------------------------------------
  const sectionNames = Object.keys(world.summary); // assembleScene order
  const SCREE = sectionNames.length; // instanced scree gets its own slot
  const SLOTS = 32;
  const sectionIndex = Object.fromEntries(sectionNames.map((n, i) => [n, i]));
  sectionIndex.scree = SCREE;

  const bounds = sectionNames.map(() => ({ min: Infinity, max: -Infinity, verts: 0 }));
  bounds[SCREE] = { min: Infinity, max: -Infinity, verts: 0 };
  let missingRanges = 0;
  for (const batch of world.batches) {
    const g = batch.geometry;
    const count = g.attributes.position.count;
    const ids = new Float32Array(count);
    const ranges = g.userData.sourceSections;
    if (!ranges) {
      missingRanges++;
      continue;
    }
    const pos = g.attributes.position.array;
    for (const r of ranges) {
      const id = sectionIndex[r.name] ?? 0;
      ids.fill(id, r.vertexStart, r.vertexEnd);
      const b = bounds[id];
      for (let v = r.vertexStart; v < r.vertexEnd; v++) {
        const y = pos[v * 3 + 1];
        if (y < b.min) b.min = y;
        if (y > b.max) b.max = y;
      }
      b.verts += r.vertexEnd - r.vertexStart;
    }
    g.setAttribute("bdSection", new THREE_BufferAttribute(ids, 1));
  }
  function THREE_BufferAttribute(array, itemSize) {
    // Re-use the constructor of an existing attribute (no direct three import here).
    const Ctor = world.batches[0].geometry.attributes.position.constructor;
    return new Ctor(array, itemSize);
  }

  // ---- shared uniforms (one object each, shared by every patched material) --
  const U = {
    bdRevealY: { value: new Float32Array(SLOTS).fill(1e4) },
    bdClay: { value: 0 },
    bdClayGain: { value: 1 },
    bdKey: { value: new (camera.position.constructor)(0.42, 0.78, 0.46).normalize() },
    bdEdge: { value: 0 },
    bdFlat: { value: 0.25 },
    bdSun: { value: 1 },
    bdIndirect: { value: 1 },
    bdDetail: { value: 1 },
    bdSpec: { value: 1 },
    bdRefl: { value: 1 },
    bdContact: { value: 1 },
    bdDust: { value: 1 },
    bdSkyClay: { value: new (camera.position.constructor)(1, 1, 1) },
  };

  const decl = `
#if SURFACE != 13
flat in int vBdSection;
#endif
uniform float bdRevealY[${SLOTS}];
uniform float bdClay,bdClayGain,bdEdge,bdFlat,bdSun,bdIndirect,bdDetail,bdSpec,bdRefl,bdContact;
uniform vec3 bdKey;
int bdSec(){
#if SURFACE == 13
  return ${SCREE};
#else
  return vBdSection;
#endif
}
// v2: cubic B-spline lookup (4 bilinear taps). Used only where the engine
// thresholds a magnified texture (alpha cut-outs, broken-glass holes), whose
// bilinear iso-contour follows the texel grid and reads as stair steps.
vec4 bdCubic(sampler2D t,vec2 uv){
  vec2 sz=vec2(textureSize(t,0));
  vec2 p=uv*sz-.5;vec2 f=fract(p);p-=f;
  vec2 f2=f*f,f3=f2*f;
  vec2 w0=(1.-3.*f+3.*f2-f3)/6.,w1=(4.-6.*f2+3.*f3)/6.,w2=(1.+3.*f+3.*f2-3.*f3)/6.,w3=f3/6.;
  vec2 s0=w0+w1,s1=w2+w3;
  vec2 c0=(p-.5+w1/s0)/sz,c1=(p+1.5+w3/s1)/sz;
  return s0.y*(s0.x*texture(t,c0)+s1.x*texture(t,vec2(c1.x,c0.y)))
        +s1.y*(s0.x*texture(t,vec2(c0.x,c1.y))+s1.x*texture(t,c1));
}
vec3 bdClayColor(vec3 n,float band){
  float key=max(0.,dot(n,bdKey));
  float hemi=.5+.5*n.y;
  float l=.26+.24*hemi+.62*key;
  return vec3(.78)*l*bdClayGain*(1.+band*bdEdge);
}
`;
  function rep(src, find, replacement, label) {
    const i = src.indexOf(find);
    if (i < 0) throw Error("breakdown patch anchor not found: " + label);
    if (src.indexOf(find, i + find.length) >= 0) throw Error("breakdown patch anchor not unique: " + label);
    return src.slice(0, i) + replacement + src.slice(i + find.length);
  }
  function patchSurfaceFragment(src) {
    src = rep(src, "out vec4 fragColor;\n", "out vec4 fragColor;\n" + decl, "decl");
    src = rep(
      src,
      "void main(){\n  vec3 P=vWorld;\n",
      "void main(){\n  vec3 P=vWorld;\n  float bdCut=bdRevealY[bdSec()];\n  if(P.y>bdCut)discard;\n  float bdBand=1.-smoothstep(0.,.07,bdCut-P.y);\n",
      "reveal",
    );
    if (window.BD_SMOOTH_CUTOUTS !== false) {
      src = rep(src, "  if(texel.a<alphaTest)discard;", "  if((hasMap?bdCubic(albedoMap,vUV).a:texel.a)<alphaTest)discard;", "cutout");
      src = rep(src, "float dirt=sqrt(luminance(texel.rgb));", "float dirt=sqrt(luminance(hasMap?bdCubic(albedoMap,vUV).rgb:texel.rgb));", "panehole");
    }
    src = rep(
      src,
      "fragColor=vec4(vec3(.00004),opacity*texel.a);",
      "fragColor=vec4(vec3(.00004),opacity*texel.a*bdContact*(1.-bdClay));",
      "contact",
    );
    src = rep(
      src,
      "sat((kind==8?.43:.19)+dirt*.79+edge*.37));",
      "sat((kind==8?.43:.19)+dirt*.79+edge*.37));\n    fragColor=mix(fragColor,vec4(bdClayColor(N,bdBand),.10+.3*edge),bdClay);",
      "pane",
    );
    src = rep(
      src,
      "fragColor=vec4(vec3(.62,.69,.63)+vec3(4.,2.8,1.55)*pow(sat(dot(-V,sun)),9.),1.);",
      "fragColor=vec4(vec3(.62,.69,.63)+vec3(4.,2.8,1.55)*pow(sat(dot(-V,sun)),9.),1.);\n    fragColor.rgb=mix(fragColor.rgb,bdClayColor(N,bdBand),bdClay);",
      "glint",
    );
    src = rep(
      src,
      "  float nl=dot(N,sun),nv=sat(dot(detail,V));",
      "  detail=normalize(mix(N,detail,bdDetail));\n  float nl=dot(N,sun),nv=sat(dot(detail,V));",
      "detail",
    );
    src = rep(
      src,
      "  if(kind==3) {\n    // The thin blade",
      "  indirectLight=mix(vec3(bdFlat),indirectLight,bdIndirect);\n  if(kind==3) {\n    // The thin blade",
      "indirect",
    );
    src = rep(src, "brdf*=1.-fresnelIBL*max(glaze,water.x);", "brdf*=1.-fresnelIBL*max(glaze,water.x)*bdSpec;", "energy");
    src = rep(src, "vec3 sunTerm=lit*sunPower;", "vec3 sunTerm=lit*sunPower*bdSun;", "sun");
    src = rep(src, "result+=spec*sunTerm*diff;", "result+=spec*sunTerm*diff*bdSpec;", "sunspec");
    src = rep(
      src,
      "float weight=environmentGain*surface*(.38+.62*range);",
      "float weight=environmentGain*surface*(.38+.62*range)*bdRefl;",
      "envrefl",
    );
    src = rep(src, "incoming=mix(incoming,reflected,trust*strength);", "incoming=mix(incoming,reflected,trust*strength*bdRefl);", "mirror");
    src = rep(src, "float refl=fresnelIBL.x;", "float refl=fresnelIBL.x*bdSpec;", "waterrefl");
    src = rep(src, "result+=incoming*fresnelIBL*masking;", "result+=incoming*fresnelIBL*masking*bdSpec;", "ibl");
    src = rep(
      src,
      "fragColor=vec4(max(vec3(0.),result)*gain,a);",
      "result=mix(result*gain,bdClayColor(N,bdBand),bdClay);\n  fragColor=vec4(max(vec3(0.),result),a);",
      "final",
    );
    return src;
  }
  function patchSurfaceVertex(src) {
    src = rep(src, "out vec3 vLight;\n", "out vec3 vLight;\nin float bdSection;\nflat out int vBdSection;\n", "vdecl");
    src = rep(src, "  vLight=lightData;\n", "  vLight=lightData;\n  vBdSection=int(bdSection+.5);\n", "vbody");
    return src;
  }

  const patched = { surface: 0, scree: 0, sky: 0, dust: 0 };
  const done = new Set();
  view.scene.traverse((o) => {
    const m = o.material;
    if (!m || done.has(m)) return;
    done.add(m);
    if (m.fragmentShader?.includes("const int kind=SURFACE;")) {
      const isScree = m.defines?.SURFACE === 13;
      m.fragmentShader = patchSurfaceFragment(m.fragmentShader);
      if (!isScree) m.vertexShader = patchSurfaceVertex(m.vertexShader);
      Object.assign(m.uniforms, U);
      m.needsUpdate = true;
      patched[isScree ? "scree" : "surface"]++;
    } else if (m.fragmentShader?.includes("uniform mat4 skyMatrix;")) {
      m.fragmentShader = rep(
        m.fragmentShader,
        "  fragColor=vec4(color,1.);",
        "  color=mix(color,bdSkyClay,bdClay);\n  fragColor=vec4(color,1.);",
        "sky",
      ).replace("uniform mat4 skyMatrix;", "uniform mat4 skyMatrix;\nuniform float bdClay;\nuniform vec3 bdSkyClay;");
      Object.assign(m.uniforms, { bdClay: U.bdClay, bdSkyClay: U.bdSkyClay });
      m.needsUpdate = true;
      patched.sky++;
    } else if (m.fragmentShader?.includes("vec2 wick=")) {
      m.fragmentShader = rep(
        m.fragmentShader,
        "min(1.,alpha*shape));",
        "min(1.,alpha*shape)*bdDust);",
        "dust",
      ).replace("in float scratch;", "in float scratch;\n  uniform float bdDust;");
      m.uniforms.bdDust = U.bdDust;
      m.needsUpdate = true;
      patched.dust++;
    }
  });

  // ---- state application ----------------------------------------------------
  const FINAL_STATE = {
    clay: 0, clayGain: 1, edge: 0, flat: 0.25, sun: 1, indirect: 1, gi: 1, detail: 1, spec: 1,
    refl: 1, reflections: true, contact: 1, dust: 1, air: 1, halo: 0.032, bodycam: 1,
    grain: 0.019, fringe: 62e-5, distort: 0.103, sharpness: 0.95, motion: 1, exposure: 0,
  };
  const defaults = { ...settings };
  function apply(state) {
    const s = { ...FINAL_STATE, ...state };
    U.bdClay.value = s.clay;
    U.bdClayGain.value = s.clayGain;
    U.bdEdge.value = s.edge;
    U.bdFlat.value = s.flat;
    U.bdSun.value = s.sun;
    U.bdIndirect.value = s.indirect;
    U.bdDetail.value = s.detail;
    U.bdSpec.value = s.spec;
    U.bdRefl.value = s.refl;
    U.bdContact.value = s.contact;
    U.bdDust.value = s.dust;
    if (s.skyClay) U.bdSkyClay.value.set(...s.skyClay);
    const r = U.bdRevealY.value;
    r.fill(1e4);
    if (s.reveal) for (const [k, v] of Object.entries(s.reveal)) r[+k] = v;
    settings.gi = s.gi;
    settings.air = s.air;
    settings.reflections = s.reflections;
    settings.dust = s.dust > 0.001;
    settings.environment = 1;
    for (const k of ["halo", "bodycam", "grain", "fringe", "distort", "sharpness", "motion", "exposure"]) settings[k] = s[k];
    settings.torch = !!s.torch; // v3: walkthrough flashlight (v1/v2 states never set it)
    settings.hdr = false;
  }

  const startCam = { p: camera.position.clone(), r: camera.rotation.clone() };
  function setCamera(c) {
    camera.position.set(c.p[0], c.p[1], c.p[2]);
    camera.rotation.set(c.r[0], c.r[1], c.r[2], "YXZ");
    camera.updateMatrixWorld();
  }
  function getCamera() {
    return { p: camera.position.toArray(), r: [camera.rotation.x, camera.rotation.y, camera.rotation.z] };
  }
  const zeroInput = { forward: 0, right: 0, turn: 0, tilt: 0, quick: false, low: false };
  function idle(dt) {
    // Body breathing/idle sway from WalkMotion without user input.
    A.walker.motion.advance(dt, zeroInput);
    A.walker.motion.pose(camera);
  }
  function resetWalker() {
    A.walker.motion.teleport({ ...A.walker.motion.spawn, y: 0 });
    A.walker.motion.pose(camera);
  }
  function drop(x, y, z, t) {
    view.drop(x, y, z, t);
  }
  function clearDrips() {
    for (const v of view.shared.drip.value) v.set(0, 0, 0, -12);
  }
  function render(time, dt) {
    pipeline.render(camera, time, dt);
  }
  async function capture(type = "image/png") {
    const canvas = renderer.domElement;
    const blob = await new Promise((res) => canvas.toBlob(res, type));
    const buf = new Uint8Array(await blob.arrayBuffer());
    let s = "";
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function compileAll() {
    renderer.compile(view.scene, camera);
  }

  // ---- v2: frozen film grain phase ---------------------------------------
  // The composite pass seeds grain with `tick` = time*30, so grain flickers
  // every frame. Pin it to a constant so a static shot is static.
  const U2 = { bdTick: { value: 7 } };
  {
    const m = pipeline.final.material;
    m.fragmentShader = rep(
      m.fragmentShader,
      "uniform float tick;\n",
      "uniform float tick;\nuniform float bdTick;\n#define tick bdTick\n",
      "tick",
    );
    m.uniforms.bdTick = U2.bdTick;
    m.needsUpdate = true;
  }

  // ---- v2: accumulated supersampling (engine's own still-photo path) ------
  // Same stratified pattern as main.js jitterPattern(); pipeline.render with an
  // `o` argument averages samples exactly in linear radiance (stationary
  // resolve), snaps auto-exposure and runs bloom/lens/grain once on the mean.
  function jitterPattern(count) {
    const stride = { 8: 3, 16: 7, 32: 13, 64: 27, 128: 55 }[count];
    if (!stride) throw Error("Use 8, 16, 32, 64 or 128 samples");
    return Array.from({ length: count }, (n, a) => [(a + 0.5) / count - 0.5, (((a * stride + count / 2) % count) + 0.5) / count - 0.5]);
  }
  const patterns = {};
  // Tone-aware accumulation. The engine averages still samples in linear HDR;
  // an edge against a window that is 20x over white then stays clipped white
  // even at 50 % coverage, so bright silhouettes keep hard 1 px steps. Average
  // in a compressed space c/(1+k*L) (k ~ the exposure that will be applied)
  // and expand again: coverage then survives the tone curve. bdK = 0 leaves
  // the engine's original behaviour (realtime path never uses this branch).
  const bdK = { value: 0 };
  {
    const m = pipeline.resolve.material;
    m.fragmentShader = rep(
      m.fragmentShader,
      "    color=mix(color,texelFetch(history,ivec2(gl_FragCoord.xy),0).rgb,stable);",
      "    vec3 bdH=texelFetch(history,ivec2(gl_FragCoord.xy),0).rgb;\n" +
        "    vec3 bdM=mix(color/(1.+bdK*luminance(color)),bdH/(1.+bdK*luminance(bdH)),stable);\n" +
        "    color=bdM/max(1e-4,1.-bdK*luminance(bdM));",
      "resolve-accum",
    ).replace("uniform bool stationary;", "uniform bool stationary;\nuniform float bdK;");
    m.uniforms.bdK = bdK;
    m.needsUpdate = true;
  }
  const half = new Uint16Array(4);
  const fromHalf = (h) => {
    const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, f = h & 1023;
    return e === 0 ? s * 2 ** -14 * (f / 1024) : e === 31 ? (f ? NaN : s * Infinity) : s * 2 ** (e - 15) * (1 + f / 1024);
  };
  function meteredExposure(time) {
    // one un-jittered still sample: auto-exposure snaps to this frame's target
    bdK.value = 0;
    pipeline.reset();
    pipeline.render(camera, time, 0, { offset: [0, 0], settings, last: true, shiftX: 0, shiftY: 0 });
    renderer.readRenderTargetPixels(pipeline.reading[0], 0, 0, 1, 1, half);
    return fromHalf(half[0]) * 2 ** (settings.exposure || 0);
  }
  let lastK = 0;
  function renderStill(time, samples, toneAware = window.BD_TONE_AWARE !== false) {
    const jit = (patterns[samples] ??= jitterPattern(samples));
    bdK.value = lastK = toneAware ? meteredExposure(time) : 0;
    pipeline.reset();
    for (let k = 0; k < samples; k++)
      pipeline.render(camera, time, 0, { offset: jit[k], settings, last: k === samples - 1, shiftX: 0, shiftY: 0 });
  }
  // Offline quality: the volumetric/AO pass normally runs at rayScale 0.5 and
  // is depth-upsampled, which leaves 2 px stair steps around bright window
  // edges; planar mirrors run at 0.56 scale. Render both at full resolution.
  function offlineQuality({ atmoScale = 1, mirrorScale = 1, steps = 72 } = {}) {
    const W = pipeline.width, H = pipeline.height;
    pipeline.atmo.setSize(Math.round(W * atmoScale), Math.round(H * atmoScale));
    pipeline.mirror.forEach((t) => t.setSize(Math.round(W * mirrorScale), Math.round(H * mirrorScale)));
    pipeline.volume.uniforms.steps.value = steps;
    pipeline.reset();
  }
  // 2D canvas for before/after composites (wipe, cross-fade).
  const comp = document.createElement("canvas");
  comp.width = renderer.domElement.width;
  comp.height = renderer.domElement.height;
  const ctx = comp.getContext("2d", { alpha: false });
  function compose({ before, after, time, samples, mode, k }) {
    const gl = renderer.domElement, W = comp.width, H = comp.height;
    apply(after);
    renderStill(time, samples);
    ctx.globalAlpha = 1;
    ctx.drawImage(gl, 0, 0);
    apply(before);
    renderStill(time, samples);
    if (mode === "fade") {
      ctx.globalAlpha = 1 - k;
      ctx.drawImage(gl, 0, 0);
      ctx.globalAlpha = 1;
    } else {
      const X = Math.round(W * k);
      if (X < W) ctx.drawImage(gl, X, 0, W - X, H, X, 0, W - X, H);
      // light-blue divider, 2 px core + faint glow
      ctx.fillStyle = "rgba(127,212,255,0.10)";
      ctx.fillRect(X - 6, 0, 12, H);
      ctx.fillStyle = "rgba(127,212,255,0.22)";
      ctx.fillRect(X - 3, 0, 6, H);
      ctx.fillStyle = "#7FD4FF";
      ctx.fillRect(X - 1, 0, 2, H);
    }
    apply(after); // leave the engine in the target state
  }
  async function captureCanvas(canvas) {
    const blob = await new Promise((res) => canvas.toBlob(res, "image/png"));
    const buf = new Uint8Array(await blob.arrayBuffer());
    let s = "";
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    return btoa(s);
  }
  // raw RGBA of the current GL canvas (for adjacent-frame stability checks)
  function lumaStats() {
    const gl = renderer.getContext();
    const W = renderer.domElement.width, H = renderer.domElement.height;
    const px = new Uint8Array(W * H * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return px;
  }

  // ---- v3: walkthrough (engine Walker/WalkMotion driven offline) -----------
  // (a) Auto exposure that adapts across output frames like the realtime game
  //     (the still path snaps it per frame). bdAdapt=1 feeds the previous
  //     output frame's meter (bdLast) and the frame dt into the engine's own
  //     exposure shader. bdAdapt=0 (default) = untouched v2 behaviour.
  const U3 = { bdAdapt: { value: 0 }, bdLast: { value: new Float32Array(4) }, bdDt: { value: 1 / 30 } };
  {
    const m = pipeline.expose.material;
    let src = m.fragmentShader;
    src = rep(src, "uniform int initial;\n", "uniform int initial;\nuniform int bdAdapt;\nuniform vec4 bdLast;\nuniform float bdDt;\n", "exp-decl");
    src = rep(src, "  float total=0.,weight=0.", "  float bdDT=bdAdapt>0?bdDt:dt;\n  float total=0.,weight=0.", "exp-dt");
    src = rep(src, "vec3 last=texture(previousMeter,vec2(.5)).rgb;", "vec3 last=bdAdapt>0?bdLast.rgb:texture(previousMeter,vec2(.5)).rgb;", "exp-last");
    src = rep(src, "result=initial>0?", "result=(initial>0&&bdAdapt==0)?", "exp-init");
    const before = src;
    src = src.split("exp(-dt*").join("exp(-bdDT*");
    if (src === before) throw Error("breakdown patch anchor not found: exp(-dt*");
    m.fragmentShader = src;
    Object.assign(m.uniforms, U3);
    m.needsUpdate = true;
  }
  function readMeter() {
    const u = (pipeline.frame + 1) % 2; // reading[] written by the last render
    renderer.readRenderTargetPixels(pipeline.reading[u], 0, 0, 1, 1, half);
    return [fromHalf(half[0]), fromHalf(half[1]), fromHalf(half[2]), fromHalf(half[3])];
  }
  // (b) Torch drive. Inside a still, pipeline.reset() makes every first
  //     sample a "cut", so torch.draw snaps its smoothed wrist direction and
  //     never lags. With a drive set, the first render of an output frame gets
  //     the real frame dt (wrist smoothing advances once per frame, as in the
  //     game) and every later sub-sample gets dt=0 (no extra smoothing).
  let torchDrive = null;
  {
    const orig = view.draw;
    view.draw = function (M, C, E, T, D, I) {
      if (torchDrive) {
        D = torchDrive.dt;
        I = torchDrive.reset;
        torchDrive.dt = 0;
        torchDrive.reset = false;
      }
      return orig.call(this, M, C, E, T, D, I);
    };
  }
  // (c) Walker simulation. Uses the engine's own WalkMotion integrator and
  //     pose (head bob, footsteps, collisions, stairs). Returns the camera
  //     pose at every 1/120 s sub-step plus footstep events.
  const motion = A.walker.motion;
  const sub = 4; // integrate steps per 1/30 frame (same 1/120 step as advance())
  function simulate({ start, frames }) {
    const steps = [];
    motion.teleport(start);
    const events = [];
    const prevStep = motion.onStep;
    let simT = 0;
    motion.onStep = (fx, fz, speed, side, crouch, gy) => events.push({ t: simT, fx, fz, gy, side, speed });
    const rec = () => {
      motion.pose(camera);
      steps.push([camera.position.x, camera.position.y, camera.position.z, camera.rotation.x, camera.rotation.y, camera.rotation.z]);
    };
    rec(); // pose at sim time 0 (frame 0)
    const body = [];
    for (const f of frames) {
      const input = { forward: f.forward ?? 0, right: f.right ?? 0, turn: 0, tilt: 0, quick: !!f.quick, low: !!f.low };
      for (let k = 0; k < sub; k++) {
        // mouse deltas in screen px, same scale as Walker's mousemove handler
        motion.look(((f.lookX ?? 0) / sub) * 0.00215, ((f.lookY ?? 0) / sub) * 0.00215);
        simT += 1 / (30 * sub);
        motion.integrate(1 / (30 * sub), input);
        rec();
      }
      body.push({ x: motion.position.x, y: motion.position.y, z: motion.position.z, yaw: motion.yaw, pitch: motion.pitch, speed: motion.speed });
    }
    motion.onStep = prevStep;
    return { steps, events, body };
  }
  // (d) Moving-camera still: N jittered samples, camera interpolated across
  //     a shutter interval [t0,t1] (in 1/120 sub-step units of `steps`).
  //     Scene time is fixed per frame. Sample order: sub-pixel jitter is the
  //     usual stratified pattern, shutter time a separate stratified 1D
  //     sequence with a coprime stride so the two are decorrelated.
  function poseAt(steps, u) {
    const i = Math.max(0, Math.min(steps.length - 1, Math.floor(u)));
    const j = Math.min(steps.length - 1, i + 1);
    const f = Math.max(0, Math.min(1, u - i));
    const a = steps[i], b = steps[j];
    camera.position.set(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f);
    camera.rotation.set(a[3] + (b[3] - a[3]) * f, a[4] + (b[4] - a[4]) * f, a[5] + (b[5] - a[5]) * f, "YXZ");
    camera.updateMatrixWorld();
  }
  function renderMoving({ time, samples, steps, center, open, close, adapt, torch, toneAware = true, dt = 1 / 30 }) {
    const jit = (patterns[samples] ??= jitterPattern(samples));
    U3.bdAdapt.value = adapt ? 1 : 0;
    if (adapt) {
      U3.bdLast.value.set(adapt.last);
      U3.bdDt.value = dt;
    }
    torchDrive = torch ? { dt: torch.reset ? 0 : dt, reset: !!torch.reset } : null;
    fluxRenders = 0;
    // metering sample at the frame-centre pose (also advances the torch once)
    poseAt(steps, center);
    bdK.value = 0;
    pipeline.reset();
    pipeline.render(camera, time, 0, { offset: [0, 0], settings, last: true, shiftX: 0, shiftY: 0 });
    renderer.readRenderTargetPixels(pipeline.reading[0], 0, 0, 1, 1, half);
    bdK.value = lastK = toneAware ? fromHalf(half[0]) * 2 ** (settings.exposure || 0) : 0;
    pipeline.reset();
    const strideT = { 64: 23, 128: 45 }[samples] ?? 1;
    for (let k = 0; k < samples; k++) {
      const tk = ((k * strideT) % samples + 0.5) / samples;
      poseAt(steps, open + (close - open) * tk);
      pipeline.render(camera, time, 0, { offset: jit[k], settings, last: k === samples - 1, shiftX: 0, shiftY: 0 });
    }
    torchDrive = null;
    const meter = readMeter();
    U3.bdAdapt.value = 0;
    poseAt(steps, center);
    return { meter, k: lastK, ...torchState() };
  }
  // count torch shadow-map (flux) renders: the torch camera is the only
  // PerspectiveCamera with fov 67 / far 34
  let fluxRenders = 0;
  {
    const orig = renderer.render.bind(renderer);
    renderer.render = (sc, cam) => {
      if (cam && cam.fov === 67 && cam.far === 34) fluxRenders++;
      return orig(sc, cam);
    };
  }
  function torchState() {
    const u = view.shared;
    const fr = fluxRenders;
    fluxRenders = 0;
    const e = u.torchVP.value.elements;
    return {
      torchPower: u.torchPower.value,
      fluxRenders: fr,
      torchDepthIsFlux: u.torchDepth.value !== null && u.torchDepth.value?.isDepthTexture && u.torchDepth.value?.image?.width !== undefined,
      torchVPsum: +(e[0] + e[5] * 3 + e[12] * 7 + e[13] * 11 + e[14] * 13).toFixed(6),
      bounceTex: u.torchBounce.value?.uuid?.slice(0, 8) ?? null,
    };
  }

  window.bd = {
    U3, simulate, renderMoving, readMeter, torchState, poseAt,
    U, apply, FINAL_STATE, defaults, sectionNames, sectionIndex, SCREE, bounds, patched, missingRanges,
    startCam: { p: startCam.p.toArray(), r: [startCam.r.x, startCam.r.y, startCam.r.z] },
    setCamera, getCamera, idle, resetWalker, drop, clearDrips, render, capture, compileAll,
    U2, renderStill, compose, offlineQuality, get lastK() { return lastK; }, comp, captureComp: () => captureCanvas(comp), lumaStats,
    get frame() { return pipeline.frame; },
    set frame(v) { pipeline.frame = v; },
  };
})();
