// cv.html: a game console drawn in 3D. Scrolling changes the cartridge, one for each section.
// Its screen is made of small cubes, one for each pixel.
// No library: the shapes are made here, and drawn with WebGL.
(() => {
  const canvas = document.getElementById('stage');
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false });
  if (!gl) return; // the page still reads as a plain CV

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

  /* ---------- the cartridges, in the order of the sections ---------- */

  const COLS = 60, ROWS = 40; // cubes on the screen
  const load = (src) => { const img = new Image(); img.src = src; img.onload = () => refresh(); return img; };
  const art = {
    float: load('assets/img/make-me-float-icon.webp'),
    tas: load('assets/img/tas-app-icon.svg'),
    hexa: load('assets/img/hexapress-icon.webp'),
    clock: load('assets/img/clock-repair-shop-icon.webp'),
    nomadic: load('assets/img/mr-nomadic-logo.svg'),
  };
  const HELLO = ['Сайн уу', 'Hello', 'こんにちは'];
  const carts = [
    { color: hex('--hex'), text: ['rudensama'] },
    { color: INK, text: ['Black', 'Candy'] },
    { color: hex('--mmf'), img: art.float, back: '#fec223' },
    { color: hex('--tas'), img: art.tas, back: '#2c2358' },
    { color: hex('--hex'), img: art.hexa, back: '#f4ecd8' },
    { color: hex('--clk'), img: art.clock, back: '#1c130a' },
    { color: hex('--nom'), img: art.nomadic, back: '#1b2126' },
    { color: DIM, text: ['Unreal', 'Unity', 'Godot'], many: true },
    { color: hex('--mmf'), text: HELLO, one: true, many: true },
    { color: hex('--hex'), text: ['play'], game: true },
  ];
  const BRIGHT = ['--mmf', '--hex', '--tas', '--nom', '--clk'].map(hex);

  /* ---------- shapes ---------- */

  // A block with round corners and soft edges, as a flat list: x y z, then the way it faces.
  function block(w, h, r, z0, z1, soft, x = 0, y = 0, steps = 10) {
    const out = [], edge = [];
    for (let c = 0; c < 4; c++) {
      for (let i = 0; i <= steps; i++) {
        const a = (c + i / steps) * TAU / 4;
        edge.push([cos(a), sin(a), (c === 0 || c === 3 ? 1 : -1) * (w / 2 - r), (c < 2 ? 1 : -1) * (h / 2 - r)]);
      }
    }
    const levels = [];
    for (let i = 0; i <= 4; i++) { const a = i / 4 * TAU / 4; levels.push([soft * (1 - sin(a)), z1 - soft * (1 - cos(a)), sin(a), cos(a)]); }
    for (let i = 4; i >= 0; i--) { const a = i / 4 * TAU / 4; levels.push([soft * (1 - sin(a)), z0 + soft * (1 - cos(a)), sin(a), -cos(a)]); }
    const at = ([c, s, px, py], [d, z, nr, nz]) => [x + px + c * (r - d), y + py + s * (r - d), z, c * nr, s * nr, nz];
    edge.forEach((e, i) => {
      const f = edge[(i + 1) % edge.length];
      for (let l = 0; l < levels.length - 1; l++) {
        const a = at(e, levels[l]), b = at(e, levels[l + 1]), c = at(f, levels[l + 1]), d = at(f, levels[l]);
        out.push(...a, ...b, ...c, ...a, ...c, ...d);
      }
      out.push(x, y, z1, 0, 0, 1, ...at(e, levels[0]), ...at(f, levels[0]));
      out.push(x, y, z0, 0, 0, -1, ...at(e, levels[9]), ...at(f, levels[9]));
    });
    return out;
  }
  const round = (r, z0, z1, soft, x, y) => block(r * 2, r * 2, r, z0, z1, soft, x, y, 14);

  /* ---------- drawing ---------- */

  const HEAD = '#version 300 es\nprecision highp float; precision highp sampler2DShadow; precision highp int;\n';
  const VERT = `${HEAD}
  layout(location=0) in vec3 p; layout(location=1) in vec3 n;
  uniform mat4 uVP, uM, uL; out vec3 vN, vW, vP, vn; out vec4 vS;
  void main(){ vec4 w=uM*vec4(p,1.); vW=w.xyz; vP=p; vn=n; vN=mat3(uM)*n; vS=uL*w; gl_Position=uVP*w; }`;
  const FRAG = `${HEAD}
  in vec3 vN, vW, vP, vn; in vec4 vS; out vec4 o;
  uniform vec3 uEye, uCol, uTint, uScreen; uniform float uRough, uFloor, uGlow; uniform vec4 uBox; uniform bool uMirror;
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
    vec3 N=normalize(vN), V=normalize(uEye-vW), l=normalize(vn), base=uCol;
    if (uBox.z>0. && l.z>.9) {
      vec4 t=texture(uTex,vec2(.5)+vec2(vP.x-uBox.x,uBox.y-vP.y)/uBox.zw*.5);
      base=mix(base,pow(t.rgb,vec3(2.2)),t.a);
    }
    vec3 s=vS.xyz*.5+.5; float sh=0., bias=.0012+.003*(1.-max(dot(N,SUN),0.));
    for(int x=0;x<3;x++) for(int y=0;y<3;y++) sh+=texture(uShadow,vec3(s.xy+(vec2(x,y)-1.)*.0011,s.z-bias))/9.;
    float fr=pow(1.-max(dot(N,V),0.),4.);
    vec3 c=base*(.20+.12*N.y+1.05*max(dot(N,SUN),0.)*sh);
    c+=base*uTint*.55*max(dot(N,normalize(vec3(.7,.1,-.35))),0.);
    vec3 q=uScreen-vW; float far=dot(q,q);
    c+=(base+.03)*uTint*uGlow*max(dot(N,normalize(q)),0.)*3./(1.+far);
    c+=room(reflect(-V,N),uRough)*(.045+.6*fr)*(1.-uRough*.6);
    c=c*(2.51*c+.03)/(c*(2.43*c+.59)+.14);
    o=vec4(pow(c,vec3(1./2.2)), uMirror ? .34*smoothstep(uFloor-2.1,uFloor,vW.y) : 1.);
  }`;

  // One cube for each pixel. `uBurst` throws them out of the screen, and 0 puts them all back.
  const CUBES = `${HEAD}
  layout(location=0) in vec3 p; layout(location=1) in vec3 n;
  uniform mat4 uVP, uM; uniform sampler2D uPix; uniform float uBurst, uTime, uHit; uniform vec4 uPoint; uniform float uSize;
  out vec3 vC, vN; out float vY;
  vec3 hash(float i){ return fract(sin(vec3(i*12.989,i*78.233,i*39.425)+vec3(1.3,7.1,3.7))*43758.545); }
  mat3 turn(vec3 a, float t){ a=normalize(a); float c=cos(t), s=sin(t), k=1.-c;
    return mat3(c+a.x*a.x*k,a.x*a.y*k+a.z*s,a.x*a.z*k-a.y*s, a.x*a.y*k-a.z*s,c+a.y*a.y*k,a.y*a.z*k+a.x*s, a.x*a.z*k+a.y*s,a.y*a.z*k-a.x*s,c+a.z*a.z*k); }
  void main(){
    ivec2 g=ivec2(gl_InstanceID%${COLS},gl_InstanceID/${COLS});
    vec3 col=texelFetch(uPix,g,0).rgb, r=hash(float(gl_InstanceID)+1.);
    vec2 at=(vec2(g)-vec2(${COLS - 1},${ROWS - 1})*.5)*vec2(1,-1)*uSize;
    float light=dot(col,vec3(.3,.55,.15));
    float d=length(at), up=light*.20;
    up+=.09*sin(d*5.-uHit*13.)*exp(-abs(d-uHit*2.6)*2.2)*exp(-uHit*1.6)*3.;
    up+=uPoint.z*.42*exp(-dot(at-uPoint.xy,at-uPoint.xy)*7.);
    float b=clamp(uBurst*1.5-r.x*.5,0.,1.); b=b*b*(3.-2.*b);
    vec3 q=vec3(p.xy*uSize*.9, (p.z+.5)*(.05+max(up,0.)));
    vec3 loose=turn(r-.5,b*(5.+r.y*7.)+uTime*b*.4)*(p*uSize*(1.2+r.z*1.3));
    vec3 place=vec3(at,0.)+vec3((r.x-.5)*5.6+at.x*.5,(r.y-.45)*4.6+at.y*.5,.5+r.z*3.4)*b;
    vec4 w=uM*vec4(place+mix(q,loose,b),1.);
    vN=mat3(uM)*mix(n,turn(r-.5,b*(5.+r.y*7.))*n,b); vC=col; vY=w.y; gl_Position=uVP*w;
  }`;
  const CUBE_COLOR = `${HEAD}
  in vec3 vC, vN; in float vY; out vec4 o; uniform bool uMirror; uniform float uFloor;
  void main(){ vec3 c=pow(vC,vec3(2.2)), N=normalize(vN);
    c=c*(.62+.6*max(dot(N,normalize(vec3(-.4,.6,.8))),0.))*1.25+.012*max(N.y,0.);
    o=vec4(pow(min(c,1.),vec3(1./2.2)), uMirror ? .4*smoothstep(uFloor-2.1,uFloor,vY) : 1.); }`;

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
  let solid, cubes, wall, shade;
  try {
    solid = program(VERT, FRAG);
    cubes = program(CUBES, CUBE_COLOR);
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
    return tex;
  }
  const refresh = () => { repaint.forEach((f) => f()); shown = ''; wake(); };
  const ready = (img) => img.complete && img.naturalWidth;
  const lines = (g, list, x, y, size, gap, color) => {
    g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.font = `700 ${size}px ${FONT}`;
    list.forEach((t, i) => {
      g.fillStyle = Array.isArray(color) ? color[i % color.length] : color;
      g.fillText(t, x, y + (i - (list.length - 1) / 2) * gap + size * 0.35);
    });
  };

  /* ---------- the console ---------- */

  // A piece is one shape. `box` is where its picture goes: middle x, middle y, half width, half height.
  const piece = (shape, col, o = {}) => ({ ...upload(shape), col, rough: 0.12, ...o });
  const SHELL = linear('#26282d'), BLACK = [0.008, 0.008, 0.01], KEY = linear('#3a3d44');
  const TOP = 2, PIXEL = 0.062, SCREEN = [0, 0.14, 0.44];
  const PAD = [-2.72, 0.42], A = [3.0, 0.62], B = [2.5, 0.14];

  const print = picture(1024, 128, (g, w, h) => lines(g, ['rudensama'], w / 2, h / 2, 78, 0, DIM));
  const arrows = (s) => [...block(0.32 * s, 1.02 * s, 0.07, 0.36, 0.56, 0.05), ...block(1.02 * s, 0.32 * s, 0.07, 0.36, 0.56, 0.05)];
  const holes = [];
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) holes.push(...block(0.075, 0.075, 0.037, 0.38, 0.405, 0.002, 2.42 + i * 0.2, -1.42 + j * 0.2, 4));

  const base = [
    piece(block(6.9, 4, 0.85, -0.4, 0.4, 0.24), SHELL, { rough: 0.22 }),
    piece(block(2.02, 0.42, 0.1, 0, 0.1, 0.02), BLACK, { slot: true }),
    piece(block(4.12, 2.86, 0.22, 0.3, 0.44, 0.05, 0, SCREEN[1]), BLACK, { rough: 0.02 }),
    piece(block(1.3, 1.3, 0.65, 0.3, 0.405, 0.004, ...PAD, 16), BLACK, { rough: 0.3 }),
    piece(block(1.75, 0.86, 0.43, 0.3, 0.405, 0.004, 0, 0, 16), BLACK, { rough: 0.3, tilt: true }),
    piece(block(1.7, 0.24, 0.02, 0.36, 0.401, 0.0005, 0, -1.62), SHELL, { rough: 0.22, tex: print, box: [0, -1.62, 0.96, 0.12] }),
    piece(holes, BLACK, { rough: 0.6 }),
    piece([...block(0.44, 0.13, 0.065, 0.36, 0.45, 0.03, -2.98, -1.24), ...block(0.44, 0.13, 0.065, 0.36, 0.45, 0.03, -2.42, -1.24)], KEY),
  ];
  const pad = piece(arrows(1), KEY);
  const knobA = piece(round(0.27, 0.34, 0.6, 0.08), linear(hex('--hex')), { rough: 0.05 });
  const knobB = piece(round(0.27, 0.34, 0.6, 0.08), linear(hex('--mmf')), { rough: 0.05 });
  const lampOn = piece(round(0.05, 0.36, 0.43, 0.02, 0, 0), [1, 1, 1], { lamp: true });

  carts.slice(1).forEach((c) => {
    const label = picture(512, 512, (g, w, h) => {
      g.beginPath(); g.roundRect(0, 0, w, h, 44); g.clip();
      g.fillStyle = c.img ? c.back : BG; g.fillRect(0, 0, w, h);
      if (c.img) { if (ready(c.img)) g.drawImage(c.img, 0, 0, w, h); }
      else lines(g, c.text, w / 2, h / 2, c.many ? (c.one ? 88 : 116) : 150, c.many ? 136 : 160, c.many ? BRIGHT : c.color);
    });
    const col = linear(c.color);
    c.pieces = [
      piece([...block(1.72, 2, 0.16, -0.12, 0.12, 0.05), ...[0, 1, 2].flatMap((i) => block(1.0, 0.045, 0.02, 0.1, 0.15, 0.015, 0, 0.92 - i * 0.075))], col, { rough: 0.1 }),
      piece(block(1.46, 1.46, 0.12, 0.1, 0.135, 0.01, 0, -0.08), col, { rough: 0.05, tex: label, box: [0, -0.08, 0.73, 0.73] }),
    ];
  });

  /* ---------- what the screen shows ---------- */

  const pix = document.createElement('canvas');
  pix.width = COLS; pix.height = ROWS;
  const px = pix.getContext('2d');
  const pixTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, pixTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, COLS, ROWS, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);

  let shown = '';
  function show(i, t) {
    const c = carts[i], word = c.one ? Math.floor(t / 2.2) % HELLO.length : 0;
    const id = `${i}/${word}`;
    if (id === shown && !c.game) return;
    shown = id;
    px.imageSmoothingQuality = 'high';
    px.fillStyle = c.back || '#17181c';
    px.fillRect(0, 0, COLS, ROWS);
    if (c.game) drawGame();
    else if (c.img) { if (ready(c.img)) px.drawImage(c.img, (COLS - ROWS) / 2, 0, ROWS, ROWS); }
    else if (i === 0) {
      // the name, each letter in its own colour
      px.font = `700 10px ${FONT}`; px.textAlign = 'left';
      const name = c.text[0]; let x = (COLS - px.measureText(name).width) / 2;
      [...name].forEach((ch, k) => { px.fillStyle = BRIGHT[k % 4]; px.fillText(ch, x, 24); x += px.measureText(ch).width; });
    } else if (c.one) lines(px, [c.text[word]], COLS / 2, ROWS / 2, word === 2 ? 11 : 15, 0, BRIGHT[word]);
    else lines(px, c.text, COLS / 2, ROWS / 2, c.many ? 13 : 18, c.many ? 12.5 : 17, c.many ? BRIGHT : c.color);
    gl.bindTexture(gl.TEXTURE_2D, pixTex);
    try { gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, pix); } catch { /* keep the last picture */ }
  }

  /* ---------- the small game: hold to float, let go to fall ---------- */

  const game = { on: false, over: false, y: 18, v: 0, t: 0, score: 0, walls: [] };
  let holding = false;
  function startGame() { Object.assign(game, { on: true, over: false, y: 18, v: 0, t: 0, score: 0, walls: [] }); }
  function playGame(dt) {
    if (!game.on) return;
    game.t += dt;
    game.v = max(-30, min(34, game.v + (holding ? -95 : 70) * dt));
    game.y += game.v * dt;
    const last = game.walls[game.walls.length - 1];
    if (!last || last.x < COLS - 25) game.walls.push({ x: COLS + 2, gap: 5 + Math.random() * 14, color: BRIGHT[game.walls.length % 5], done: false });
    const pace = 17 + min(12, game.score * 0.7);
    for (const w of game.walls) {
      w.x -= pace * dt;
      if (!w.done && w.x + 5 < 12) { w.done = true; game.score++; }
      if (w.x < 19.5 && w.x + 5 > 12.5 && (game.y < w.gap - 0.5 || game.y + 8 > w.gap + 17.5)) game.over = true;
    }
    if (game.y < -1 || game.y > ROWS - 7) game.over = true;
    if (game.over) { game.on = false; hitAt = now(); }
  }
  function drawGame() {
    px.fillStyle = '#17181c'; px.fillRect(0, 0, COLS, ROWS);
    for (const w of game.walls) {
      px.fillStyle = w.color;
      px.fillRect(Math.round(w.x), 0, 5, Math.round(w.gap));
      px.fillRect(Math.round(w.x), Math.round(w.gap + 17), 5, ROWS);
    }
    const y = game.on || game.over ? game.y : 16 + (still.matches ? 0 : sin(now() * 2.4) * 2);
    if (ready(art.float)) {
      px.save(); px.beginPath(); px.arc(16, y + 4, 4.5, 0, TAU); px.clip();
      px.drawImage(art.float, 11.5, y - 0.5, 9, 9); px.restore();
    }
    if (game.on || game.over) lines(px, [String(game.score)], COLS - 9, 7, 12, 0, INK);
    else lines(px, ['play'], 40, ROWS / 2, 14, 0, hex('--hex'));
  }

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
    const f = [-0.45, 0.8, 0.75], k = Math.hypot(...f), z = f.map((v) => v / k);
    const xl = Math.hypot(z[2], z[0]), x = [z[2] / xl, 0, -z[0] / xl];
    const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    const R = 6, D = 14;
    return new Float32Array([x[0] / R, y[0] / R, -z[0] / D, 0, x[1] / R, y[1] / R, -z[1] / D, 0, x[2] / R, y[2] / R, -z[2] / D, 0, 0, 0, 0, 1]);
  })();

  /* ---------- scroll, drag, press ---------- */

  const sections = [...document.querySelectorAll('.cv main > section')];
  const END = sections.length - 1;
  document.body.classList.add('on');
  document.querySelector('.hint').hidden = false;
  const playButton = document.getElementById('play');
  playButton.hidden = false;

  const now = () => performance.now() / 1000;
  const wide = () => innerWidth > 760;
  const spots = () => sections.map((s) => {
    const box = s.getBoundingClientRect();
    return wide() ? box.top + box.height / 2 - innerHeight / 2 : box.bottom - innerHeight;
  });
  // Which section is on screen, as a number with a fraction
  const where = () => {
    const at = spots();
    if (scrollY < 2) return 0;
    let i = 0;
    while (i < END && at[i + 1] <= 1) i++;
    if (i === END) return i;
    const start = i === 0 ? min(at[0], -scrollY) : at[i];
    return i + smooth(0.15, 0.85, -start / (at[i + 1] - start));
  };
  const goTo = (i) => {
    i = max(0, min(END, i));
    scrollTo({ top: i === 0 ? 0 : scrollY + spots()[i], behavior: still.matches ? 'auto' : 'smooth' });
  };

  const turnBy = { x: 0, y: 0 }, lean = { x: 0, y: 0, tx: 0, ty: 0 }, point = { x: 0, y: 0, on: 0, want: 0 };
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
  const atEnd = () => where() > END - 0.05;
  const hold = (on) => {
    if (on && !game.on && now() - hitAt > (game.over ? 0.5 : 0)) startGame();
    holding = on; wake();
  };

  canvas.addEventListener('pointerdown', (e) => {
    const t = hit(e.clientX, e.clientY);
    down = t ? t.id : '';
    if ((down === 'a' || down === 'screen') && atEnd()) { hold(true); press.a = 1; canvas.setPointerCapture(e.pointerId); return; }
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
    point.want = t && t.id === 'screen' ? 1 : 0;
    if (point.want) {
      const [a, b, c] = t.q, ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1], k = ux * vy - uy * vx;
      const mx = e.clientX - a[0], my = e.clientY - a[1];
      point.x = ((mx * vy - my * vx) / k - 0.5) * COLS * PIXEL;
      point.y = ((ux * my - uy * mx) / k - 0.5) * ROWS * PIXEL;
    }
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.far += abs(dx) + abs(dy);
      turnBy.x += dx * 0.008; turnBy.y = max(-0.5, min(0.9, turnBy.y + dy * 0.006));
      drag.x = e.clientX; drag.y = e.clientY;
    } else canvas.classList.toggle('part', !!t && (t.id !== 'screen' || atEnd()));
    wake();
  });
  const drop = (e) => {
    if (drag && drag.far < 6 && e.type === 'pointerup' && down) {
      if (down === 'left' || down === 'b') goTo(Math.round(where()) - 1);
      else if (down === 'right' || down === 'a') goTo(Math.round(where()) + 1);
      else if (down.startsWith('cart')) goTo(+down.slice(4));
    }
    drag = null; down = ''; holding = false;
    for (const k in press) press[k] = 0;
    canvas.classList.remove('drag');
    wake();
  };
  canvas.addEventListener('pointerup', drop);
  canvas.addEventListener('pointercancel', drop);
  canvas.addEventListener('pointerleave', () => { point.want = 0; });

  const button = (on) => (e) => {
    if (e.type.startsWith('key')) {
      if (e.key !== ' ' && e.key !== 'Enter') return;
      e.preventDefault();
      if (e.repeat) return;
    }
    if (on || holding) { hold(on); press.a = on ? 1 : 0; }
  };
  for (const t of ['pointerdown', 'keydown']) playButton.addEventListener(t, button(true));
  for (const t of ['pointerup', 'pointercancel', 'pointerleave', 'keyup', 'blur']) playButton.addEventListener(t, button(false));
  playButton.addEventListener('contextmenu', (e) => e.preventDefault());

  /* ---------- each frame ---------- */

  const TAN = Math.tan(0.26), FLOOR = -2.95;
  const between = (list, s) => { const i = min(list.length - 2, Math.floor(s)); return lerp(list[i], list[i + 1], s - i); };
  const tints = carts.map((c) => linear(c.color));
  let step = where(), before = 0, asked = 0, hitAt = -9, seated = -1, born = 0, boxes = [];
  const measure = () => { boxes = sections.map((s) => s.firstElementChild.offsetHeight + 12); };
  measure();

  // On a phone the console fits between the menu and the text box of each step
  const phoneSpace = (w, h) => {
    const top = 66, bottom = innerHeight - between(boxes, step), room = max(120, bottom - top);
    return { x: 0, y: 1 - (top + room / 2) / h * 2, w, h: min(room, h * 0.5) };
  };

  // Where a cartridge is: 0 waits in the fan, 0.5 hangs over the console, 1 is in the slot
  function cartPlace(i, q) {
    const n = END, a = -(i - (n + 1) / 2) * 0.216, r = 4.75;
    const fan = [-sin(a) * r, -2.62 + cos(a) * r, -0.75 - (n - i) * 0.17, a];
    const above = [0, 2.95, 0, 0], slot = [0, TOP - 0.7 + 0.42, 0, 0];
    const p = q < 0.55 ? mixAll(fan, above, smooth(0, 0.55, q)) : mixAll(above, slot, smooth(0.55, 1, q) ** 1.6);
    if (q < 0.55) p[1] += sin(smooth(0, 0.55, q) * Math.PI) * 0.7;
    return mul(move(p[0], p[1], p[2]), rotZ(p[3]));
  }

  function frame(ms) {
    asked = 0;
    const t = ms / 1000, dt = min(0.04, t - before || 0.016), calm = still.matches;
    before = t;
    born = born || t;

    const goal = where();
    step = calm ? goal : lerp(step, goal, 1 - exp(-dt * 6));
    if (abs(step - goal) < 0.001) step = goal;
    if (!drag) { const k = exp(-dt * 2.4); turnBy.x *= k; turnBy.y *= k; }
    const ease = calm ? 0 : dt * 4;
    lean.x += (lean.tx - lean.x) * ease; lean.y += (lean.ty - lean.y) * ease;
    point.on += (point.want - point.on) * (calm ? 0 : min(1, dt * 7));

    // Between two steps the old cartridge leaves, the cubes fly, and the new one goes in
    const i = min(END - 1, Math.floor(step)), f = step - i;
    const current = f < 0.5 ? i : i + 1;
    const start = calm ? 0 : 1 - smooth(0.1, 1.7, t - born);
    const burst = max(calm ? 0 : smooth(0.1, 0.46, f) * (1 - smooth(0.56, 0.96, f)), start);
    const inSlot = f < 0.06 ? i : f > 0.94 ? i + 1 : -1;
    if (inSlot !== seated) { if (inSlot > 0 && seated === -1) hitAt = t; seated = inSlot; }
    if (step < END - 0.1 && (game.on || game.over)) Object.assign(game, { on: false, over: false, walls: [] });
    playGame(dt);
    show(current, t);
    const tint = mixAll(tints[i], tints[i + 1], smooth(0.3, 0.7, f));
    const kick = calm ? 0 : exp(-(t - hitAt) * 7) * sin((t - hitAt) * 26) * 0.09;

    const w = canvas.clientWidth, h = canvas.clientHeight, dpr = min(devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }

    // The free part of the screen: right side when wide, above the text on a phone
    const span = min(w, 1320);
    const free = wide() ? { x: (w + span * 0.40) / 2 / w * 2 - 1, y: 0, w: span * 0.58, h: h * 0.86 } : phoneSpace(w, h);
    const close = smooth(0, 1, step) * (wide() ? 0.35 : 0.2);
    const dist = max((5.15 - close) / (TAN * free.w / h), (3.75 - close * 0.6) / (TAN * free.h / h));

    const tilt = 0.17;
    const near = 1, farZ = dist + 40, sx = h / w / TAN, sy = 1 / TAN;
    const P = [sx, 0, 0, 0, 0, sy, 0, 0, -free.x, -free.y, -(farZ + near) / (farZ - near), -1, 0, 0, -2 * farZ * near / (farZ - near), 0];
    const VP = mul(P, mul(move(0, 0, -dist), mul(rotX(tilt), move(0, -0.25, 0))));
    const eye = [0, sin(tilt) * dist + 0.25, cos(tilt) * dist];

    const sway = calm ? 0 : sin(t * 0.7) * 0.03;
    const yaw = lerp(-0.42, sin(step * 1.9) * 0.16 - 0.24, smooth(0, 1, step)) + sway + turnBy.x + lean.x * 0.4;
    const world = mul(move(0, (calm ? 0 : sin(t * 1.1) * 0.05) - kick, 0), mul(rotY(yaw), rotX(turnBy.y + lean.y * 0.2)));
    const body = mul(world, move(0, -0.7, 0));

    const list = [];
    const add = (p, M) => list.push({ p, M });
    for (const p of base) {
      if (p.slot) add(p, mul(body, mul(move(0, TOP - 0.09, 0), rotX(-Math.PI / 2))));
      else if (p.tilt) add(p, mul(body, mul(move((A[0] + B[0]) / 2, (A[1] + B[1]) / 2, 0), rotZ(0.765))));
      else add(p, body);
    }
    add(pad, mul(body, mul(move(PAD[0], PAD[1], 0), rotY((press.right - press.left) * 0.12))));
    add(knobA, mul(body, move(A[0], A[1], -press.a * 0.1)));
    add(knobB, mul(body, move(B[0], B[1], -press.b * 0.1)));
    add(lampOn, mul(body, move(-2.72, 1.42, 0)));

    targets = [];
    const flat = (M, x, y, z, hw, hh) => [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([a, b]) => {
      const m = mul(VP, mul(M, move(x + a, y + b, z))), k = m[15];
      return [(m[12] / k * 0.5 + 0.5) * w, (0.5 - m[13] / k * 0.5) * h];
    });
    targets.push({ id: 'a', q: flat(body, ...A, 0.55, 0.32, 0.32) }, { id: 'b', q: flat(body, ...B, 0.55, 0.32, 0.32) },
      { id: 'left', q: flat(body, PAD[0] - 0.35, PAD[1], 0.55, 0.32, 0.5) }, { id: 'right', q: flat(body, PAD[0] + 0.35, PAD[1], 0.55, 0.32, 0.5) },
      { id: 'screen', q: flat(body, ...SCREEN, COLS * PIXEL / 2, ROWS * PIXEL / 2) }, { id: '', q: flat(body, 0, 0, 0.4, 3.45, 2) });
    for (let k = END; k > 0; k--) {
      const q = k === i ? 1 - smooth(0, 0.5, f) : k === i + 1 ? smooth(0.45, 1, f) : 0;
      const M = mul(world, cartPlace(k, q));
      for (const p of carts[k].pieces) add(p, M);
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

    const screenAt = mul(body, move(SCREEN[0], SCREEN[1], SCREEN[2] + 0.9));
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
      gl.uniform1f(u.uGlow, 1 + burst * 1.5);
      gl.uniform1f(u.uFloor, FLOOR);
      gl.uniform1i(u.uMirror, flip);
      gl.uniform1i(u.uTex, 0); gl.uniform1i(u.uShadow, 1);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, shadowTex);
      gl.activeTexture(gl.TEXTURE0);
      for (const { p, M } of list) {
        gl.uniformMatrix4fv(u.uM, false, seen(M));
        gl.uniform3fv(u.uCol, p.lamp ? tint.map((v) => v * 3 + 0.2) : p.col);
        gl.uniform1f(u.uRough, p.rough);
        gl.uniform4fv(u.uBox, p.box || [0, 0, 0, 0]);
        gl.bindTexture(gl.TEXTURE_2D, p.tex || print);
        gl.bindVertexArray(p.vao);
        gl.drawArrays(gl.TRIANGLES, 0, p.count);
      }
      gl.useProgram(cubes.p);
      const c = cubes.u;
      gl.uniformMatrix4fv(c.uVP, false, VP);
      gl.uniformMatrix4fv(c.uM, false, seen(mul(body, move(...SCREEN))));
      gl.uniform1i(c.uPix, 0);
      gl.uniform1f(c.uSize, PIXEL); gl.uniform1f(c.uBurst, burst); gl.uniform1f(c.uTime, t % 1000);
      gl.uniform1f(c.uHit, calm ? 9 : min(9, t - hitAt));
      gl.uniform4f(c.uPoint, point.x, point.y, point.on * (1 - burst), 0);
      gl.uniform1i(c.uMirror, flip); gl.uniform1f(c.uFloor, FLOOR);
      gl.bindTexture(gl.TEXTURE_2D, pixTex);
      gl.bindVertexArray(cube.vao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, cube.count, COLS * ROWS);
      if (flip) gl.clear(gl.DEPTH_BUFFER_BIT);
    }

    if (!calm || game.on) wake();
  }
  const empty = gl.createVertexArray();
  const cube = (() => {
    const out = [];
    for (const [a, b, c] of [[0, 1, 2], [1, 2, 0], [2, 0, 1]]) {
      for (const s of [-0.5, 0.5]) {
        const corner = (x, y) => { const v = [0, 0, 0], n = [0, 0, 0]; v[a] = x; v[b] = y; v[c] = s; n[c] = s * 2; return [...v, ...n]; };
        for (const [x, y] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) out.push(...corner(x, y));
      }
    }
    return upload(out);
  })();
  function wake() { if (!asked && !document.hidden) asked = requestAnimationFrame(frame); }

  addEventListener('scroll', wake, { passive: true });
  addEventListener('resize', () => { measure(); wake(); });
  document.addEventListener('visibilitychange', wake);
  still.addEventListener('change', wake);
  canvas.addEventListener('webglcontextlost', () => document.body.classList.remove('on'));
  if (document.fonts) document.fonts.load('700 40px "Funnel Display"').then(() => { measure(); refresh(); }).catch(() => {});
  wake();
})();
