// The 3D game console on every page. Each element with data-cart="..." is one step of the page,
// and scrolling to it puts that cartridge in the console. The cartridges are listed in CARTS.
// No library: the shapes are made here, and drawn with WebGL.
(() => {
  const canvas = document.getElementById('stage');
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false });
  if (!gl) return; // the page still works as plain text

  const now = () => performance.now() / 1000;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const TAU = Math.PI * 2;
  const { sin, cos, min, max, abs, exp } = Math;
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (x) => min(1, max(0, x));
  const smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
  const mixAll = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));

  const css = getComputedStyle(document.documentElement);
  const hex = (name) => css.getPropertyValue(name).trim();
  const plain = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const linear = (h) => plain(h).map((v) => v ** 2.2);
  const INK = hex('--ink'), BG = hex('--bg'), DIM = hex('--dim');
  const FONT = '"Funnel Display","Funnel Sans",system-ui,sans-serif';

  /* ---------- the cartridges ---------- */

  const load = (src) => { const img = new Image(); img.src = src; img.onload = () => refresh(); return img; };
  const art = {
    candy: () => load('assets/img/black-candy-logo.webp'),
    float: () => load('assets/img/make-me-float-icon.webp'),
    tas: () => load('assets/img/tas-app-icon.svg'),
    hexa: () => load('assets/img/hexapress-icon.webp'),
    clock: () => load('assets/img/clock-repair-shop-icon.webp'),
    nomadic: () => load('assets/img/mr-nomadic-logo.svg'),
    unreal: () => load('assets/img/unreal-logo.svg'),
    unity: () => load('assets/img/unity-logo.svg'),
    godot: () => load('assets/img/godot-logo.svg'),
  };
  const shots = {
    float: () => load('assets/img/make-me-float.webp'),
    tas: () => load('assets/img/tas-pos-screen.webp'),
    office: () => load('assets/img/tas-office.webp'),
    site: () => load('assets/img/tas-site.webp'),
    hexa: () => load('assets/img/hexapress.webp'),
    mobile: () => load('assets/img/tas-mobile.webp'),
    clock: () => load('assets/img/clock-repair-shop.webp'),
    nomadic: () => load('assets/img/mr-nomadic-site.webp'),
  };
  const HELLO = ['Сайн уу', 'Hello', 'こんにちは'];
  const [MMF, TAS, HEX, NOM, CLK] = ['--mmf', '--tas', '--hex', '--nom', '--clk'].map(hex);
  const BRIGHT = [MMF, HEX, TAS, NOM, CLK];

  // img: picture on the label. shot: picture on the screen. text: words, when there is no picture.
  // logos: three square pictures. logo: the picture is a wide logo, shown whole. tag: small word on the label. note: small line on the screen. home: its place on the home page.
  const CARTS = {
    name: { color: HEX },
    'black-candy': { color: INK, img: 'candy', logo: true, back: '#231f20', home: 'black-candy' },
    float: { color: MMF, img: 'float', shot: 'float', home: 'noodel-games' },
    tas: { color: TAS, img: 'tas', shot: 'tas', home: 'tas-pos' },
    hexa: { color: HEX, img: 'hexa', shot: 'hexa', back: '#f4ecd8', home: 'hexapress' },
    clock: { color: CLK, img: 'clock', shot: 'clock', home: 'clock-repair-shop' },
    nomadic: { color: NOM, img: 'nomadic', shot: 'nomadic', whole: true, back: '#1b2125', home: 'mr-nomadic' },
    engines: { color: DIM, text: ['Unreal', 'Unity', 'Godot'], logos: ['unreal', 'unity', 'godot'], back: '#f1f1f1', home: 'tools' },
    languages: { color: MMF, text: HELLO, one: true, many: true, home: 'languages' },
    play: { color: HEX, text: ['play'], game: true, home: 'contact' },
    office: { color: TAS, img: 'tas', tag: 'office', shot: 'office' },
    'tas-site': { color: TAS, img: 'tas', tag: 'website', shot: 'site' },
    'tas-mobile': { color: TAS, img: 'tas', tag: 'mobile', shot: 'mobile' },
    'tas-admin': { color: TAS, img: 'tas', tag: 'admin', note: 'admin panel' },
    steam: { color: NOM, text: ['Steam', '+ LAN'], note: 'multiplayer template' },
    core: { color: CLK, text: ['Mobile', 'Core'], note: 'template' },
    bannerfall: { color: HEX, text: ['Bannerfall'], note: 'prototype' },
    'last-line': { color: DIM, text: ['Last', 'Line'], note: 'cancelled' },
    subscrub: { color: DIM, text: ['SubScrub'], note: 'cancelled' },
    chainfall: { color: DIM, text: ['Chainfall', 'Heroes'], note: 'cancelled' },
    kana: { color: DIM, text: ['The Kana', 'Post'], note: 'cancelled' },
    bug: { color: CLK, text: ['bugs'] },
    privacy: { color: NOM, text: ['privacy'] },
    terms: { color: TAS, text: ['terms'] },
    copyright: { color: MMF, text: ['copyright'] },
  };

  const spotsOnPage = [...document.querySelectorAll('[data-cart]')];
  const steps = spotsOnPage.map((el) => CARTS[el.dataset.cart]);
  if (!steps.length || steps.includes(undefined)) return;
  // What kind of thing each step is (data-state). It changes how the console looks: see "how each state looks".
  const states = spotsOnPage.map((el) => el.dataset.state || '');
  const END = steps.length - 1;
  const page = document.body.classList;
  const LIST = page.contains('list'), READ = page.contains('read');

  // The cartridges behind the console: those of the home page and of this page. The work page has enough of its own.
  steps.forEach((c, i) => { c.step = i; });
  const homeCarts = Object.values(CARTS).filter((c) => c.home);
  const carts = steps.filter((c) => c !== CARTS.name);
  const fan = carts.length > 9 ? carts : [...homeCarts, ...carts.filter((c) => !c.home)];
  for (const c of new Set([...fan, ...steps])) {
    if (c.img) c.img = art[c.img] = typeof art[c.img] === 'function' ? art[c.img]() : art[c.img];
    if (c.logos) c.logos = c.logos.map((k) => art[k]());
    if (c.shot && c.step !== undefined) c.shot = shots[c.shot]();
  }
  if (steps.includes(CARTS.play) && typeof art.float === 'function') art.float = art.float();

  /* ---------- shapes ---------- */

  // A block with round corners and soft edges, as a flat list: x y z, then the way it faces.
  function block(w, h, r, z0, z1, soft, x = 0, y = 0, steps = 10, open = '', soft0 = soft) {
    const out = [], edge = [];
    for (let c = 0; c < 4; c++) {
      for (let i = 0; i <= steps; i++) {
        const a = (c + i / steps) * TAU / 4;
        edge.push([cos(a), sin(a), (c === 0 || c === 3 ? 1 : -1) * (w / 2 - r), (c < 2 ? 1 : -1) * (h / 2 - r)]);
      }
    }
    const levels = [];
    for (let i = 0; i <= 4; i++) { const a = i / 4 * TAU / 4; levels.push([soft * (1 - sin(a)), z1 - soft * (1 - cos(a)), sin(a), cos(a)]); }
    for (let i = 4; i >= 0; i--) { const a = i / 4 * TAU / 4; levels.push([soft0 * (1 - sin(a)), z0 + soft0 * (1 - cos(a)), sin(a), -cos(a)]); }
    const at = ([c, s, px, py], [d, z, nr, nz]) => [x + px + c * (r - d), y + py + s * (r - d), z, c * nr, s * nr, nz];
    edge.forEach((e, i) => {
      const f = edge[(i + 1) % edge.length];
      for (let l = 0; l < levels.length - 1; l++) {
        const a = at(e, levels[l]), b = at(e, levels[l + 1]), c = at(f, levels[l + 1]), d = at(f, levels[l]);
        out.push(...a, ...b, ...c, ...a, ...c, ...d);
      }
      if (!open.includes('front')) out.push(x, y, z1, 0, 0, 1, ...at(e, levels[0]), ...at(f, levels[0]));
      if (!open.includes('back')) out.push(x, y, z0, 0, 0, -1, ...at(e, levels[9]), ...at(f, levels[9]));
    });
    return out;
  }
  const round = (r, z0, z1, soft, x, y) => block(r * 2, r * 2, r, z0, z1, soft, x, y, 14);

  // A flat ring, 1 wide from the middle
  const ring = (thin) => {
    const out = [], N = 72, at = (i, r) => [cos(i / N * TAU) * r, sin(i / N * TAU) * r, 0, 0, 0, 1];
    for (let i = 0; i < N; i++) out.push(...at(i, 1), ...at(i + 1, 1), ...at(i + 1, 1 - thin), ...at(i, 1), ...at(i + 1, 1 - thin), ...at(i, 1 - thin));
    return out;
  };

  // How far a point is outside a box with round corners (less than 0 is inside)
  const outside = (x, y, w, h, r) => {
    const a = abs(x) - w / 2 + r, b = abs(y) - h / 2 + r;
    return min(max(a, b), 0) + Math.hypot(max(a, 0), max(b, 0)) - r;
  };

  // The front of the console: one smooth sheet, with hollows for the parts that sit in it.
  function sheet(w, h, r, z, hollow) {
    const N = 0.032, nx = Math.ceil(w / N), ny = Math.ceil(h / N), out = [], grid = [];
    const e = 0.012;
    for (let j = 0; j <= ny; j++) {
      for (let i = 0; i <= nx; i++) {
        let x = (i / nx - 0.5) * w, y = (j / ny - 0.5) * h;
        // corners of the grid move in to the round edge
        const d = outside(x, y, w, h, r);
        if (d > 0) {
          const cx = Math.sign(x) * (w / 2 - r), cy = Math.sign(y) * (h / 2 - r), k = r / Math.hypot(x - cx, y - cy);
          x = cx + (x - cx) * k; y = cy + (y - cy) * k;
        }
        const gx = (hollow(x + e, y) - hollow(x - e, y)) / e / 2, gy = (hollow(x, y + e) - hollow(x, y - e)) / e / 2, k = Math.hypot(gx, gy, 1);
        grid.push([x, y, z - hollow(x, y), gx / k, gy / k, 1 / k]);
      }
    }
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const a = j * (nx + 1) + i, b = a + nx + 1;
        for (const q of [a, a + 1, b + 1, a, b + 1, b]) for (const v of grid[q]) out.push(v);
      }
    }
    return out;
  }

  /* ---------- drawing ---------- */

  const HEAD = '#version 300 es\nprecision highp float; precision highp sampler2DShadow; precision highp int;\n';
  const VERT = `${HEAD}
  layout(location=0) in vec3 p; layout(location=1) in vec3 n;
  uniform mat4 uVP, uM, uL; out vec3 vN, vW, vP, vn; out vec4 vS;
  void main(){ vec4 w=uM*vec4(p,1.); vW=w.xyz; vP=p; vn=n; vN=mat3(uM)*n; vS=uL*w; gl_Position=uVP*w; }`;
  const FRAG = `${HEAD}
  in vec3 vN, vW, vP, vn; in vec4 vS; out vec4 o;
  uniform vec3 uEye, uCol, uTint, uScreen; uniform float uRough, uFloor, uGlow, uAlpha; uniform vec4 uBox; uniform bool uMirror, uLit;
  uniform sampler2D uTex; uniform sampler2DShadow uShadow;
  const vec3 SUN = normalize(vec3(-.45,.8,.75));
  float lamp(vec3 d, vec3 c, vec2 size, float soft){
    vec3 u=normalize(cross(vec3(0,1,0),c)), v=cross(c,u); float k=dot(d,c);
    vec2 q=abs(vec2(dot(d,u),dot(d,v)))/max(k,.001), s=smoothstep(size+soft,size-soft*.6,q);
    return k>0.?s.x*s.y:0.;
  }
  // a dark studio: white lamps in front, and the colour of the cartridge from behind
  vec3 room(vec3 d, float r){
    vec3 a = vec3(.035+.12*smoothstep(-.4,1.,d.y));
    a += vec3(2.6)*lamp(d,normalize(vec3(-.5,.8,.55)),vec2(.7,.22),.05+r);
    a += vec3(.9)*lamp(d,normalize(vec3(-.95,.1,.35)),vec2(.1,.8),.05+r);
    a += uTint*3.2*lamp(d,normalize(vec3(.95,.25,-.1)),vec2(.35,.9),.1+r);
    a += uTint*2.2*lamp(d,normalize(vec3(-.8,.2,-.6)),vec2(.4,.9),.1+r);
    a += uTint*.8*smoothstep(-.1,-1.,d.y);
    return a;
  }
  void main(){
    vec3 N=normalize(vN), V=normalize(uEye-vW), l=normalize(vn), base=uCol; vec4 t=vec4(0);
    if (dot(N,V)<-.15) N=-N; // the inside of an open shell
    if (uBox.z>0. && l.z>.9) {
      t=texture(uTex,vec2(.5)+vec2(vP.x-uBox.x,uBox.y-vP.y)/uBox.zw*.5);
      if (!uLit) base=mix(base,pow(t.rgb,vec3(2.2)),t.a);
    }
    vec3 s=vS.xyz*.5+.5; float sh=0., bias=.0012+.003*(1.-max(dot(N,SUN),0.));
    for(int x=0;x<3;x++) for(int y=0;y<3;y++) sh+=texture(uShadow,vec3(s.xy+(vec2(x,y)-1.)*.0011,s.z-bias))/9.;
    float fr=pow(1.-max(dot(N,V),0.),4.);
    vec3 c=base*(.20+.12*N.y+1.05*max(dot(N,SUN),0.)*sh);
    c+=base*uTint*.55*max(dot(N,normalize(vec3(.7,.1,-.35))),0.);
    vec3 q=uScreen-vW; float far=dot(q,q);
    c+=(base+.03)*uTint*uGlow*.7*max(dot(N,normalize(q)),0.)*3./(1.+far);
    c+=room(reflect(-V,N),uRough)*(.045+.6*fr)*(1.-uRough*.6);
    c=c*(2.51*c+.03)/(c*(2.43*c+.59)+.14);
    vec3 seen=pow(c,vec3(1./2.2));
    if (uLit && l.z>.9) {
      // thin dark lines between the dots, softer when seen from far away
      vec2 q=(vec2(vP.x,vP.y)-uBox.xy+uBox.zw)/uBox.zw*vec2(120.,80.), e=abs(fract(q)-.5)*2.;
      float far=clamp(fwidth(q.x)*1.6,0.,1.), line=mix(1.-.30*smoothstep(.55,.95,max(e.x,e.y)),.9,far);
      seen=t.rgb*uGlow*line + seen*.6;
    }
    o=vec4(seen, (uMirror ? .34*smoothstep(uFloor-2.1,uFloor,vW.y) : 1.)*(uAlpha+(1.-uAlpha)*min(1.,uAlpha*4.)*fr));
  }`;

  // The coloured light on the wall behind
  const WALL_V = `${HEAD} out vec2 q; void main(){ q=vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.; gl_Position=vec4(q,0.,1.); }`;
  const WALL_F = `${HEAD} in vec2 q; out vec4 o; uniform vec3 uBack, uTint; uniform vec2 uMid; uniform vec2 uWide;
  void main(){ vec2 d=(q-uMid)/uWide; float g=exp(-dot(d,d)*2.2), line=smoothstep(.0,.25,-(q.y-uMid.y)/uWide.y-.62);
    vec3 c=uBack+uTint*(g*.46*(1.-line*.75));
    float n=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);
    o=vec4(c+(n-.5)/160.,1.); }`;
  const SHADOW = `${HEAD} layout(location=0) in vec3 p; uniform mat4 uL,uM; void main(){ gl_Position=uL*uM*vec4(p,1.); }`;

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
  let solid, wall, shade;
  try {
    solid = program(VERT, FRAG);
    wall = program(WALL_V, WALL_F);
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

  // A picture for a flat face. It is drawn again once fonts and images are in.
  const repaint = [];
  function picture(w, h, draw) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d'), tex = gl.createTexture();
    const paint = () => {
      g.clearRect(0, 0, w, h);
      g.save(); draw(g, w, h); g.restore();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); } catch { return; }
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const sharp = gl.getExtension('EXT_texture_filter_anisotropic');
      if (sharp) gl.texParameteri(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    };
    paint();
    repaint.push(paint);
    return { tex, paint };
  }
  const refresh = () => { repaint.forEach((f) => f()); shown = ''; wake(); };
  const ready = (img) => img.complete && img.naturalWidth;
  // A wide logo in the middle, `part` of the full width
  const logo = (g, img, w, h, part) => {
    if (!ready(img)) return;
    const high = w * part * img.naturalHeight / img.naturalWidth;
    g.drawImage(img, w * (1 - part) / 2, (h - high) / 2, w * part, high);
  };
  // Lines of text in the middle of x, y. With `room`, long words get smaller to fit.
  const lines = (g, list, x, y, size, gap, color, room = 0) => {
    g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.font = `700 ${size}px ${FONT}`;
    const widest = max(...list.map((t) => g.measureText(t).width));
    if (room && widest > room) { gap *= room / widest; size *= room / widest; g.font = `700 ${size}px ${FONT}`; }
    list.forEach((t, i) => {
      g.fillStyle = Array.isArray(color) ? color[i % color.length] : color;
      g.fillText(t, x, y + (i - (list.length - 1) / 2) * gap + size * 0.35);
    });
  };

  /* ---------- the console ---------- */

  // A piece is one shape. `box` is where its picture goes: middle x, middle y, half width, half height.
  const piece = (shape, col, o = {}) => ({ ...upload(shape), col, rough: 0.12, ...o });
  const SHELL = linear('#cdc4b0'), GREY = linear('#8f9095'), BLACK = [0.008, 0.008, 0.01], KEY = linear('#2b2d32');
  // All sizes are in the same unit. The body is 5.4 wide and 7.6 high.
  const W = 5.4, H = 7.6, CORNER = 0.62, DEEP = 0.62, SOFT = 0.3, TOP = H / 2;
  const GLASS = [4.62, 3.42], GLASS_Y = 1.6, VIEW = [4.02, 2.68], VIEW_Y = 1.78;
  const PAD = [-1.42, -1.5], A = [1.78, -1.22], B = [0.96, -1.72], PILLS = [[-1.8, -2.88], [-1.04, -2.88]];
  const STRIPES = ['--mmf', '--hex', '--tas', '--nom'];

  // Hollows in the front: flat floor, smooth wall
  const dip = (d, wall, deep) => deep * (1 - smooth(-wall, 0, d));
  const hollow = (x, y) => max(
    dip(outside(x, y - GLASS_Y, GLASS[0] + 0.1, GLASS[1] + 0.1, 0.27), 0.05, 0.05),
    dip(Math.hypot(x - PAD[0], y - PAD[1]) - 0.8, 0.26, 0.11),
    dip(Math.hypot(x - A[0], y - A[1]) - 0.4, 0.1, 0.09),
    dip(Math.hypot(x - B[0], y - B[1]) - 0.4, 0.1, 0.09),
    ...PILLS.map(([px, py]) => dip(outside(x - px, y - py, 0.58, 0.24, 0.12), 0.06, 0.05)),
  );

  const UNIT = 4, COLS = 60, ROWS = 40; // a small, old kind of screen: 240 by 160 dots
  const viewShape = block(...VIEW, 0.08, DEEP - 0.05, DEEP - 0.006, 0.002, 0, VIEW_Y), viewBox = [0, VIEW_Y, VIEW[0] / 2, VIEW[1] / 2];
  let word = 0;

  const letter = (t, color) => picture(128, 128, (g, w, h) => { lines(g, [t], w / 2, h / 2, 84, 0, color); }).tex;
  const glassPrint = picture(1024, 758, (g, w) => lines(g, ['rudensama'], w / 2, 708, 40, 0, DIM)).tex;
  const padPrint = picture(256, 256, (g) => {
    g.translate(128, 128); g.fillStyle = '#7d8088';
    for (let i = 0; i < 4; i++) { g.rotate(TAU / 4); g.beginPath(); g.moveTo(0, -108); g.lineTo(13, -88); g.lineTo(-13, -88); g.fill(); }
  }).tex;
  // the speaker: small holes in a round pattern
  const holes = [];
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
    const x = (i + j / 2) * 0.2, y = j * 0.173;
    if (Math.hypot(x, y) < 0.55) holes.push(...round(0.052, DEEP - 0.02, DEEP + 0.002, 0.001, 1.4 + x, -2.78 + y));
  }

  // a small ridged wheel that sticks out of the right side
  const wheelShape = [];
  for (let i = 0; i < 9; i++) wheelShape.push(...block(0.16, 0.035, 0.012, -0.13, 0.13, 0.01, W / 2 + 0.01, 1.1 + (i - 4) * 0.06, 3));

  // `far` is how far a part moves out when the console is taken apart. `part` says who paints it.
  const back = piece(block(W, H, CORNER, -DEEP, 0, 0.004, 0, 0, 20, 'front', SOFT), SHELL, { rough: 0.3, part: 'shell', far: -1.5 });
  const front = piece([...block(W, H, CORNER, 0, DEEP, SOFT, 0, 0, 20, 'front back', 0.004), ...sheet(W - SOFT * 2 + 0.02, H - SOFT * 2 + 0.02, CORNER - SOFT + 0.01, DEEP, hollow)], SHELL, { rough: 0.3, part: 'shell', far: 1.2 });
  const base = [
    // the line where the two halves of the shell meet
    piece(block(W + 0.008, H + 0.008, CORNER + 0.004, -0.016, 0.016, 0.002, 0, 0, 20, 'front back'), BLACK, { rough: 0.6, far: -1.5 }),
    ...STRIPES.map((c, i) => piece(block(W - SOFT * 2, 0.0752, 0.003, DEEP - 0.02, DEEP + 0.008, 0.002, 0, -0.27 - i * 0.075, 2), linear(hex(c)), { rough: 0.3, part: 'paint', far: 1.2 })),
    // a wheel on the side
    piece(wheelShape, KEY, { rough: 0.3 }),
    piece(block(2.0, 0.5, 0.1, 0, 0.1, 0.02), BLACK, { slot: true, rough: 0.6 }),
    piece(block(...GLASS, 0.22, DEEP - 0.08, DEEP - 0.01, 0.03, 0, GLASS_Y), BLACK, { rough: 0.02, far: 1.95, tex: glassPrint, box: [0, GLASS_Y, GLASS[0] / 2, GLASS[1] / 2] }),
    piece(holes, BLACK, { rough: 0.8, far: 1.2 }),
    piece(PILLS.flatMap(([x, y]) => block(0.46, 0.14, 0.07, DEEP - 0.08, DEEP + 0.025, 0.03, x, y)), GREY, { rough: 0.25, far: 2.2 }),
    // the back: four screws
    piece([[-2, 3], [2, 3], [-2, -3], [2, -3]].flatMap(([x, y]) => round(0.12, -DEEP - 0.006, -DEEP + 0.05, 0.005, x, y)), KEY, { rough: 0.1, far: -2.3 }),
  ];

  // What is inside: a board with chips. You see it when the shell is open or clear.
  const boardPrint = picture(768, 1088, (g, w, h) => {
    g.strokeStyle = '#4fae86'; g.lineWidth = 5; g.lineJoin = 'round';
    for (let i = 0; i < 9; i++) { // lines from the slot to the big chip, and from there down to the buttons
      const x = 250 + i * 33;
      g.beginPath(); g.moveTo(x, 40); g.lineTo(x, 130 + abs(i - 4) * 16); g.lineTo(300 + i * 21, 220 + abs(i - 4) * 10); g.lineTo(300 + i * 21, 330); g.stroke();
      const to = i < 5 ? 90 + i * 34 : 480 + (i - 5) * 52;
      g.beginPath(); g.moveTo(300 + i * 21, 500); g.lineTo(300 + i * 21, 590 + abs(i - 4) * 14); g.lineTo(to, 740 + abs(i - 4) * 12); g.lineTo(to, 960); g.stroke();
    }
    g.fillStyle = '#e2b659';
    for (let i = 0; i < 9; i++) { g.fillRect(238 + i * 33, 14, 24, 44); g.beginPath(); g.arc(i < 5 ? 90 + i * 34 : 480 + (i - 5) * 52, 966, 11, 0, TAU); g.fill(); }
  }).tex;
  const inside = [
    piece(block(4.8, 6.8, 0.4, -0.05, 0.03, 0.01), linear('#17684a'), { rough: 0.35, tex: boardPrint, box: [0, 0, 2.4, 3.4] }),
    piece([...block(1.5, 1.3, 0.06, 0.03, 0.24, 0.02, 0, 0.85), ...block(0.9, 1.5, 0.05, 0.03, 0.17, 0.02, -1.65, 0.6), ...block(0.9, 0.7, 0.05, 0.03, 0.17, 0.02, 1.65, 1.3)], KEY, { rough: 0.25 }),
    piece([...round(0.27, 0.03, 0.42, 0.04, 1.4, 0.2), ...round(0.2, 0.03, 0.36, 0.04, 1.95, 0.1), ...round(0.62, -0.02, 0.14, 0.04, 1.4, -2.55), ...block(0.7, 0.26, 0.12, 0.03, 0.22, 0.06, -0.2, -2.7)], linear('#b9bcc4'), { rough: 0.08 }),
    piece([0, 1, 2].flatMap((i) => block(0.2, 0.36, 0.05, 0.03, 0.17, 0.03, -2 + i * 0.32, -0.75)), linear(hex('--mmf')), { rough: 0.2 }),
  ];

  const cross = [...block(0.4, 1.2, 0.07, DEEP - 0.12, DEEP + 0.13, 0.05), ...block(1.2, 0.4, 0.07, DEEP - 0.12, DEEP + 0.13, 0.05)];
  const pad = piece(cross, KEY, { rough: 0.25, tex: padPrint, box: [0, 0, 0.6, 0.6] });
  const cap = round(0.3, DEEP - 0.1, DEEP + 0.15, 0.11);
  const knobA = piece(cap, linear(hex('--hex')), { rough: 0.1, tex: letter('A', '#8d2650'), box: [0, 0, 0.17, 0.17] });
  const knobB = piece(cap, linear(hex('--mmf')), { rough: 0.1, tex: letter('B', '#7d5a00'), box: [0, 0, 0.17, 0.17] });
  const lampOn = piece(round(0.035, DEEP - 0.04, DEEP - 0.004, 0.003, 0, 0), [1, 1, 1], { lamp: true });

  /* ---------- how each state looks ---------- */

  // released: on a round stand, painted in its own colour
  // progress: taken apart, parts in the air
  // open: a clear shell
  // cancelled: grey, on its side, broken, a button fell off
  // job: hangs on a strap like a work pass
  // tools: three small consoles
  // languages: speech bubbles
  // contact: an antenna that sends a signal
  // bug: the parts are not in their place
  // privacy: shows its back. terms: prints a paper. copyright: has a seal
  const has = (name) => states.includes(name);
  const GREYED = linear('#5b5d62'), PALE = linear('#e6e3dc'), DARK = linear('#34363d'), STEEL = linear('#b9bcc4');
  const shellOf = (i) => {
    const s = states[i], c = linear(steps[i].color);
    if (s === 'released') return mixAll(SHELL, c, 0.85);
    if (s === 'cancelled') return GREYED;
    if (s === 'open') return mixAll(PALE, c, 0.6);
    if (s === 'job' || s === 'privacy') return DARK;
    if (s === 'languages') return linear(BRIGHT[word]);
    return s === 'contact' || s === 'progress' ? PALE : SHELL;
  };
  // Where the body stands: x, y, z, then turned around x, y, z, then size
  const poseOf = (i) => {
    const flip = states.slice(0, i).filter((s) => s === 'cancelled').length % 2 ? -1 : 1;
    return {
      released: [0, 0.06, 0, 0, 0, 0, 0.86],
      progress: [0.1, 0.15, -0.6, 0.06, -0.5, 0, 0.84],
      open: [0, 0.1, 0, 0, -0.16, 0, 1],
      cancelled: [flip * 0.35, -1.48, 0, 0, 0.14 + flip * 0.16, flip * Math.PI / 2, 0.92],
      job: [0, 0.15, 0, 0, 0.1, 0, 0.94],
      tools: [0, -0.7, 0.6, 0, 0.2, 0, 0.5],
      languages: [0, -0.1, -0.4, 0, 0.1, 0, 0.88],
      contact: [-0.4, -0.75, 0, 0, 0, 0, 0.8],
      bug: [0, 0, 0, 0, 0, -0.07, 0.95],
      privacy: [0, 0, 0, 0, Math.PI + 0.1, 0, 1],
      terms: [0, -0.85, 0, 0, 0, 0, 0.76],
    }[states[i]] || [0, 0, 0, 0, 0, 0, 1];
  };

  // The screen of each of the three small consoles: a logo and its name. The logos keep their own colours.
  function engine(g, k) {
    const c = CARTS.engines;
    g.imageSmoothingQuality = 'high';
    g.fillStyle = c.back; g.fillRect(0, 0, COLS, ROWS);
    if (ready(c.logos[k])) g.drawImage(c.logos[k], (COLS - 25) / 2, 3, 25, 25);
    lines(g, [c.text[k]], COLS / 2, 33.5, 8, 0, BG);
  }
  const extra = {};
  if (has('released')) {
    extra.stand = piece(round(2.6, 0, 0.42, 0.08), KEY, { rough: 0.15 });
    extra.edge = piece(round(2.625, 0.17, 0.23, 0.01), BLACK, { lamp: true });
  }
  if (has('job')) {
    extra.strap = piece([...block(0.42, 9, 0.02, -0.03, 0.03, 0.01, 0, 4.5, 3)], BLACK, { rough: 0.7, tinted: true });
    extra.clip = piece([...block(0.62, 0.34, 0.08, -0.12, 0.12, 0.05, 0, 0.16), ...block(0.2, 0.4, 0.05, -0.08, 0.08, 0.04, 0, -0.1)], STEEL, { rough: 0.06 });
  }
  if (has('contact')) {
    extra.rod = piece([...block(0.13, 1, 0.06, -0.065, 0.065, 0.05, 0, 0.5), ...block(0.08, 1.9, 0.035, -0.04, 0.04, 0.03, 0, 0.95)], STEEL, { rough: 0.06 });
    extra.tip = piece(round(0.17, -0.17, 0.17, 0.169), BLACK, { lamp: true });
    extra.wave = piece(ring(0.07), BLACK, { rough: 1, wave: true });
  }
  if (has('languages')) {
    extra.bubbles = HELLO.map((t, i) => {
      const tex = picture(640, 256, (g, w, h) => lines(g, [t], w / 2, h / 2, 116, 0, BG, 540)).tex, side = i === 1 ? -1 : 1;
      const tail = [-0.5, -0.5, 0.1, 0, 0, 0.6, 0, -0.5, 0.1, 0, 0, 0.6, -0.62, -0.98, 0.1, 0, 0, 0.6].map((v, k) => k % 6 ? v : v * side);
      return piece([...block(3, 1.2, 0.42, 0, 0.16, 0.05), ...tail], linear(BRIGHT[i]), { rough: 0.25, tex, box: [0, 0, 1.5, 0.6] });
    });
  }
  if (has('tools')) {
    extra.screens = [0, 2].map((k) => {
      const tex = picture(COLS * UNIT, ROWS * UNIT, (g) => { g.scale(UNIT, UNIT); engine(g, k); }).tex;
      return piece(viewShape, BLACK, { rough: 0.03, lit: true, tex, box: viewBox });
    });
  }
  if (has('privacy')) {
    const tex = picture(1024, 512, (g, w, h) => lines(g, ['privacy'], w / 2, h / 2, 200, 0, BG)).tex;
    extra.label = piece(block(3.4, 1.7, 0.16, DEEP - 0.02, DEEP + 0.02, 0.01, 0, 0.9), linear(NOM), { rough: 0.4, tex, box: [0, 0.9, 1.7, 0.85] });
  }
  if (has('terms')) {
    const tex = picture(512, 640, (g, w) => {
      lines(g, ['terms'], w / 2, 90, 84, 0, BG);
      g.fillStyle = '#9a968c';
      for (let i = 0; i < 11; i++) g.fillRect(60, 170 + i * 42, [392, 360, 380, 250, 392, 340, 392, 180, 370, 392, 300][i], 13);
    }).tex;
    extra.paper = piece(block(3.2, 4, 0.03, -0.012, 0.012, 0.004), linear('#f2efe6'), { rough: 0.9, tex, box: [0, 0, 1.6, 2] });
  }
  if (has('copyright')) {
    const tex = picture(512, 512, (g, w, h) => {
      g.strokeStyle = BG; g.lineWidth = 9; g.beginPath(); g.arc(w / 2, h / 2, 205, 0, TAU); g.stroke();
      lines(g, ['©'], w / 2, h / 2, 300, 0, BG);
    }).tex;
    const teeth = [];
    for (let i = 0; i < 24; i++) teeth.push(...round(0.17, 0, 0.14, 0.04, cos(i / 24 * TAU) * 1.08, sin(i / 24 * TAU) * 1.08));
    extra.seal = piece([...round(1.1, 0, 0.2, 0.05), ...teeth], linear(MMF), { rough: 0.12, tex, box: [0, 0, 1.1, 1.1] });
  }

  fan.forEach((c) => {
    const label = picture(512, 512, (g, w, h) => {
      g.beginPath(); g.roundRect(0, 0, w, h, 44); g.clip();
      g.fillStyle = (c.img && c.back) || BG; g.fillRect(0, 0, w, h);
      if (c.logos) {
        g.fillStyle = c.back; g.fillRect(0, 0, w, h);
        c.logos.forEach((m, k) => { if (ready(m)) g.drawImage(m, [156, 40, 272][k], [40, 262, 262][k], 200, 200); });
      } else if (c.logo) logo(g, c.img, w, h, 0.82);
      else if (c.img && c.tag) {
        g.fillStyle = '#2c2358'; g.fillRect(0, 0, w, h);
        if (ready(c.img)) g.drawImage(c.img, 106, 40, 300, 300);
        lines(g, [c.tag], w / 2, 420, 100, 0, INK, 440);
      } else if (c.img) { if (ready(c.img)) g.drawImage(c.img, 0, 0, w, h); }
      else lines(g, c.text, w / 2, h / 2, c.many ? (c.one ? 88 : 116) : 150, c.many ? 136 : 160, c.many ? BRIGHT : c.color, 440);
    }).tex;
    const col = linear(c.color);
    c.pieces = [
      piece([...block(1.72, 2, 0.16, -0.12, 0.12, 0.05), ...[0, 1, 2].flatMap((i) => block(1.0, 0.045, 0.02, 0.1, 0.15, 0.015, 0, 0.92 - i * 0.075))], col, { rough: 0.1 }),
      piece(block(1.46, 1.46, 0.12, 0.1, 0.135, 0.01, 0, -0.08), col, { rough: 0.05, tex: label, box: [0, -0.08, 0.73, 0.73] }),
    ];
  });

  /* ---------- what the screen shows ---------- */

  let current = 0, holding = false;
  const game = { on: false, over: false, y: 18, v: 0, t: 0, score: 0, walls: [] };
  const drawScreen = (g) => {
    const c = steps[current];
    g.scale(UNIT, UNIT);
    g.fillStyle = c.back || '#17181c';
    g.imageSmoothingQuality = 'high';
    g.fillRect(0, 0, COLS, ROWS);
    if (c.game) return drawGame(g);
    if (c.logo) logo(g, c.img, COLS, ROWS, 0.76);
    else if (c.shot) {
      if (!ready(c.shot)) return;
      // fill the screen and cut what is too wide, or show the whole picture
      const k = (c.whole ? min : max)(COLS / c.shot.naturalWidth, ROWS / c.shot.naturalHeight), w = c.shot.naturalWidth * k, h = c.shot.naturalHeight * k;
      g.drawImage(c.shot, (COLS - w) / 2, (ROWS - h) / 2, w, h);
    } else if (c.img && c.note) {
      if (ready(c.img)) g.drawImage(c.img, (COLS - 20) / 2, 5, 20, 20);
      lines(g, [c.note], COLS / 2, 31.5, 6, 0, INK, 52);
    } else if (c.img) {
      if (ready(c.img)) g.drawImage(c.img, (COLS - 32) / 2, (ROWS - 32) / 2, 32, 32);
    } else if (!c.text) {
      // the name, each letter in its own colour
      g.font = `700 10px ${FONT}`; g.textAlign = 'left';
      const name = 'rudensama'; let x = (COLS - g.measureText(name).width) / 2;
      [...name].forEach((ch, k) => { g.fillStyle = BRIGHT[k % 4]; g.fillText(ch, x, 22); x += g.measureText(ch).width; });
    } else if (states[current] === 'tools') engine(g, 1);
    else if (c.one) lines(g, [c.text[word]], COLS / 2, ROWS / 2, word === 2 ? 9 : 12, 0, BRIGHT[word]);
    else {
      lines(g, c.text, COLS / 2, ROWS / 2 - (c.note ? 3.5 : 0), c.many ? 9 : 12, c.many ? 10 : 12, c.many ? BRIGHT : c.color, 50);
      if (c.note) lines(g, [c.note], COLS / 2, 33.5, 4.6, 0, INK, 52);
    }
  };
  // broken glass: lines that run out from one point
  function crack(g) {
    g.strokeStyle = '#e8e8ea'; g.lineWidth = 0.35;
    for (let i = 0; i < 9; i++) {
      let a = i / 9 * TAU + sin(i * 7) * 0.25, x = 41, y = 13;
      g.beginPath(); g.moveTo(x, y);
      for (let k = 1; k < 7; k++) { a += sin(i * 5 + k * 3) * 0.35; x += cos(a) * k * 2.2; y += sin(a) * k * 2.2; g.lineTo(x, y); }
      g.stroke();
    }
    for (const r of [4, 9]) {
      g.beginPath();
      for (let i = 0; i <= 9; i++) { const a = i / 9 * TAU + sin(i % 9 * 7) * 0.25, d = r * (1 + sin(i % 9 * 4) * 0.25); g.lineTo(41 + cos(a) * d, 13 + sin(a) * d); }
      g.stroke();
    }
  }
  // a picture that jumps: bands of it move sideways
  function jumble(g) {
    const n = still.matches ? 3 : Math.floor(now() * 7), copy = document.createElement('canvas');
    copy.width = COLS * UNIT; copy.height = ROWS * UNIT;
    copy.getContext('2d').drawImage(g.canvas, 0, 0);
    for (let i = 0; i < 6; i++) {
      const y = abs(sin(n * 3.1 + i * 9.7)) * 36, high = 2 + abs(sin(n + i * 5)) * 5, by = sin(n * 5.3 + i * 2.9) * 9;
      g.drawImage(copy, 0, y * UNIT, COLS * UNIT, high * UNIT, by, y, COLS, high);
      if (i < 3) { g.fillStyle = BRIGHT[(n + i) % 5]; g.fillRect(abs(sin(n * 2.3 + i * 4)) * 50, y, 7, 1); }
    }
  }
  const screen = picture(COLS * UNIT, ROWS * UNIT, (g) => {
    g.save(); drawScreen(g); g.restore();
    g.scale(UNIT, UNIT);
    if (states[current] === 'cancelled') crack(g);
    if (states[current] === 'bug') jumble(g);
  });
  gl.bindTexture(gl.TEXTURE_2D, screen.tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  const view = piece(viewShape, BLACK, { rough: 0.03, lit: true, tex: screen.tex, box: viewBox });

  let shown = '';
  function show(i, t) {
    current = i;
    word = steps[i].one ? Math.floor(t / 2.2) % HELLO.length : 0;
    const id = `${i}/${word}/${states[i] === 'bug' && !still.matches ? Math.floor(t * 7) : 0}`;
    if (id === shown && !steps[i].game) return;
    shown = id;
    screen.paint();
  }

  /* ---------- the small game: hold to float, let go to fall ---------- */

  function startGame() { Object.assign(game, { on: true, over: false, y: 18, v: 0, t: 0, score: 0, walls: [] }); }
  function playGame(dt) {
    if (!game.on) return;
    game.t += dt;
    game.v = max(-30, min(34, game.v + (holding ? -95 : 70) * dt));
    game.y += game.v * dt;
    const last = game.walls[game.walls.length - 1];
    if (!last || last.x < COLS - 25) game.walls.push({ x: COLS + 2, gap: 5 + Math.random() * 11, color: BRIGHT[game.walls.length % 5], done: false });
    const pace = 17 + min(12, game.score * 0.7);
    for (const w of game.walls) {
      w.x -= pace * dt;
      if (!w.done && w.x + 5 < 12) { w.done = true; game.score++; }
      if (w.x < 19.5 && w.x + 5 > 12.5 && (game.y < w.gap - 0.5 || game.y + 8 > w.gap + 17.5)) game.over = true;
    }
    if (game.y < -1 || game.y > ROWS - 8) game.over = true;
    if (game.over) { game.on = false; hitAt = now(); }
  }
  function drawGame(g) {
    for (const w of game.walls) {
      g.fillStyle = w.color;
      g.beginPath();
      g.roundRect(w.x, -3, 5, w.gap + 3, 1.2);
      g.roundRect(w.x, w.gap + 17, 5, ROWS, 1.2);
      g.fill();
    }
    const y = game.on || game.over ? game.y : 14.5 + (still.matches ? 0 : sin(now() * 2.4) * 2);
    if (ready(art.float)) {
      g.save(); g.beginPath(); g.arc(16, y + 4, 4.5, 0, TAU); g.clip();
      g.drawImage(art.float, 11.5, y - 0.5, 9, 9); g.restore();
    }
    if (game.on || game.over) lines(g, [String(game.score)], COLS - 6, 5.5, 7, 0, INK);
    else lines(g, ['play'], 39, ROWS / 2, 12, 0, hex('--hex'));
  }

  /* ---------- small matrix kit ---------- */

  const mul = (a, b) => {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
  };
  const move = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
  const size = (x, y = x, z = x) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];
  const chain = (...list) => list.reduce(mul);
  const rotX = (a) => [1, 0, 0, 0, 0, cos(a), sin(a), 0, 0, -sin(a), cos(a), 0, 0, 0, 0, 1];
  const rotY = (a) => [cos(a), 0, -sin(a), 0, 0, 1, 0, 0, sin(a), 0, cos(a), 0, 0, 0, 0, 1];
  const rotZ = (a) => [cos(a), sin(a), 0, 0, -sin(a), cos(a), 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

  // The light, looking at the middle of the scene
  const LIGHT = (() => {
    const f = [-0.45, 0.8, 0.75], k = Math.hypot(...f), z = f.map((v) => v / k);
    const xl = Math.hypot(z[2], z[0]), x = [z[2] / xl, 0, -z[0] / xl];
    const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    const R = 6.6, D = 14;
    return new Float32Array([x[0] / R, y[0] / R, -z[0] / D, 0, x[1] / R, y[1] / R, -z[1] / D, 0, x[2] / R, y[2] / R, -z[2] / D, 0, 0, 0, 0, 1]);
  })();

  /* ---------- scroll, drag, press ---------- */

  page.add('on');
  const hint = document.querySelector('.hint'), playButton = document.getElementById('play');
  if (hint) hint.hidden = false;
  if (playButton) playButton.hidden = false;

  const wide = () => innerWidth > 760;
  // On a phone, a list page has the console in the top part of the screen and scrolls under it
  const band = () => canvas.clientHeight;
  const spots = () => {
    const left = document.documentElement.scrollHeight - innerHeight - scrollY;
    return spotsOnPage.map((el, i) => {
      const box = el.getBoundingClientRect();
      let at = box.bottom - innerHeight;
      if (wide()) at = box.top + box.height / 2 - innerHeight / 2;
      else if (LIST) at = box.top + min(box.height / 2, 130) - band() - min(150, (innerHeight - band()) * 0.36);
      return i === END ? min(at, left) : at; // the last one is always reached
    });
  };
  // Which section is on screen, as a number with a fraction
  const where = () => {
    if (END === 0 || scrollY < 2) return 0;
    const at = spots();
    let i = 0;
    while (i < END && at[i + 1] <= 1) i++;
    if (i === END) return i;
    const start = i === 0 ? min(at[0], -scrollY) : at[i];
    return i + smooth(0.15, 0.85, -start / max(1, at[i + 1] - start));
  };
  const goTo = (i, jump) => {
    i = max(0, min(END, i));
    scrollTo({ top: i === 0 ? 0 : scrollY + spots()[i], behavior: jump || still.matches ? 'instant' : 'smooth' });
  };

  const turnBy = { x: 0, y: 0 }, lean = { x: 0, y: 0, tx: 0, ty: 0 };
  const press = { a: 0, b: 0, left: 0, right: 0 };
  let drag = null, down = '';

  // The things you can press, nearest first, as four corners on screen
  let targets = [];
  const hit = (x, y) => targets.find(({ q }) => {
    let side = 0;
    for (let i = 0; i < 4; i++) {
      const [a, b] = [q[i], q[(i + 1) % 4]], s = Math.sign((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]));
      if (side && s !== side) return false;
      side = s;
    }
    return true;
  });
  const playing = () => { const at = where(), i = Math.round(at); return !!steps[i].game && abs(at - i) < 0.05; };
  const hold = (on) => {
    if (on && !game.on && now() - hitAt > (game.over ? 0.5 : 0)) startGame();
    holding = on; wake();
  };

  canvas.addEventListener('pointerdown', (e) => {
    const t = hit(e.clientX, e.clientY);
    down = t ? t.id : '';
    if ((down === 'a' || down === 'screen') && playing()) { hold(true); press.a = 1; canvas.setPointerCapture(e.pointerId); return; }
    if (down in press) press[down] = 1;
    drag = { x: e.clientX, y: e.clientY, far: 0 };
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add('drag');
    wake();
  });
  canvas.addEventListener('pointermove', (e) => {
    const mouse = e.pointerType === 'mouse';
    lean.tx = mouse ? e.clientX / innerWidth - 0.5 : 0;
    lean.ty = mouse ? e.clientY / innerHeight - 0.5 : 0;
    const t = hit(e.clientX, e.clientY);
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.far += abs(dx) + abs(dy);
      turnBy.x += dx * 0.008; turnBy.y = max(-0.5, min(0.9, turnBy.y + dy * 0.006));
      drag.x = e.clientX; drag.y = e.clientY;
    } else canvas.classList.toggle('part', !!t && (t.id !== 'screen' || playing()));
    wake();
  });
  const drop = (e) => {
    if (drag && drag.far < 6 && e.type === 'pointerup' && down) {
      if (down === 'left' || down === 'b') goTo(Math.round(where()) - 1);
      else if (down === 'right' || down === 'a') goTo(Math.round(where()) + 1);
      else if (down.startsWith('cart')) {
        const c = fan[+down.slice(4)];
        if (c.step !== undefined) goTo(c.step);
        else location.href = 'index.html#' + c.home;
      }
    }
    drag = null; down = ''; holding = false;
    for (const k in press) press[k] = 0;
    canvas.classList.remove('drag');
    wake();
  };
  canvas.addEventListener('pointerup', drop);
  canvas.addEventListener('pointercancel', drop);

  const button = (on) => (e) => {
    if (e.type.startsWith('key')) {
      if (e.key !== ' ' && e.key !== 'Enter') return;
      e.preventDefault();
      if (e.repeat) return;
    }
    if (on || holding) { hold(on); press.a = on ? 1 : 0; }
  };
  if (playButton) for (const t of ['pointerdown', 'keydown']) playButton.addEventListener(t, button(true));
  if (playButton) for (const t of ['pointerup', 'pointercancel', 'pointerleave', 'keyup', 'blur']) playButton.addEventListener(t, button(false));
  playButton?.addEventListener('contextmenu', (e) => e.preventDefault());

  /* ---------- each frame ---------- */

  const TAN = Math.tan(0.26), FLOOR = -4.72;
  const between = (list, s) => { if (list.length < 2) return list[0]; const i = min(list.length - 2, Math.floor(s)); return lerp(list[i], list[i + 1], s - i); };
  const tints = steps.map((c) => linear(c.color));
  let step = where(), before = 0, asked = 0, hitAt = -9, seated = -1, born = 0, boxes = [];
  const measure = () => { boxes = spotsOnPage.map((s) => s.firstElementChild.offsetHeight + 12); };
  measure();

  // On a phone the console fits between the menu and the text box of each step
  const phoneSpace = (w, h) => {
    const top = LIST ? 56 : 66, bottom = LIST ? h - 14 : innerHeight - between(boxes, step), room = max(120, bottom - top);
    return { x: 0, y: 1 - (top + room / 2) / h * 2, w, h: LIST ? room : min(room, h * 0.5) };
  };

  // Where a cartridge is: 0 waits in the fan, 0.5 hangs over the console, 1 is in the slot
  function cartPlace(i, q, world, home, loose) {
    const n = fan.length, a = -(i - (n - 1) / 2) * min(0.216, 1.73 / (n - 1)), r = 4.75;
    const rest = [-sin(a) * r, -1.42 + cos(a) * r, -0.75 - (n - i) * min(0.17, 1.9 / n), a];
    const above = [0, TOP + 0.5, 0, 0], slot = [0, TOP - 0.75 + 0.42, 0, 0];
    const p = q < 0.55 ? mixAll(rest, above, smooth(0, 0.55, q)) : mixAll(above, slot, smooth(0.55, 1, q) ** 1.6);
    if (q < 0.55) p[1] += sin(smooth(0, 0.55, q) * Math.PI) * 0.7;
    const M = mul(move(p[0], p[1], p[2]), rotZ(p[3])), k = smooth(0, 0.55, q);
    if (k === 0) return mul(world, M);
    const there = chain(home, move(loose * 0.1, loose * 0.4, 0), M, rotZ(loose * -0.13));
    return k === 1 ? there : mixAll(mul(world, M), there, k);
  }

  function frame(ms) {
    asked = 0;
    if (!canvas.clientWidth) return; // hidden on a phone
    const t = ms / 1000, past = min(0.25, t - before || 0.016), dt = min(0.04, past), calm = still.matches;
    before = t;
    born = born || t;

    const goal = where();
    step = calm ? goal : lerp(step, goal, 1 - exp(-past * 6));
    if (abs(step - goal) < 0.001) step = goal;
    if (!drag) { const k = exp(-dt * 2.4); turnBy.x *= k; turnBy.y *= k; }
    const ease = calm ? 0 : dt * 4;
    lean.x += (lean.tx - lean.x) * ease; lean.y += (lean.ty - lean.y) * ease;

    // Between two steps the screen goes dark, and one cartridge takes the place of the other
    const i = max(0, min(END - 1, Math.floor(step))), f = step - i, j = min(END, i + 1);
    const start = calm ? 1 : smooth(0.2, 0.9, t - born);
    let power = start * (1 - smooth(0.04, 0.26, f) * (1 - smooth(0.8, 0.97, f)));
    const inSlot = f < 0.06 ? i : f > 0.94 ? j : -1;
    if (inSlot !== seated) { if (inSlot > 0 && seated === -1) hitAt = t; seated = inSlot; }
    if ((game.on || game.over) && !steps[Math.round(step)].game) Object.assign(game, { on: false, over: false, walls: [] });
    playGame(dt);
    show(f < 0.5 ? i : j, t);
    const change = smooth(0.2, 0.8, f), tint = mixAll(tints[i], tints[j], smooth(0.3, 0.7, f));
    // how much of each state you see now, from 0 to 1
    const much = (name) => (states[i] === name ? 1 - change : 0) + (states[j] === name && j !== i ? change : 0);
    const kick = calm ? 0 : exp(-(t - hitAt) * 7) * sin((t - hitAt) * 26) * 0.05;

    const w = canvas.clientWidth, h = canvas.clientHeight, dpr = min(devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }

    // The free part of the screen: right side when wide, above the text on a phone
    const span = min(w, 1320);
    const free = wide() ? { x: (w + span * (READ ? 0.52 : 0.40)) / 2 / w * 2 - 1, y: END ? 0.07 * smooth(END - 1, END, step) : 0, w: span * (READ ? 0.44 : 0.58), h: h * 0.84 } : phoneSpace(w, h);
    const close = smooth(0, 1, step) * (wide() ? 0.35 : 0.2);
    const dist = max((4.5 - close) / (TAN * free.w / h), (5.0 - close * 0.6) / (TAN * free.h / h));

    const tilt = 0.17;
    const near = max(1, dist - 9), farZ = dist + 14, sx = h / w / TAN, sy = 1 / TAN;
    const P = [sx, 0, 0, 0, 0, sy, 0, 0, -free.x, -free.y, -(farZ + near) / (farZ - near), -1, 0, 0, -2 * farZ * near / (farZ - near), 0];
    const VP = mul(P, mul(move(0, 0, -dist), mul(rotX(tilt), move(0, 0.05, 0))));
    const eye = [0, sin(tilt) * dist - 0.05, cos(tilt) * dist];

    const quiet = calm || READ;
    const sway = quiet ? 0 : sin(t * 0.7) * 0.03;
    const yaw = lerp(-0.42, sin(step * 1.9) * 0.16 - 0.24, smooth(0, 1, step)) + sway + turnBy.x + lean.x * 0.4;
    const M4 = { apart: much('progress'), clear: much('open'), broken: much('cancelled'), job: much('job'), stand: much('released'), three: much('tools'), talk: much('languages'), call: much('contact'), bug: much('bug') };
    const { apart, clear, broken, bug } = M4, T = quiet ? 0 : t;
    if (broken) power *= 1 - broken * (0.35 + (sin(T * 23) * sin(T * 3.1) > 0.55 ? 0.4 : 0));

    const firm = (1 - broken) * (1 - M4.stand) * (1 - M4.job); // these do not float
    const grounded = (1 - broken) * (1 - M4.stand); // what stands on something only turns, it does not tip
    const world = mul(move(0, sin(T * 1.1) * 0.05 * firm - kick * (1 - M4.stand), 0), mul(rotY(yaw + sin(T * 0.55) * 0.34 * M4.stand + sin(T * 0.4) * 0.12 * (apart + clear)), rotX((turnBy.y + lean.y * 0.2) * grounded)));
    const pose = change === 0 ? poseOf(i) : mixAll(poseOf(i), poseOf(j), change);
    const swing = sin(T * 1.3) * 0.035 * M4.job, ringing = sin(T * 46) * 0.014 * M4.call * smooth(0.78, 0.84, T / 3.2 % 1);
    const jump = quiet ? 0 : Math.floor(t * 7), slip = (k) => sin(jump * 12.9 + k * 4.1) * bug;
    const body = chain(world, move(0, 8, 0), rotZ(swing), move(pose[0] + slip(9) * 0.05, pose[1] - 8.75, pose[2]), rotY(pose[4]), rotX(pose[3]), rotZ(pose[5] + ringing), size(pose[6]));

    // Shadows are not made by things that are clear or that give light
    const list = [], late = [];
    const add = (p, M, col = p.col, alpha = 1) => { (alpha < 1 ? late : list).push({ p, M, col, alpha }); };
    const spread = apart * (0.92 + sin(T * 0.8) * 0.08);
    const out = (p, M) => (spread && p.far ? mul(M, move(0, 0, p.far * spread)) : M);
    const shell = mixAll(shellOf(i), shellOf(j), change);
    const paint = (col) => (broken ? mixAll(col, GREYED.map((v) => v * 0.45), broken) : col);
    // One console. `which`: 0 is the real one, -1 and 1 stand beside it
    const build = (at, which, shellCol) => {
      const off = bug ? mul(at, chain(move(slip(1) * 0.05 + bug * 0.08, 0, bug * 0.1), move(0, VIEW_Y, 0), rotZ(bug * 0.11 + slip(2) * 0.012), move(0, -VIEW_Y, 0))) : at;
      if (apart + clear > 0.01) for (const p of inside) add(p, at);
      for (const p of base) {
        if (p.slot) add(p, chain(at, move(0, TOP - 0.09, 0), rotX(-Math.PI / 2)));
        else add(p, out(p, p.tex ? off : at), p.part === 'paint' ? paint(p.col) : p.col);
      }
      add(back, out(back, at), shellCol, 1 - clear * 0.8);
      add(front, out(front, at), shellCol, 1 - clear * 0.8);
      const up = spread * 2.3 + bug * 0.12;
      const parts = [[pad, chain(at, move(PAD[0] + bug * 0.2, PAD[1] + slip(3) * 0.05, up), rotZ(bug * 0.5), rotY((press.right - press.left) * 0.12))],
        [knobA, chain(at, move(A[0] - bug * 0.35, A[1] + bug * 0.42 + slip(4) * 0.06, up - press.a * 0.1), rotZ(bug * 2.6))],
        [knobB, chain(at, move(B[0] + bug * 0.62, B[1] - bug * 0.3 + slip(5) * 0.06, up - press.b * 0.1), rotZ(bug * -0.9))]];
      // of a broken console one of these is on the floor
      const gone = broken ? 2 - states.slice(0, states[i] === 'cancelled' ? i : j).filter((s) => s === 'cancelled').length % 3 : -1;
      parts.forEach(([p, M], k) => {
        if (k === gone) M = mixAll(M, chain(world, move(-Math.sign(pose[5]) * 3.75, FLOOR - DEEP + 0.12, 0.5), rotX(-Math.PI / 2), rotZ(0.6)), broken);
        add(p, M, k ? paint(p.col) : p.col);
      });
      const ahead = mul(off, move(0, 0, spread * 2.05));
      add(which ? extra.screens[which < 0 ? 0 : 1] : view, ahead);
      add(lampOn, mul(ahead, move(-2.16, 1.78, 0)));
    };
    build(body, 0, M4.three ? mixAll(shell, linear(BRIGHT[1]), M4.three) : shell);
    if (M4.three > 0.02) for (const k of [-1, 1]) build(mul(body, move(k * 5.95 * M4.three, 0, -1.3 * (1 - M4.three))), k, linear(BRIGHT[k + 1]));

    // the stand stays still when the console on it turns
    if (M4.stand > 0.01) for (const p of [extra.stand, extra.edge]) add(p, chain(move(0, lerp(FLOOR - 0.6, FLOOR + 0.3, M4.stand), 0), rotX(-Math.PI / 2), size(M4.stand)));
    if (M4.job > 0.01) for (const k of [-1, 1]) {
      const at = chain(body, move(k * 1.95, TOP + (1 - M4.job) * 9, 0));
      add(extra.clip, at);
      add(extra.strap, chain(at, move(0, 0.22, 0), rotZ(k * 0.13)), tint.map((v) => v * (LIST && !wide() ? 0.06 : 0.8))); // dark behind the menu on a phone
    }
    if (M4.call > 0.01) {
      const at = chain(body, move(2.05, TOP - 0.1, -0.1), rotZ(-0.1));
      add(extra.rod, mul(at, size(1, M4.call * 1.05, 1)));
      const end = mul(at, move(0, 2.05 * M4.call, 0));
      add(extra.tip, end);
      for (let k = 0; k < 3; k++) {
        const go = (T * 0.45 + k / 3 + 0.15) % 1;
        add(extra.wave, mul(end, size(0.3 + go * 2.6)), tint.map((v) => v * 1.6 + 0.05), (1 - go) * 0.95 * M4.call * smooth(0, 0.12, go));
      }
    }
    if (M4.talk > 0.01) extra.bubbles.forEach((p, k) => {
      const [x, y] = [[-2.5, 3.1], [2.75, 0.5], [-2.7, -2.5]][k], now = smooth(0, 0.18, t / 2.2 % 1);
      const big = calm ? 1 : k === word ? lerp(0.86, 1.12, now) : k === (word + 2) % 3 ? lerp(1.12, 0.86, now) : 0.86;
      add(p, chain(body, move(x * M4.talk, lerp(VIEW_Y, y, M4.talk) + sin(T * 1.2 + k * 2) * 0.07, 1.5 * M4.talk), rotZ([0.06, -0.05, 0.04][k]), size(big * M4.talk)));
    });
    if (extra.label) add(extra.label, mul(body, rotY(Math.PI)));
    if (extra.paper) add(extra.paper, chain(body, move(0, TOP + 1.55, -0.28), rotX(-0.06)));
    if (extra.seal) add(extra.seal, chain(body, move(1.45, -2.55, DEEP + 0.05), rotZ(-0.2)));

    targets = [];
    const ahead = mul(body, move(0, 0, spread * 2.2));
    const flat = (M, x, y, z, hw, hh) => [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([a, b]) => {
      const m = mul(VP, mul(M, move(x + a, y + b, z))), k = m[15];
      return [(m[12] / k * 0.5 + 0.5) * w, (0.5 - m[13] / k * 0.5) * h];
    });
    targets.push({ id: 'a', q: flat(ahead, ...A, 0.55, 0.32, 0.32) }, { id: 'b', q: flat(ahead, ...B, 0.55, 0.32, 0.32) },
      { id: 'left', q: flat(ahead, PAD[0] - 0.35, PAD[1], 0.55, 0.32, 0.5) }, { id: 'right', q: flat(ahead, PAD[0] + 0.35, PAD[1], 0.55, 0.32, 0.5) },
      { id: 'screen', q: flat(ahead, 0, VIEW_Y, DEEP, VIEW[0] / 2, VIEW[1] / 2) }, { id: '', q: flat(body, 0, 0, DEEP, W / 2, H / 2) });
    for (let k = fan.length - 1; k >= 0; k--) {
      const c = fan[k], q = c.step === i ? 1 - smooth(0, 0.5, f) : c.step === i + 1 ? smooth(0.45, 1, f) : 0;
      const M = cartPlace(k, q, world, mul(body, move(0, 0.75, 0)), broken);
      for (const p of c.pieces) add(p, M);
      targets.push({ id: 'cart' + k, q: flat(M, 0, 0, 0.12, 0.86, 1) });
    }

    /* shadows */
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowBuf);
    gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(shade.p);
    gl.uniformMatrix4fv(shade.u.uL, false, LIGHT);
    for (const { p, M } of list) {
      if (p.lamp || p.tinted || p.wave) continue;
      gl.uniformMatrix4fv(shade.u.uM, false, M);
      gl.bindVertexArray(p.vao);
      gl.drawArrays(gl.TRIANGLES, 0, p.count);
    }

    /* the wall, then the mirror in the floor, then the console */
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(wall.p);
    gl.uniform3fv(wall.u.uBack, plain(BG));
    gl.uniform3fv(wall.u.uTint, tint.map((v) => v ** 0.7));
    gl.uniform2f(wall.u.uMid, free.x, free.y);
    gl.uniform2f(wall.u.uWide, free.w / w * 1.25, free.h / h * 1.15);
    gl.bindVertexArray(empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    const screenAt = mul(body, move(0, VIEW_Y, DEEP + 0.9));
    const MIRROR = [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, FLOOR * 2, 0, 1];
    for (const flip of [true, false]) {
      if (flip && !wide()) continue; // the text box covers it on a phone
      const seen = (M) => flip ? mul(MIRROR, M) : M;
      gl.useProgram(solid.p);
      const { u } = solid;
      gl.uniformMatrix4fv(u.uVP, false, VP);
      gl.uniformMatrix4fv(u.uL, false, LIGHT);
      gl.uniform3fv(u.uEye, eye);
      gl.uniform3fv(u.uTint, tint);
      gl.uniform3f(u.uScreen, screenAt[12], screenAt[13], screenAt[14]);
      gl.uniform1f(u.uGlow, power);
      gl.uniform1f(u.uFloor, FLOOR);
      gl.uniform1i(u.uMirror, flip);
      gl.uniform1i(u.uTex, 0); gl.uniform1i(u.uShadow, 1);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, shadowTex);
      gl.activeTexture(gl.TEXTURE0);
      for (const { p, M, col, alpha } of [...list, ...late]) {
        gl.depthMask(alpha === 1);
        gl.uniform1f(u.uAlpha, alpha);
        gl.uniformMatrix4fv(u.uM, false, seen(M));
        gl.uniform3fv(u.uCol, p.lamp ? tint.map((v) => v * 3 + 0.2) : col);
        gl.uniform1f(u.uRough, p.rough);
        gl.uniform1i(u.uLit, p.lit ? 1 : 0);
        gl.uniform4fv(u.uBox, p.box || [0, 0, 0, 0]);
        gl.bindTexture(gl.TEXTURE_2D, p.tex || screen.tex);
        gl.bindVertexArray(p.vao);
        gl.drawArrays(gl.TRIANGLES, 0, p.count);
      }
      gl.depthMask(true);
      if (flip) gl.clear(gl.DEPTH_BUFFER_BIT);
    }

    // Pages to read stand still when nothing happens
    const settled = READ && !drag && t - born > 2 && abs(turnBy.x) + abs(turnBy.y) < 0.001 && abs(lean.tx - lean.x) + abs(lean.ty - lean.y) < 0.004;
    if ((!calm && !settled) || game.on) wake();
  }
  const empty = gl.createVertexArray();
  function wake() { if (!asked && !document.hidden) asked = requestAnimationFrame(frame); }

  addEventListener('scroll', wake, { passive: true });
  addEventListener('resize', () => { measure(); wake(); });
  document.addEventListener('visibilitychange', wake);
  still.addEventListener('change', wake);
  canvas.addEventListener('webglcontextlost', () => page.remove('on'));
  if (document.fonts) document.fonts.load('700 40px "Funnel Display"').then(() => { measure(); refresh(); }).catch(() => {});

  // A link such as index.html#hexapress goes to that step
  const follow = (jump) => {
    const i = spotsOnPage.findIndex((el) => el.id && '#' + el.id === location.hash);
    if (i >= 0) { goTo(i, jump); if (jump) step = where(); }
  };
  addEventListener('load', () => { measure(); follow(true); wake(); });
  addEventListener('hashchange', () => follow(false));
  wake();
})();
