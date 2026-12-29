// cv.html: a watch drawn in 3D. Scrolling takes it apart, one part for each section.
// No library: the shapes are made here, and drawn with WebGL.
(() => {
  const canvas = document.getElementById('watch');
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false });
  if (!gl) return; // the page still reads as a plain CV

  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const TAU = Math.PI * 2;
  const { sin, cos, min, max, abs, PI } = Math;
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => { x = min(1, max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };

  /* ---------- shapes ---------- */

  // Each shape is a flat list: x y z, then the direction the surface faces.
  // Turn a cross-section around the z axis. `outer` and `inner` list the edge as [angle, radius].
  const circle = (r, n = 144) => Array.from({ length: n + 1 }, (_, i) => [i / n * TAU, r]);

  function ring(outer, inner, z0, z1, bevel = 0.02) {
    const out = [];
    const round = outer.every((p) => p[1] === outer[0][1]);
    const section = [
      [outer, -bevel, z1], [outer, 0, z1 - bevel], [outer, 0, z0 + bevel], [outer, -bevel, z0],
      [inner, bevel, z0], [inner, 0, z0 + bevel], [inner, 0, z1 - bevel], [inner, bevel, z1],
    ];
    const at = ([edge, dr, z], i) => {
      const [a, r] = edge[i], q = r ? r + dr : 0;
      return [cos(a) * q, sin(a) * q, z];
    };
    const facing = [[1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1], [0, 1]];
    for (let i = 0; i < outer.length - 1; i++) {
      for (let s = 0; s < 8; s++) {
        const p = section[s], q = section[(s + 1) % 8];
        const a = at(p, i), b = at(q, i), c = at(q, i + 1), d = at(p, i + 1);
        const [fr, fz] = facing[s], len = Math.hypot(fr, fz);
        let n0, n1;
        if (s < 3 && !round) {
          const u = [d[0] + c[0] - a[0] - b[0], d[1] + c[1] - a[1] - b[1]], k = Math.hypot(...u) || 1;
          n0 = n1 = [u[1] / k * fr / len, -u[0] / k * fr / len, fz / len];
        } else {
          n0 = [cos(outer[i][0]) * fr / len, sin(outer[i][0]) * fr / len, fz / len];
          n1 = [cos(outer[i + 1][0]) * fr / len, sin(outer[i + 1][0]) * fr / len, fz / len];
        }
        out.push(...a, ...n0, ...b, ...n0, ...c, ...n1, ...a, ...n0, ...c, ...n1, ...d, ...n1);
      }
    }
    return out;
  }
  const disc = (r, z0, z1, bevel, n) => ring(circle(r, n), circle(0, n), z0, z1, bevel);
  const band = (r1, r0, z0, z1, bevel) => ring(circle(r1), circle(r0), z0, z1, bevel);

  // A flat bar with sloped edges. Points go anticlockwise.
  function bar(points, z0, z1, bevel = 0.015) {
    const out = [], n = points.length;
    const cx = points.reduce((s, p) => s + p[0], 0) / n, cy = points.reduce((s, p) => s + p[1], 0) / n;
    const inset = points.map(([x, y]) => {
      const k = Math.hypot(x - cx, y - cy) || 1, t = min(0.5, bevel / k * 1.4);
      return [lerp(x, cx, t), lerp(y, cy, t)];
    });
    const quad = (a, b, c, d) => {
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
      const m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const k = Math.hypot(...m) || 1, N = m.map((x) => x / k);
      for (const p of [a, b, c, a, c, d]) out.push(...p, ...N);
    };
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, a = points[i], b = points[j], c = inset[i], d = inset[j];
      quad([...a, z0], [...b, z0], [...b, z1 - bevel], [...a, z1 - bevel]);
      quad([...a, z1 - bevel], [...b, z1 - bevel], [...d, z1], [...c, z1]);
      out.push(cx, cy, z1, 0, 0, 1, ...c, z1, 0, 0, 1, ...d, z1, 0, 0, 1);
      out.push(cx, cy, z0, 0, 0, -1, ...b, z0, 0, 0, -1, ...a, z0, 0, 0, -1);
    }
    return out;
  }

  // A round wire along a flat path.
  function wire(path, r, z = 0) {
    const out = [], S = 10;
    const pt = (i, s) => {
      const p = path[i], a = path[max(0, i - 1)], b = path[min(path.length - 1, i + 1)];
      const tx = b[0] - a[0], ty = b[1] - a[1], k = Math.hypot(tx, ty) || 1, t = s / S * TAU;
      const n = [ty / k * cos(t), -tx / k * cos(t), sin(t)];
      return [p[0] + n[0] * r, p[1] + n[1] * r, z + n[2] * r, ...n];
    };
    for (let i = 0; i < path.length - 1; i++) {
      for (let s = 0; s < S; s++) {
        const a = pt(i, s), b = pt(i + 1, s), c = pt(i + 1, s + 1), d = pt(i, s + 1);
        out.push(...a, ...b, ...c, ...a, ...c, ...d);
      }
    }
    return out;
  }

  const join = (...lists) => { const out = []; for (const l of lists) for (const v of l) out.push(v); return out; };
  const spin = (mesh, a, x = 0, y = 0) => {
    const c = cos(a), s = sin(a), out = mesh.slice();
    for (let i = 0; i < out.length; i += 6) {
      const [px, py, , nx, ny] = mesh.slice(i, i + 5);
      out[i] = px * c - py * s + x; out[i + 1] = px * s + py * c + y;
      out[i + 3] = nx * c - ny * s; out[i + 4] = nx * s + ny * c;
    }
    return out;
  };

  /* ---------- gears ---------- */

  const MOD = 0.07; // size of a tooth: two gears only mesh if this is the same
  const pitch = (teeth) => teeth * MOD / 2;

  function teethEdge(n) {
    const r = pitch(n), root = r - MOD * 1.1, tip = r + MOD * 0.85, edge = [];
    for (let i = 0; i < n; i++) {
      for (const [f, q] of [[0, root], [0.2, root], [0.31, r], [0.44, tip], [0.68, tip], [0.81, r], [0.92, root]]) {
        edge.push([(i + f) / n * TAU, q]);
      }
    }
    edge.push([TAU, root]);
    return edge;
  }
  const withRadius = (edge, r) => edge.map(([a]) => [a, r]);

  function wheel(n, spokes, width, thick = 0.11) {
    const edge = teethEdge(n), rim = pitch(n) - 0.24, z = thick / 2;
    const arms = [];
    for (let i = 0; i < spokes; i++) {
      arms.push(spin(bar([[0.1, -width], [rim + 0.05, -width * 0.62], [rim + 0.05, width * 0.62], [0.1, width]], -z * 0.7, z * 0.7), i / spokes * TAU));
    }
    return join(ring(edge, withRadius(edge, rim), -z, z), band(0.36, 0.02, -z, z), ...arms);
  }
  const pinion = (n, z0, z1) => { const e = teethEdge(n); return ring(e, withRadius(e, 0), z0, z1); };

  // The angle gear B must have so that its teeth fit between the teeth of gear A.
  const mesh = (angleA, nA, nB, dir) => {
    const t = (dir - angleA) * nA / TAU;
    return dir + PI - (0.62 - t) * TAU / nB;
  };

  /* ---------- drawing ---------- */

  const VERT = `#version 300 es
  layout(location=0) in vec3 p; layout(location=1) in vec3 n;
  uniform mat4 uVP, uM, uL;
  out vec3 vN, vW, vP, vn; out vec4 vS;
  void main(){ vec4 w = uM*vec4(p,1.); vW=w.xyz; vP=p; vn=n; vN=mat3(uM)*n; vS=uL*w; gl_Position=uVP*w; }`;
  const FRAG = `#version 300 es
  precision highp float; precision highp sampler2DShadow;
  in vec3 vN, vW, vP, vn; in vec4 vS;
  uniform mat4 uM; uniform vec3 uEye, uCol; uniform float uMetal, uRough, uAlpha, uLight, uTexR; uniform int uFinish;
  uniform sampler2D uTex; uniform sampler2DShadow uShadow;
  out vec4 o;
  const vec3 SUN = normalize(vec3(-.45,.75,.9));
  float lamp(vec3 d, vec3 c, vec2 size, float soft){
    vec3 u = normalize(cross(vec3(0,1,0),c)), v = cross(c,u); float k = dot(d,c);
    vec2 q = abs(vec2(dot(d,u),dot(d,v)))/max(k,.001);
    vec2 s = smoothstep(size+soft, size-soft*.6, q);
    return k>0. ? s.x*s.y : 0.;
  }
  // a dark studio with three soft lamps
  vec3 room(vec3 d, float r){
    float a = .05 + .2*smoothstep(-.6,1.,d.y);
    a += .42*smoothstep(.2,1.,dot(d,normalize(vec3(.25,.35,1))));
    a += 2.6*lamp(d, normalize(vec3(-.55,.75,.75)), vec2(.42,.34), .06+r);
    a += 1.3*lamp(d, normalize(vec3(.95,.1,.45)), vec2(.13,.8), .05+r);
    a += .7*lamp(d, normalize(vec3(-.2,-.9,.5)), vec2(.7,.12), .08+r);
    return a*mix(vec3(.93,.96,1.03), vec3(1.04,1.,.95), smoothstep(-.6,.6,d.x));
  }
  void main(){
    vec3 N = normalize(vN), V = normalize(uEye-vW), l = normalize(vn);
    vec3 base = uCol; float metal = uMetal, rough = uRough;
    vec3 grain = vec3(0);
    if (abs(l.z)>.9) {
      if (uFinish==1) grain = mat3(uM)*vec3(normalize(vP.xy+1e-4),0.);
      if (uFinish==2) { float f = fract((vP.x+vP.y*.45)*1.7); N = normalize(N + mat3(uM)*vec3((f-.5)*.42,0,0)); }
      if (uTexR>0. && l.z>.9) {
        vec4 t = texture(uTex, vec2(.5,.5)+vec2(vP.x,-vP.y)/uTexR*.5);
        base = mix(base, pow(t.rgb,vec3(2.2)), t.a); metal *= 1.-t.a;
      }
    }
    vec3 spec = vec3(0);
    if (dot(grain,grain)>.1) for (int i=-3;i<=3;i++) spec += room(reflect(-V, normalize(N+grain*float(i)*.15)), rough+.12)/7.;
    else spec = room(reflect(-V,N), rough);
    float sh = 0.; vec3 s = vS.xyz*.5+.5;
    float bias = .0012+.003*(1.-max(dot(N,SUN),0.));
    for (int x=0;x<3;x++) for (int y=0;y<3;y++) sh += texture(uShadow, vec3(s.xy+(vec2(x,y)-1.)*.0011, s.z-bias))/9.;
    float lit = max(dot(N,SUN),0.)*sh, fr = pow(1.-max(dot(N,V),0.),5.);
    vec3 diffuse = base*(.24+.12*N.y+.95*lit);
    vec3 shine = spec*mix(vec3(.045+.5*fr), mix(base,vec3(1),fr*.6)*1.55, metal)*mix(.42+.58*sh,1.,.15);
    vec3 c = (diffuse*(1.-metal*.8)+shine)*uLight;
    float a = uAlpha;
    if (uFinish==3) { c = spec*(.10+fr); a *= clamp(max(c.r,.02),0.,1.); c = vec3(1); }
    c = c*(2.51*c+.03)/(c*(2.43*c+.59)+.14);
    o = vec4(pow(c,vec3(1./2.2)), a);
  }`;
  const SHADOW = `#version 300 es
  layout(location=0) in vec3 p; uniform mat4 uL, uM; void main(){ gl_Position=uL*uM*vec4(p,1.); }`;

  function program(vs, fs) {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    const u = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const { name } = gl.getActiveUniform(p, i);
      u[name] = gl.getUniformLocation(p, name);
    }
    return { p, u };
  }
  let main, shade;
  try {
    main = program(VERT, FRAG);
    shade = program(SHADOW, '#version 300 es\nprecision lowp float; void main(){}');
  } catch (e) { console.error(e); return; }

  const upload = (list) => {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(list), gl.STATIC_DRAW);
    for (const i of [0, 1]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i * 12); }
    return { vao, count: list.length / 6 };
  };

  const SHADOW_SIZE = 2048;
  const shadowTex = gl.createTexture(), shadowBuf = gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D, shadowTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SHADOW_SIZE, SHADOW_SIZE, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadowBuf);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowTex, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  // A picture for a flat face, drawn on a 2D canvas. `draw` runs again once fonts and images are in.
  function picture(size, draw) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d'), tex = gl.createTexture();
    const paint = () => {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, size, size);
      g.setTransform(size / 2, 0, 0, size / 2, size / 2, size / 2); // -1 to 1, y down
      draw(g);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); } catch { return; }
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      const sharp = gl.getExtension('EXT_texture_filter_anisotropic');
      if (sharp) gl.texParameteri(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    };
    paint();
    repaint.push(paint);
    return tex;
  }
  const repaint = [];

  const css = getComputedStyle(document.documentElement);
  const hex = (name) => css.getPropertyValue(name).trim();
  const linear = (h) => [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2);
  const INK = hex('--ink'), BG = hex('--bg');
  const STEEL = [0.62, 0.64, 0.67], DARK = [0.2, 0.21, 0.23], RUBY = [0.62, 0.02, 0.09];
  const FONT = '"Funnel Display","Funnel Sans",system-ui,sans-serif';

  const dialFace = picture(2048, (g) => {
    g.fillStyle = INK; g.beginPath(); g.arc(0, 0, 1, 0, TAU); g.fill();
    g.fillStyle = BG; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    for (let i = 0; i < 60; i++) {
      g.save(); g.rotate(i / 60 * TAU);
      const big = i % 5 === 0;
      g.fillRect(big ? -0.007 : -0.0025, -0.965, big ? 0.014 : 0.005, big ? 0.05 : 0.032);
      g.restore();
    }
    for (let h = 1; h <= 12; h++) {
      const a = h / 12 * TAU, r = 0.81;
      g.save(); g.translate(sin(a) * r, -cos(a) * r); g.scale(0.001, 0.001);
      g.font = `500 170px ${FONT}`; g.fillText(h, 0, 60); g.restore();
    }
  });
  const words = (lines, size = 300) => picture(512, (g) => {
    g.fillStyle = BG; g.beginPath(); g.arc(0, 0, 1, 0, TAU); g.fill();
    g.fillStyle = INK; g.textAlign = 'center'; g.scale(0.001, 0.001);
    g.font = `600 ${size}px ${FONT}`;
    lines.forEach((t, i) => g.fillText(t, 0, (i - (lines.length - 1) / 2) * size * 1.05 + size * 0.34));
  });
  const icon = (src, back, zoom = 1) => {
    const img = new Image();
    const tex = picture(512, (g) => {
      g.fillStyle = back; g.beginPath(); g.arc(0, 0, 1, 0, TAU); g.fill(); g.clip();
      if (img.complete && img.naturalWidth) g.drawImage(img, -zoom, -zoom, zoom * 2, zoom * 2);
    });
    const paint = repaint[repaint.length - 1];
    img.onload = () => { paint(); wake(); };
    img.src = src;
    return tex;
  };
  const greetings = picture(2048, (g) => {
    g.fillStyle = BG; g.textAlign = 'center';
    ['Hello', 'Сайн уу', 'こんにちは'].forEach((word, i) => {
      const letters = [...word], step = i === 2 ? 0.17 : 0.125;
      letters.forEach((ch, j) => {
        // the word at the bottom is turned over, so it reads the right way up
        const low = i === 2, off = (j - (letters.length - 1) / 2) * step;
        g.save(); g.rotate(low ? -off : [-1.08, 1.08][i] + off);
        g.translate(0, low ? 0.93 : -0.835); g.scale(0.001, 0.001);
        g.font = `600 150px ${FONT}`; g.fillText(ch, 0, 0); g.restore();
      });
    });
  });

  /* ---------- the watch ---------- */

  // A layer is one step of the watch. A piece is one shape in it.
  // `turn` returns the angle of a piece, `at` is its place in the layer.
  const layers = [];
  const layer = (z, radius, target, pieces, at = [0, 0]) => layers.push({ z, radius, target, pieces, at }) - 1;
  const piece = (shape, col, o = {}) => ({ ...upload(shape), col, metal: 1, rough: 0.1, finish: 0, at: [0, 0], ...o });

  let run = 0;          // angle of the first wheel
  let wound = 0;        // extra minutes on the hands while winding
  const time = { h: 0, m: 0, s: 0 };
  const hand = (len, w, tail, z0, z1) => bar([[w, -tail], [w * 0.9, len * 0.86], [0, len], [-w * 0.9, len * 0.86], [-w, -tail]], z0, z1, 0.02);

  // 0 to 2: glass, hands, dial
  layer(0.98, 0, 0, [
    piece(band(3.42, 2.98, -0.16, 0.1, 0.09), STEEL, { rough: 0.03 }),
    piece(disc(3.0, 0.02, 0.05, 0.02), STEEL, { finish: 3, clear: true }),
  ]);
  layer(0.74, 0, 0, [
    piece(join(hand(1.62, 0.1, 0.4, -0.1, -0.05), disc(0.2, -0.1, -0.05)), linear(BG), { metal: 0.6, turn: () => -time.h }),
    piece(join(hand(2.5, 0.075, 0.5, -0.01, 0.04), disc(0.16, -0.01, 0.04)), linear(BG), { metal: 0.6, turn: () => -time.m }),
    piece(join(hand(2.7, 0.022, 0.75, 0.07, 0.1), disc(0.1, 0.07, 0.13)), linear(hex('--hex')), { metal: 0.2, turn: () => -time.s }),
  ]);
  layer(0.46, 0, 0, [
    piece(band(2.98, 1.92, -0.05, 0.05, 0.03), linear(INK), { metal: 0, tex: dialFace, texR: 2.98 }),
  ]);

  // 3 to 8: a real gear train. Each wheel turns the small gear on the next one.
  const PIN = 18, GAP = 0.22;
  const train = [
    { n: 38, spokes: 5, w: 0.1, col: STEEL, cap: words(['now'], 520) },
    { n: 42, spokes: 6, w: 0.085, col: linear(hex('--mmf')), cap: icon('assets/img/make-me-float-icon.webp', INK, 1) },
    { n: 36, spokes: 4, w: 0.13, col: linear(hex('--tas')), cap: icon('assets/img/tas-app-icon.svg', INK, 1) },
    { n: 32, spokes: 6, w: 0.07, col: linear(hex('--hex')), cap: icon('assets/img/hexapress-icon.webp', '#f4ecd8', 0.86) },
    { n: 34, spokes: 5, w: 0.09, col: linear(hex('--clk')), cap: icon('assets/img/clock-repair-shop-icon.webp', BG, 1) },
    { n: 30, spokes: 3, w: 0.12, col: linear(hex('--nom')), cap: icon('assets/img/mr-nomadic-logo.svg', '#1b2126', 1) },
  ];
  let around = 2.3;
  train.forEach((g, i) => {
    const far = 2.72 - pitch(g.n), before = train[i - 1];
    if (before) {
      const d = pitch(before.n) + pitch(PIN), a = before.far;
      around -= Math.acos(max(-1, min(1, (a * a + far * far - d * d) / (2 * a * far))));
      // put it exactly one gear distance from the one before
      const x = cos(around) * far - before.at[0], y = sin(around) * far - before.at[1], k = d / Math.hypot(x, y);
      g.at = [before.at[0] + x * k, before.at[1] + y * k];
      g.dir = Math.atan2(y, x);
    } else g.at = [cos(around) * far, sin(around) * far];
    g.far = Math.hypot(...g.at);
    around = Math.atan2(g.at[1], g.at[0]);
    g.angle = () => before ? mesh(before.angle(), before.n, PIN, g.dir) : run;
    const top = GAP + 0.065;
    layer(-i * GAP, pitch(g.n), i + 1, [
      piece(wheel(g.n, g.spokes, g.w), g.col, { finish: 1, turn: g.angle }),
      piece(pinion(PIN, 0.06, top), STEEL, { finish: 1, turn: g.angle }),
      piece(disc(0.5, top - 0.02, top + 0.035, 0.03, 64), linear(INK), { metal: 0, tex: g.cap, texR: 0.5, rough: 0.05 }),
      piece(disc(0.13, -0.16, -0.05, 0.03, 48), RUBY, { metal: 0.35, rough: 0.02 }),
    ], g.at);
  });

  // 9: three engines, three gears in a row
  const T = 34, side = pitch(T) * 2, open = 1.36;
  const mid = [0, -0.86], left = [mid[0] - sin(open / 2) * side, mid[1] + cos(open / 2) * side], right = [-left[0], left[1]];
  const midTurn = () => -run * 2.4;
  const sideTurn = (p) => () => mesh(midTurn(), T, T, Math.atan2(p[1] - mid[1], p[0] - mid[0]));
  layer(-6 * GAP, 2.5, 7, [[left, sideTurn(left), ['Unreal']], [right, sideTurn(right), ['Unity']], [mid, midTurn, ['Godot']]].flatMap(([at, turn, name]) => [
    piece(wheel(T, 6, 0.07), STEEL, { finish: 1, turn, at }),
    piece(disc(0.72, 0.06, 0.13, 0.03), linear(BG), { metal: 0, tex: words(name, 460), texR: 0.72, at }),
  ]));

  // 10: the balance wheel, swinging, with its spring
  const coil = Array.from({ length: 460 }, (_, i) => { const a = i / 459 * TAU * 6; return [cos(a) * (0.26 + i / 459 * 0.86), sin(a) * (0.26 + i / 459 * 0.86)]; });
  const swing = () => still.matches ? 0 : sin(beat * 4.2) * 0.55;
  let beat = 0;
  layer(-6 * GAP - 0.34, 2.2, 8, [
    piece(join(band(2.2, 1.68, -0.08, 0.08, 0.03), ...[0, 1, 2].map((i) => spin(bar([[0.1, -0.08], [1.72, -0.06], [1.72, 0.06], [0.1, 0.08]], -0.06, 0.03), i / 3 * TAU + PI / 6)), disc(0.3, -0.08, 0.06)), linear(INK), { finish: 1, tex: greetings, texR: 2.2, turn: swing }),
    piece(wire(coil, 0.022, 0.13), linear(hex('--nom')), { rough: 0.05, turn: () => swing() * 0.5 }),
    piece(disc(0.14, 0.05, 0.2, 0.05, 48), RUBY, { metal: 0.35, rough: 0.02 }),
  ]);

  // 11: the plate and the case
  const arc = Array.from({ length: 65 }, (_, i) => { const a = lerp(-0.62, PI + 0.62, i / 64); return [cos(a) * 0.72, 4.42 + sin(a) * 0.72]; });
  const knurl = [];
  for (let i = 0; i < 26; i++) { const a = i / 26 * TAU; knurl.push([cos(a), sin(a)]); }
  const crown = [];
  // the crown lies along y, so build it upright and tip it over
  const tip = (m) => { const o = m.slice(); for (let i = 0; i < o.length; i += 6) { [o[i + 1], o[i + 2]] = [m[i + 2], -m[i + 1]]; [o[i + 4], o[i + 5]] = [m[i + 5], -m[i + 4]]; } return o; };
  const crownEdge = [];
  for (let i = 0; i < 24; i++) for (const [f, r] of [[0, 0.36], [0.4, 0.36], [0.55, 0.42], [0.9, 0.42]]) crownEdge.push([(i + f) / 24 * TAU, r]);
  crownEdge.push([TAU, 0.36]);
  crown.push(...tip(join(ring(crownEdge, withRadius(crownEdge, 0), 3.72, 4.16, 0.05), disc(0.22, 3.3, 3.75, 0.01, 48))));
  const screws = [0.5, 1.9, 3.6, 5.2].map((a) => [cos(a) * 2.62, sin(a) * 2.62, a]);
  layer(-6 * GAP - 0.62, 0, 9, [
    piece(disc(2.98, -0.12, 0.04, 0.03), STEEL, { finish: 2, rough: 0.12 }),
    piece(band(3.48, 2.96, -0.2, 2.78, 0.16), STEEL, { rough: 0.05, shell: true }),
    piece(band(3.42, 0.02, -0.34, -0.14, 0.1), STEEL, { rough: 0.05 }),
    piece(join(...screws.map(([x, y]) => spin(disc(0.15, 0.03, 0.12, 0.03, 40), 0, x, y))), linear(hex('--nom')), { rough: 0.03 }),
    piece(join(...screws.map(([x, y, a]) => spin(bar([[-0.13, -0.018], [0.13, -0.018], [0.13, 0.018], [-0.13, 0.018]], 0.1, 0.125, 0.001), a * 3, x, y))), DARK, { metal: 0 }),
    piece(crown, STEEL, { rough: 0.04, z: 1.29, shell: true }),
    piece(wire(arc, 0.1, 1.29), STEEL, { rough: 0.04, shell: true }),
  ]);
  const LAST = layers.length - 1;

  /* ---------- small matrix kit ---------- */

  const mul = (a, b) => {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
  };
  const move = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
  const rotX = (a) => [1, 0, 0, 0, 0, cos(a), sin(a), 0, 0, -sin(a), cos(a), 0, 0, 0, 0, 1];
  const rotY = (a) => [cos(a), 0, -sin(a), 0, 0, 1, 0, 0, sin(a), 0, cos(a), 0, 0, 0, 0, 1];
  const rotZ = (a) => [cos(a), sin(a), 0, 0, -sin(a), cos(a), 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

  // The light, looking at the middle of the scene
  const LIGHT = (() => {
    const f = [-0.45, 0.75, 0.9], k = Math.hypot(...f), z = f.map((v) => v / k);
    const xl = Math.hypot(z[2], z[0]), x = [z[2] / xl, 0, -z[0] / xl];
    const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    const R = 5.4, D = 14;
    return new Float32Array([x[0] / R, y[0] / R, -z[0] / D, 0, x[1] / R, y[1] / R, -z[1] / D, 0, x[2] / R, y[2] / R, -z[2] / D, 0, 0, 0, 0, 1]);
  })();

  /* ---------- scroll, drag, press ---------- */

  const sections = [...document.querySelectorAll('.cv main > section')];
  document.body.classList.add('on');
  document.querySelector('.hint').hidden = false;
  const windButton = document.getElementById('wind');
  windButton.hidden = still.matches;

  // Which section is on screen, as a number with a fraction
  const spots = () => sections.map((s) => {
    const box = s.getBoundingClientRect();
    return wide() ? box.top + box.height / 2 - innerHeight / 2 : box.bottom - innerHeight;
  });
  const wide = () => innerWidth > 760;
  const where = () => {
    const at = spots();
    if (scrollY < 2) return 0;
    let i = 0;
    while (i < at.length - 1 && at[i + 1] <= 0) i++;
    if (i === at.length - 1) return i;
    const start = i === 0 ? min(at[0], -scrollY) : at[i];
    return i + smooth(0.22, 0.78, -start / (at[i + 1] - start));
  };
  const goTo = (i) => {
    const y = i === 0 ? 0 : scrollY + spots()[i];
    scrollTo({ top: y, behavior: still.matches ? 'auto' : 'smooth' });
  };

  let step = where();
  const turnBy = { x: 0, y: 0, vx: 0, vy: 0 }, lean = { x: 0, y: 0, tx: 0, ty: 0 };
  let drag = null, winding = false, speed = 1;

  canvas.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, y: e.clientY, far: 0 };
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add('drag');
  });
  canvas.addEventListener('pointermove', (e) => {
    lean.tx = e.pointerType === 'mouse' ? e.clientX / innerWidth - 0.5 : 0;
    lean.ty = e.pointerType === 'mouse' ? e.clientY / innerHeight - 0.5 : 0;
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.far += abs(dx) + abs(dy);
      turnBy.x += dx * 0.008; turnBy.y = max(-1.1, min(1.1, turnBy.y + dy * 0.006));
      drag.x = e.clientX; drag.y = e.clientY;
    } else canvas.classList.toggle('part', pick(e.clientX, e.clientY) > 0);
    wake();
  });
  const drop = (e) => {
    if (drag && drag.far < 6 && e.type === 'pointerup') {
      const i = pick(e.clientX, e.clientY);
      if (i > 0) goTo(i);
    }
    drag = null;
    canvas.classList.remove('drag');
  };
  canvas.addEventListener('pointerup', drop);
  canvas.addEventListener('pointercancel', drop);

  const wind = (on) => (e) => {
    if (e.type.startsWith('key') && e.key !== ' ' && e.key !== 'Enter') return;
    winding = on; wake();
  };
  for (const t of ['pointerdown', 'keydown']) windButton.addEventListener(t, wind(true));
  for (const t of ['pointerup', 'pointercancel', 'pointerleave', 'keyup', 'blur']) windButton.addEventListener(t, wind(false));
  windButton.addEventListener('contextmenu', (e) => e.preventDefault());

  // The part under a point: compare with each layer's place on screen, nearest first.
  let placed = [];
  function pick(x, y) {
    for (const p of placed) if (p.alpha > 0.6 && p.target && Math.hypot(x - p.x, y - p.y) < p.r) return p.target;
    return 0;
  }

  /* ---------- each frame ---------- */

  const SIZE = [5.0, 1.95, 2.1, 1.95, 1.85, 1.9, 1.8, 2.85, 2.55, 5.0]; // room each step needs
  const TAN = Math.tan(0.26);
  const between = (list, s) => { const i = min(list.length - 2, Math.floor(s)); return lerp(list[i], list[i + 1], s - i); };
  let before = 0, asked = 0;

  // On a phone the watch fits between the menu and the text box of each step
  let boxes = [];
  const measure = () => { boxes = sections.map((s) => s.firstElementChild.offsetHeight + 12); };
  const phoneSpace = (w, h) => {
    const top = 72, bottom = innerHeight - between(boxes, step), room = max(120, bottom - top);
    return { x: 0, y: 1 - (top + room / 2) / h * 2, w: w * 1.02, h: min(room, h * 0.46) };
  };

  function readTime() {
    const now = new Date();
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ulaanbaatar', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' }).formatToParts(now).map((q) => [q.type, +q.value]));
    const f = now.getMilliseconds() / 1000, tick = still.matches ? 0 : -(1 - smooth(0, 0.12, f));
    const m = p.minute + p.second / 60 + wound;
    time.s = (p.second + tick) / 60 * TAU + wound * 0.4 * TAU;
    time.m = m / 60 * TAU;
    time.h = (p.hour + m / 60) / 12 * TAU;
  }

  function frame(now) {
    asked = 0;
    const dt = min(0.05, (now - before) / 1000 || 0.016);
    before = now;
    const calm = still.matches;

    const goal = where();
    step = calm ? goal : lerp(step, goal, 1 - Math.exp(-dt * 7));
    if (abs(step - goal) < 0.0005) step = goal;
    if (!drag) { const k = Math.exp(-dt * 2.2); turnBy.x *= k; turnBy.y *= k; }
    if (!calm) { lean.x += (lean.tx - lean.x) * dt * 4; lean.y += (lean.ty - lean.y) * dt * 4; }

    // The wheels move in small ticks, like a real watch
    speed = lerp(speed, winding ? 22 : 1, 1 - Math.exp(-dt * (winding ? 1.6 : 1.1)));
    if (!calm) {
      beat += dt * min(speed, 4);
      const t = beat * 1.336, hop = Math.floor(t) + smooth(0, 0.45, t % 1);
      run = speed > 1.3 ? run + dt * speed * 0.07 : run + (hop - (frame.hop ?? hop)) * 0.055;
      frame.hop = hop;
      if (speed > 1.3) wound += dt * speed * 0.9;
      else if (wound) { const home = Math.ceil(wound / 720) * 720; wound = home - wound < 0.02 ? 0 : lerp(wound, home, 1 - Math.exp(-dt * 2.5)); }
    }
    readTime();

    const w = canvas.clientWidth, h = canvas.clientHeight, dpr = min(devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }

    const end = sections.length - 1;
    const apart = smooth(0, 1, step) * (1 - smooth(end - 1, end, step));
    const focus = step < 1 ? step * 3 : min(LAST - 1, step + 2);

    // The free part of the screen: right side when wide, above the text on a phone
    const isWide = wide(), span = min(w, 1240);
    const free = isWide ? { x: (w + span * 0.44) / 2 / w * 2 - 1, y: 0, w: span * 0.55, h: h * 0.87 } : phoneSpace(w, h);
    const need = between(SIZE, step);
    const dist = need / (TAN * min(free.h / h, free.w / h));

    const spread = 2.5;
    const zOf = layers.map((l, k) => {
      const gone = max(0, focus - k);
      return l.z + apart * (-k * spread - l.z + gone * gone * 0.7);
    });
    const alphaOf = layers.map((l, k) => lerp(1, 1 - smooth(0.25, 0.95, focus - k), smooth(0, 0.4, apart)));
    const lightOf = layers.map((l, k) => lerp(1, lerp(1, 0.34, smooth(0, 1.4, k - focus)), apart));
    const f0 = min(LAST - 1, Math.floor(focus)), zf = lerp(zOf[f0], zOf[f0 + 1], focus - f0);
    const centre = lerp(-0.45, -focus * spread, apart);

    const yaw = lerp(-0.42, -0.62, apart) + lerp(turnBy.x, min(turnBy.x, 0.45), apart) + // not so far that parts cover the text
      lean.x * 0.35, tilt = lerp(0.3, 0.3, apart) + turnBy.y + lean.y * 0.25;
    const world = mul(mul(rotX(tilt), rotY(yaw)), move(0, lerp(-0.72, 0, apart), -centre));

    const near = 1, farZ = dist + 40, sx = h / w / TAN, sy = 1 / TAN;
    const P = [sx, 0, 0, 0, 0, sy, 0, 0, -free.x, -free.y, -(farZ + near) / (farZ - near), -1, 0, 0, -2 * farZ * near / (farZ - near), 0];
    const VP = mul(P, move(0, 0, -dist));

    const list = [];
    placed = [];
    layers.forEach((l, k) => {
      if (alphaOf[k] < 0.01) return;
      const pull = 1 - apart;
      const L = mul(world, move(l.at[0] * pull, l.at[1] * pull, zOf[k]));
      // a part in focus turns a little to face you
      const face = apart * smooth(1, 0, abs(k - focus)) * 0.3;
      const M = mul(L, mul(rotY(face), rotX(-face * 0.5)));
      for (const p of l.pieces) {
        list.push({ p, k, M: mul(mul(M, move(p.at[0], p.at[1], p.z || 0)), rotZ(p.turn ? p.turn() : 0)), alpha: alphaOf[k], light: lightOf[k] });
      }
      const c = mul(VP, M), W = c[15];
      if (l.radius) placed.push({ target: l.target, alpha: alphaOf[k], x: (c[12] / W * 0.5 + 0.5) * w, y: (0.5 - c[13] / W * 0.5) * h, r: l.radius * sy / W * h / 2 });
    });
    list.reverse();
    list.sort((a, b) => (a.p.clear ? 1 : 0) - (b.p.clear ? 1 : 0) || b.k - a.k);

    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowBuf);
    gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(shade.p);
    gl.uniformMatrix4fv(shade.u.uL, false, LIGHT);
    for (const d of list) {
      if (d.p.clear || d.p.shell || d.alpha < 0.5) continue;
      gl.uniformMatrix4fv(shade.u.uM, false, d.M);
      gl.bindVertexArray(d.p.vao);
      gl.drawArrays(gl.TRIANGLES, 0, d.p.count);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(...[1, 3, 5].map((i) => parseInt(BG.slice(i, i + 2), 16) / 255), 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    const { u } = main;
    gl.useProgram(main.p);
    gl.uniformMatrix4fv(u.uVP, false, VP);
    gl.uniformMatrix4fv(u.uL, false, LIGHT);
    gl.uniform3f(u.uEye, 0, 0, dist);
    gl.uniform1i(u.uTex, 0); gl.uniform1i(u.uShadow, 1);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, shadowTex);
    gl.activeTexture(gl.TEXTURE0);
    gl.depthFunc(gl.LEQUAL);
    list.forEach(({ p, k, M, alpha, light }, i) => {
      // a fading layer is first drawn as depth only, so its own back does not show through
      if (alpha < 0.99 && !p.clear && list[i - 1]?.k !== k) {
        gl.colorMask(false, false, false, false);
        for (const d of list) {
          if (d.k !== k || d.p.clear) continue;
          gl.uniformMatrix4fv(u.uM, false, d.M);
          gl.bindVertexArray(d.p.vao);
          gl.drawArrays(gl.TRIANGLES, 0, d.p.count);
        }
        gl.colorMask(true, true, true, true);
      }
      gl.uniformMatrix4fv(u.uM, false, M);
      gl.uniform3fv(u.uCol, p.col);
      gl.uniform1f(u.uMetal, p.metal); gl.uniform1f(u.uRough, p.rough);
      gl.uniform1f(u.uAlpha, alpha); gl.uniform1f(u.uLight, light);
      gl.uniform1i(u.uFinish, p.finish); gl.uniform1f(u.uTexR, p.tex ? p.texR : 0);
      gl.bindTexture(gl.TEXTURE_2D, p.tex || dialFace);
      gl.depthMask(!p.clear);
      gl.bindVertexArray(p.vao);
      gl.drawArrays(gl.TRIANGLES, 0, p.count);
    });
    gl.depthMask(true);

    if (!calm) wake();
  }
  function wake() { if (!asked && !document.hidden) asked = requestAnimationFrame(frame); }

  addEventListener('scroll', wake, { passive: true });
  addEventListener('resize', () => { measure(); wake(); });
  measure();
  document.addEventListener('visibilitychange', wake);
  still.addEventListener('change', () => { windButton.hidden = still.matches; wake(); });
  setInterval(() => { if (still.matches) wake(); }, 1000);
  canvas.addEventListener('webglcontextlost', () => document.body.classList.remove('on'));
  if (document.fonts) Promise.all(['500', '600'].map((v) => document.fonts.load(`${v} 40px "Funnel Display"`))).then(() => { repaint.forEach((f) => f()); measure(); wake(); }).catch(() => {});
  wake();
})();
