/* Живой фон сайта: небо, холмы, светлячки и пион, который раскрывается от прокрутки.
   Чистый WebGL2, без библиотек. Наружу отдаёт объект Scene. */
(() => {
  'use strict';

  /* ---------- математика ---------- */
  const TAU = Math.PI * 2;
  const mix = (a, b, k) => a + (b - a) * k;
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const norm = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const rng = seed => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

  function lookAt(eye, at, up = [0, 1, 0]) {
    const z = norm([eye[0] - at[0], eye[1] - at[1], eye[2] - at[2]]);
    const x = norm(cross(up, z)), y = cross(z, x);
    return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1];
  }
  function mul(a, b) {
    const o = new Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      o[c * 4 + r] = s;
    }
    return o;
  }
  const persp = (fov, ar, n, f, ox, oy) => {
    const t = 1 / Math.tan(fov / 2);
    return [t / ar, 0, 0, 0, 0, t, 0, 0, -ox, -oy, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0];
  };
  const ortho = (r, n, f) => [1 / r, 0, 0, 0, 0, 1 / r, 0, 0, 0, 0, -2 / (f - n), 0, 0, 0, -(f + n) / (f - n), 1];

  /* ---------- время суток ----------
     Каждая строка: зенит, середина неба, горизонт, дальние холмы, ближний луг,
     цвет света, цвет теней. Между строками цвета плавно перетекают. */
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
  const SKY = [
    /* 0 ночь      */ ['#04161a', '#0b2b30', '#2c5b58', '#1c4443', '#041113', '#a9cfd6', '#123a42'],
    /* 1 перед зарёй */ ['#12313c', '#4a5c70', '#c08a8d', '#5f6272', '#0d2526', '#e9b7ae', '#33505f'],
    /* 2 рассвет   */ ['#6f93a6', '#eeb1a0', '#ffd9a8', '#c79b94', '#2c5148', '#ffd2a0', '#8f8794'],
    /* 3 утро      */ ['#9fcbd2', '#f6d3c8', '#ffeccb', '#b9c4b6', '#4f7f63', '#fff0d6', '#a7bfc4'],
    /* 4 день      */ ['#8fc6cf', '#cfe8e2', '#fdf3dc', '#a9cdb9', '#5f9a74', '#fff6e2', '#b4d3d2'],
    /* 5 вечер     */ ['#2a3f5c', '#8a6a86', '#f0a183', '#7a6379', '#1c2b3a', '#ffb98f', '#5a5872'],
    /* 6 поздний вечер */ ['#0c1d2c', '#27405a', '#7c6a80', '#30415a', '#08141d', '#c9c2dd', '#26405a'],
  ].map(r => r.map(hex));
  const STARS = [1, .35, 0, 0, 0, .12, .9];
  const DAYL = [0, .35, .85, 1, 1, .45, .1];

  /* ---------- шейдеры ----------
     ss() вместо встроенного smoothstep: тот не гарантирует результат, когда границы идут
     от большей к меньшей, и на телефонных видеочипах это могло бы сломать картинку. */
  const PETAL = `
  uniform mat4 uVP; uniform vec2 uSway; uniform float uBloom, uTime, uDrift, uShed;
  layout(location=0) in vec2 aG;
  layout(location=1) in vec4 a0; // азимут, слой, длина, ширина
  layout(location=2) in vec4 a1; // углы: закрыт a,b; открыт a,b
  layout(location=3) in vec4 a2; // начало, длительность, случайность, тип
  layout(location=4) in vec4 a3; // база y, база r, волнистость, чашевидность
  float open_(){ return ss(a2.x, a2.x + a2.y, uBloom); }
  vec3 shape(float s, float t, float o){
    float ty = a2.w, sd = a2.z * 6.283;
    vec2 ab = mix(a1.xy, a1.zw, o);
    float b = abs(ab.y) < .03 ? .03 : ab.y, a = ab.x;
    float L = a0.z, W = a0.w, w, edge = 1., as = abs(s);
    if (ty < .5 || ty > 3.5) {           // лепесток
      edge = 1. - .36 * pow(as, 2.7) - .05 * exp(-s*s*40.) * a2.z
           + .026 * sin(s*6. + sd*3.) + .012 * sin(s*11. + sd*7.);
      float q = t * edge;
      w = W * mix(.2, 1., ss(0., .72, q)) * (1. - .2 * ss(.72, 1.05, q));
      L *= mix(.9, 1., o);
    } else if (ty < 1.5) {               // чашелистик, завязь
      w = W * pow(max(sin(3.1416 * pow(mix(.06, .995, t), .72)), 0.), .75);
    } else if (ty < 2.5) {               // лист
      w = W * pow(max(sin(3.1416 * pow(mix(.02, .998, t), .8)), 0.), 1.15) + .006;
    } else {                             // тычинка
      w = mix(.0075, .034, ss(.72, .84, t)) * (1. - ss(.95, 1., t) * .6);
    }
    float q = t * edge, th = a + b * q;
    float r = a3.y + L * (cos(a) - cos(th)) / b;
    float y = a3.x + L * (sin(th) - sin(a)) / b;
    float x = s * w;
    float Rw = mix(max(r, .11), a3.w, o * .92);
    if (ty > 1.5 && ty < 2.5) Rw = 9.;
    if (ty > 2.5 && ty < 3.5) Rw = .05;
    float lim = 2.1, ph = lim * tanh(x / Rw / lim);
    vec2 N = mix(vec2(-1., 0.), vec2(-cos(th), sin(th)), o);
    float off = Rw * (1. - cos(ph));
    if (ty < .5 || ty > 3.5) {
      off += a3.z * o * pow(q, 2.5) * (sin(s*5. + sd) * .65 + sin(s*9. + sd*2.3) * .25) * (.35 + as);
      off += .016 * o * sin(q*9. + sd) * sin(s*6. + sd*1.7);
      off += s * .018;                    // нахлёст, как черепица
    }
    if (ty > 1.5 && ty < 2.5) off += abs(x) * .55 - .05 * sin(q * 14. + sd) * as * W;
    vec3 p = vec3(r + N.x * off, y + N.y * off, Rw * sin(ph));
    float c = cos(a0.x), n = sin(a0.x);
    return vec3(p.x*c - p.z*n, p.y, p.x*n + p.z*c);
  }
  vec3 bend(vec3 p){
    float k = p.y < 0. ? pow(max(p.y + 5., 0.) / 5., 2.) : 1. + p.y * .4;
    p.xz += uSway * k;
    p.x -= .16 * sin(max(-p.y, 0.) * .55);
    return p;
  }
  vec3 rot(vec3 p, vec3 ax, float an){ float c=cos(an), s=sin(an); return p*c + cross(ax,p)*s + ax*dot(ax,p)*(1.-c); }
  vec3 place(vec3 p){
    if (a2.w > 3.5) {                     // летящий лепесток
      float z = a2.z, k = fract(z * 7.31 + uTime * (.018 + z * .014));
      vec3 c = vec3((fract(z*13.7) - .5) * 5. + sin(uTime*.5 + z*40.) * .3, 2.9 - k * 6.2, (fract(z*29.1) - .5) * 3.4 + .8);
      p = rot(p - vec3(.1, .1, 0.), normalize(vec3(sin(z*50.), .7, cos(z*31.))), uTime * (.35 + z*.5) + z*30.);
      return p * uDrift + c;
    }
    return bend(p);
  }`;

  const VS_FLOWER = `#version 300 es
  precision highp float; float ss(float a, float b, float x){ x = clamp((x - a) / (b - a), 0., 1.); return x * x * (3. - 2. * x); }` + PETAL + `
  uniform mat4 uSVP; uniform vec3 uEye, uSun;
  out vec3 vP, vN; out vec3 vD; out vec4 vS; out float vO; flat out vec2 vT;
  void main(){
    float o = open_(), e = .015;
    vec3 p = shape(aG.x, aG.y, o);
    float sx = aG.x > 0. ? -e : e, ty = aG.y > .5 ? -e : e;
    vec3 dx = (shape(aG.x + sx, aG.y, o) - p) * sign(sx);
    vec3 dy = (shape(aG.x, aG.y + ty, o) - p) * sign(ty);
    vec3 n = normalize(cross(dx, dy) + vec3(0., 1e-7, 0.));
    vec3 P = place(p);
    if (a2.w > 3.5) n = normalize(rot(n, normalize(vec3(sin(a2.z*50.), .7, cos(a2.z*31.))), uTime*(.35 + a2.z*.5) + a2.z*30.));
    vP = P; vN = n; vO = o; vD = vec3(aG.x, aG.y, a0.y); vT = a2.wz;
    vS = uSVP * vec4(P + n * .03 * (dot(n, uSun) < 0. ? -1. : 1.), 1.);
    gl_Position = uVP * vec4(P, 1.);
  }`;

  const FS_FLOWER = `#version 300 es
  precision highp float; float ss(float a, float b, float x){ x = clamp((x - a) / (b - a), 0., 1.); return x * x * (3. - 2. * x); } precision highp sampler2DShadow;
  in vec3 vP, vN; in vec3 vD; in vec4 vS; in float vO; flat in vec2 vT; out vec4 C;
  uniform vec3 uEye, uSun, uSunC, uSkyC, uGndC; uniform sampler2DShadow uSM; uniform float uBloom, uDay;
  float h1(float x){ return fract(sin(x*127.1)*43758.5453); }
  float ns(float x){ float i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(h1(i),h1(i+1.),f); }
  vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }
  float shadow(){
    vec3 q = vS.xyz / vS.w * .5 + .5;
    if (q.x<0.||q.x>1.||q.y<0.||q.y>1.||q.z>1.) return 1.;
    float s = 0., r = 2.0 / float(textureSize(uSM, 0).x);
    for (int i=-1;i<=1;i++) for (int j=-1;j<=1;j++) s += texture(uSM, vec3(q.xy + vec2(i,j)*r, q.z - .0028));
    return s / 9.;
  }
  void main(){
    float ty = vT.x, sd = vT.y, s = vD.x, t = vD.y, layer = vD.z;
    vec3 V = normalize(uEye - vP), N = normalize(vN);
    if (dot(N, V) < 0.) N = -N;
    vec3 col, tr; float ao = 1., gloss = 0.;
    if (ty < .5 || ty > 3.5) {
      float vein = ns(s*34. + sd*50. + sin(t*5.)*.6) * .6 + ns(s*78. + sd*90.) * .4;
      vec3 deep = lin(vec3(.80,.13,.25)), mid = lin(vec3(.97,.36,.36)), pale = lin(vec3(1.,.66,.55));
      float age = ss(.55, 1., uBloom);
      float k = ss(.0, 1., t) * .75 + (1. - layer) * -.15 + vO * .18 + age * .07 * layer;
      col = mix(deep, mid, ss(.05, .55, k));
      col = mix(col, pale, ss(.45, 1.12, k));
      col *= 1. - .16 * (vein - .4) * ss(1.05, .2, t);
      col = mix(col, lin(vec3(1.,.82,.56)), .6 * ss(.22, .0, t) * vO);
      col = mix(col, pale * 1.08, .4 * ss(.9, 1., max(t, abs(s) * .98)));
      col *= mix(vec3(1.), vec3(1.05,.93,.98), sd);
      tr = col * vec3(1.25,.62,.5);
      ao = mix(.42, 1., ss(-.05, .75, t + (1.-vO)*.4));
      ao *= mix(.86, 1., layer);
      if (ty > 3.5) ao = 1.;
    } else if (ty < 1.5) {
      col = mix(lin(vec3(.25,.42,.24)), lin(vec3(.62,.30,.30)), ss(.55, 1., t) * .7);
      if (layer < .1) col = mix(lin(vec3(.55,.62,.30)), lin(vec3(.92,.42,.45)), ss(.6, .95, t));
      tr = col * .6;
    } else if (ty < 2.5) {
      float mr = ss(.05, .0, abs(s)) * .5, sv = ss(.35,.5, abs(fract(t*9. - abs(s)*2.2) - .5));
      col = mix(lin(vec3(.10,.27,.19)), lin(vec3(.26,.48,.28)), .35 + .4*t);
      col = mix(col, lin(vec3(.52,.66,.42)), mr + sv*.12);
      tr = col * vec3(1.3,1.5,.5); gloss = .22;
    } else {
      col = mix(lin(vec3(.98,.70,.45)), lin(vec3(1.,.74,.20)), ss(.7, .8, t));
      tr = col * .5; ao = mix(.4, 1., t);
    }
    float sh = shadow();
    float ndl = dot(N, uSun);
    float d = clamp((ndl + .28) / 1.28, 0., 1.), b = clamp((-ndl + .3) / 1.3, 0., 1.);
    vec3 light = uSunC * (col * d * mix(.16, 1., sh) + tr * b * .75 * mix(.3, 1., sh));
    vec3 amb = mix(uGndC, uSkyC, N.y * .5 + .5);
    vec3 c = light + col * amb * ao;
    float fr = pow(1. - max(dot(N, V), 0.), 3.);
    c += uSkyC * fr * .22 * ao;
    c += uSunC * gloss * pow(max(dot(N, normalize(V + uSun)), 0.), 28.) * sh;
    c = c * (1. + c * .12) / (1. + c * .42);
    C = vec4(pow(max(c, 0.), vec3(1./2.2)), 1.);
  }`;

  const VS_DEPTH = `#version 300 es
  precision highp float; float ss(float a, float b, float x){ x = clamp((x - a) / (b - a), 0., 1.); return x * x * (3. - 2. * x); }` + PETAL + `
  void main(){ gl_Position = uVP * vec4(place(shape(aG.x, aG.y, open_())), 1.); }`;
  const FS_DEPTH = `#version 300 es
  precision mediump float; void main(){}`;

  const VS_STEM = `#version 300 es
  precision highp float; float ss(float a, float b, float x){ x = clamp((x - a) / (b - a), 0., 1.); return x * x * (3. - 2. * x); } uniform mat4 uVP, uSVP; uniform vec2 uSway; layout(location=0) in vec2 aG;
  out vec3 vP, vN; out vec3 vD; out vec4 vS; out float vO; flat out vec2 vT;
  void main(){
    float y = -aG.y * 7. + .04, a = aG.x * 3.14159;
    float r = .052 + .05 * ss(.12, 0., -y + .04) + .004 * sin(y*9.);
    vec3 n = vec3(cos(a), 0., sin(a)), p = vec3(0., y, 0.) + n * r;
    float k = y < 0. ? pow(max(y + 5., 0.) / 5., 2.) : 1. + y * .4;
    p.xz += uSway * k; p.x -= .16 * sin(max(-y, 0.) * .55);
    vP = p; vN = n; vO = 1.; vD = vec3(aG.x, .3, .5); vT = vec2(1., .25); vS = uSVP * vec4(p + n*.02, 1.);
    gl_Position = uVP * vec4(p, 1.);
  }`;

  const VS_FULL = `#version 300 es
  layout(location=0) in vec2 aP; void main(){ gl_Position = vec4(aP, 0., 1.); }`;

  const FS_SKY = `#version 300 es
  precision highp float; float ss(float a, float b, float x){ x = clamp((x - a) / (b - a), 0., 1.); return x * x * (3. - 2. * x); } out vec4 C;
  uniform vec2 uRes, uPtr; uniform vec3 uS[5]; uniform vec3 uGlow;
  uniform float uTime, uScroll, uStars, uMoon, uSunUp, uDay, uSlide, uLate;
  float h2(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
  float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(h2(i),h2(i+vec2(1,0)),f.x), mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x), f.y); }
  float ridge(float x, float i){
    return sin(x*1.3 + i*2.1)*.5 + sin(x*2.7 + i*5.3)*.27 + sin(x*6.1 + i*1.7)*.09 + (vn(vec2(x*26., i*9.)) - .5) * .05 * i;
  }
  void main(){
    vec2 uv = gl_FragCoord.xy / uRes; float ar = uRes.x / uRes.y, wide = clamp(ar, .7, 2.2);
    vec2 p = vec2((uv.x - .5) * ar, uv.y);
    float hz = .36 - uScroll * .10 + uSlide;
    vec3 c = mix(uS[2], uS[1], ss(hz, hz + .30, uv.y));
    c = mix(c, uS[0], ss(hz + .16, 1.12, uv.y));
    // звёзды
    if (uStars > .01) {
      vec2 g = (p + uPtr * .006 + vec2(0., uScroll * -.03)) * 26., id = floor(g); float r = h2(id);
      if (r > .72) {
        vec2 q = fract(g) - .5 - (vec2(h2(id + 3.1), h2(id + 7.7)) - .5) * .7;
        float tw = .65 + .35 * sin(uTime * (.6 + r) + r * 90.);
        c += vec3(.85,.95,.92) * ss(.075 * r * r, .0, length(q)) * tw * uStars * ss(hz + .05, hz + .5, uv.y) * mix(.35, 1., h2(id + 1.3));
      }
    }
    // облака, вытянутые вдоль горизонта
    float cl = vn(vec2(p.x*1.5 + uTime*.008 + uScroll*.12, uv.y*8.)) * .6 + vn(vec2(p.x*3.6 - uTime*.006, uv.y*19.)) * .4;
    cl = ss(.5, .86, cl) * ss(hz - .02, hz + .16, uv.y) * ss(1.05, .62, uv.y);
    c = mix(c, mix(uS[2], vec3(1.), .25 * uDay), cl * mix(.10, .42, uDay));
    // луна
    vec2 mp = uLate > .5 ? vec2(.34 * wide, .80 - uScroll * .25) : (ar < .85 ? vec2(.125, .505 - uScroll * .5) : vec2(.0, .83 - uScroll * .8)) + uPtr * .012; float md = length(p - mp);
    c += uGlow * uMoon * (.26 * exp(-md * 5.5) + .10 * exp(-md * 1.7));
    float disc = ss(.0535, .0505, md);
    float cr = vn((p - mp) * 46.) * .6 + vn((p - mp) * 95.) * .4;
    c = mix(c, vec3(.96,.95,.88) * (1. - .2 * ss(.45, .8, cr)), disc * uMoon);
    // солнце
    vec2 sp = vec2(.035 * wide + max(uSunUp - 1., 0.) * .14, hz - .10 + uSunUp * .19) + uPtr * .012; float sd = length(p - sp);
    float su = ss(.0, .35, uSunUp);
    c = mix(c, vec3(1.,.93,.78), su * (.75 * exp(-sd * 5.) + .28 * exp(-sd * 1.6)));
    c = mix(c, vec3(1.,.98,.92), su * ss(.062, .054, sd));
    // холмы: чем ближе, тем быстрее едут
    for (int i = 0; i < 4; i++) {
      float f = float(i), k = f / 3.;
      float h = hz - .015 - f * .062 - uScroll * f * .004 + ridge(p.x * (1.05 - f*.13) + f*3.7 + uPtr.x * (.01 + f*.012), f + 1.) * (.05 + f * .008);
      float in_ = h - uv.y;
      vec3 hc = mix(uS[3], uS[4], k * k * .85 + k * .1);
      hc = mix(hc, mix(uS[2], uS[3], .35), (1. - k * .6) * .62 * ss(.02, .15, in_));
      c = mix(c, hc, ss(0., .0022 + f * .0016, in_));
    }
    // ближний луг не в фокусе
    float my = .13 - uScroll * .045 + uSlide * 1.6 + ridge(p.x * .7 + 9. + uPtr.x * .06, 6.) * .03;
    c = mix(c, uS[4], ss(-.03, .05, my - uv.y));
    for (int L = 0; L < 2; L++) {
      float f = float(L), sc = 7. - f * 3.2;
      vec2 g = vec2(p.x + uPtr.x * (.03 + f*.05) + f * 3.3, uv.y - uScroll * (.24 + f * .22) - uSlide * 1.8) * sc;
      g.x += floor(g.y) * .5; vec2 id = floor(g); float r = h2(id + f * 17.);
      vec2 q = fract(g) - .5 - (vec2(h2(id + 2.), h2(id + 5.)) - .5) * .5;
      float rad = mix(.13, .27, h2(id + 9.)), al = ss(rad, rad * .62, length(q));
      float mask = ss(my + .015 + f*.01, my - .10, (id.y + .5) / sc + uScroll * (.24 + f * .22) + uSlide * 1.8);
      vec3 fc = r < .33 ? vec3(.98,.47,.42) : r < .6 ? vec3(1.,.80,.72) : r < .8 ? vec3(1.,.90,.62) : mix(uS[4], uS[3], .7);
      fc = mix(mix(uS[4], fc, .42), fc, uDay * .8);
      c = mix(c, fc, al * mask * mix(.38, .62, uDay) * step(.18, h2(id + 4.)));
    }
    c += (h2(gl_FragCoord.xy + fract(uTime)) - .5) / 160.;
    C = vec4(c, 1.);
  }`;

  /* светлячки ночью, пыльца утром */
  const VS_DOT = `#version 300 es
  precision highp float; float ss(float a, float b, float x){ x = clamp((x - a) / (b - a), 0., 1.); return x * x * (3. - 2. * x); } layout(location=0) in vec4 aD; uniform mat4 uVP; uniform float uTime, uPx, uScroll; out float vA; out float vZ;
  void main(){
    float t = uTime * (.10 + aD.w * .12);
    vec3 p = aD.xyz + vec3(sin(t*2.1 + aD.w*40.), sin(t*1.7 + aD.w*70.)*.6, cos(t*1.9 + aD.w*20.)) * .55;
    p.y = mod(p.y + uScroll * 2.6 + 3., 7.) - 3.;
    gl_Position = uVP * vec4(p, 1.);
    gl_PointSize = uPx * mix(.10, .26, aD.w) / gl_Position.w * 6.;
    vA = (.45 + .55 * sin(uTime * (.9 + aD.w * 1.6) + aD.w * 60.)); vZ = aD.w;
  }`;
  const FS_DOT = `#version 300 es
  precision highp float; float ss(float a, float b, float x){ x = clamp((x - a) / (b - a), 0., 1.); return x * x * (3. - 2. * x); } in float vA; in float vZ; out vec4 C; uniform float uDay, uShow;
  void main(){
    float d = length(gl_PointCoord - .5) * 2.; if (d > 1.) discard;
    float g = exp(-d * d * 26.) * 1.1 + exp(-d * 3.6) * .30 * (1. - d);
    vec3 c = mix(vec3(1.,.90,.50), vec3(1.,.97,.86), uDay);
    C = vec4(c * g * max(vA, 0.) * mix(1., .16, uDay) * uShow, 0.);
  }`;

  /* листья на переднем плане, размытые и быстрые */
  const VS_LEAF = `#version 300 es
  precision highp float; float ss(float a, float b, float x){ x = clamp((x - a) / (b - a), 0., 1.); return x * x * (3. - 2. * x); } layout(location=0) in vec2 aP; layout(location=1) in vec4 aL; layout(location=2) in vec4 aM;
  uniform float uScroll, uAr, uTime, uSlide; uniform vec2 uPtr; out vec2 vQ; out vec4 vM;
  void main(){
    vec2 q = aP * 1.25; float an = aL.z + sin(uTime * .5 + aL.w * 20.) * .05, c = cos(an), s = sin(an);
    vec2 r = vec2(q.x * c - q.y * s, q.x * s + q.y * c) * aL.w * mix(.5, 1., ss(.45, 1.3, uAr));
    float X = aL.x < 0. ? -.5 * uAr + (aL.x + 1.) : .5 * uAr + (aL.x - 1.);
    vec2 pos = vec2(X + r.x + uPtr.x * .05, aL.y + uScroll * aM.w + r.y + uSlide * 3.);
    vQ = q; vM = aM; gl_Position = vec4(pos.x / uAr * 2., pos.y * 2. - 1., 0., 1.);
  }`;
  const FS_LEAF = `#version 300 es
  precision highp float; float ss(float a, float b, float x){ x = clamp((x - a) / (b - a), 0., 1.); return x * x * (3. - 2. * x); } in vec2 vQ; in vec4 vM; out vec4 C; uniform vec3 uS[5]; uniform float uDay;
  void main(){
    float x = vQ.x * .5 + .5, w = .34 * pow(max(sin(3.1416 * clamp(pow(clamp(x, 0., 1.), .8), 0., 1.)), 0.), 1.1);
    float d = abs(vQ.y - .12 * sin(x * 3.)) - w, sf = vM.x;
    float a = ss(sf, -sf, d) * ss(-.05, sf, x) * ss(1.05, 1. - sf * 1.4, x);
    vec3 g = mix(uS[4] * .75, mix(uS[4], uS[3], .35), ss(-.3, .35, vQ.y));
    vec3 f = mix(mix(uS[4], vec3(.85,.28,.32), .45), vec3(.98,.52,.46), uDay * .8);
    vec3 c = mix(g, f, vM.y);
    a *= vM.z; C = vec4(c * a, a);
  }`;

  /* ---------- сборка цветка ---------- */
  function petals() {
    const R = rng(4242), out = [], j = k => (R() - .5) * 2 * k;
    const add = (phi, layer, L, W, ca, cb, oa, ob, st, du, ty, by, br, ruf, cup) =>
      out.push(phi, layer, L, W, ca, cb, oa, ob, st, du, R(), ty, by, br, ruf, cup);
    const rows = [
      // n, L, W, открыт a, открыт b, начало, длительность, волнистость, чаша
      [8, 1.36, .66, 1.42, .16, .02, .52, .060, 1.30],
      [8, 1.29, .62, 1.20, .02, .10, .54, .060, 1.05],
      [8, 1.18, .56, 1.04, -.10, .20, .56, .055, .90],
      [7, 1.04, .49, .92, -.20, .31, .57, .050, .78],
      [6, .90, .42, .84, -.34, .42, .56, .045, .66],
    ];
    let g = 0;
    rows.forEach((r, i) => {
      const layer = 1 - i / rows.length;
      for (let k = 0; k < r[0]; k++) {
        const phi = (k / r[0]) * TAU + i * 1.13 + j(.10), L = r[1] * (1 + j(.035)) - k * .004;
        const shut = -2.28 * (1 + j(.012));
        add(phi, layer, L, r[2] * (1 + j(.09)), 1.12, shut, r[3] + j(.10), r[4] + j(.16), r[5] + R() * .07, r[6], 0, -.01 * i, .035, r[7], r[8]);
        g++;
      }
    });
    // чашелистики
    for (let k = 0; k < 5; k++) add(k / 5 * TAU + .3, .9, k % 2 ? .50 : .62, .21, 1.22, -.98, 1.80 + j(.12), .45, 0, .34, 1, -.03, .03, 0, .8);
    // завязь и тычинки
    for (let k = 0; k < 4; k++) add(k / 4 * TAU + .5, .01, .40, .10, .45, -.55, .34, .25, .5, .5, 1, .02, .035, 0, .09);
    for (let k = 0; k < 96; k++) {
      const q = Math.sqrt((k + .5) / 96), L = .52 - q * .12 + j(.06);
      add(k * 2.39996, q, L, 1,   .10, -.05, .16 + q * .80 + j(.08), .25 + j(.3), .42 + (1 - q) * .1, .5, 3, .02, .05 + q * .07, 0, .05);
    }
    // листья на стебле
    [[-.62, .5, 1.05], [-1.35, 3.4, 1.25], [-2.1, 1.75, 1.35], [-2.9, 4.7, 1.4], [-3.7, .6, 1.4]].forEach(([y, az, s], i) => {
      [[0, 1, 0], [.62, .78, -.05], [-.62, .78, -.05]].forEach(([da, l, dy]) =>
        add(az + da + j(.08), .5, s * l, .235 * s * (l > .9 ? 1.1 : .9), 1.0 + j(.1), .9 + j(.15), 1.12 + j(.1), .75 + j(.15), 0, 1, 2, y + dy, .02, 0, 1));
    });
    // летящие лепестки
    for (let k = 0; k < 12; k++) add(0, .8, .34, .16, .2, .9, .2, .9, 0, .01, 4, 0, 0, .03, .3);
    return new Float32Array(out);
  }

  /* ---------- WebGL ---------- */
  let gl, cv, prog = {}, buf = {}, sm = {}, nInst = 0, ok = false, W = 1, H = 1, time = 0;
  let quality = 1;
  const lite = matchMedia('(max-width: 760px), (pointer: coarse)').matches;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function program(vs, fs) {
    const p = gl.createProgram();
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(([t, src]) => {
      const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    });
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const nm = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[nm] = gl.getUniformLocation(p, nm); }
    return { p, u };
  }
  function vbo(data) { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return b; }
  function grid(nx, ny) {
    const v = [], ix = [];
    for (let y = 0; y <= ny; y++) for (let x = 0; x <= nx; x++) v.push(x / nx * 2 - 1, y / ny);
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const a = y * (nx + 1) + x, b = a + nx + 1; ix.push(a, a + 1, b, a + 1, b + 1, b); }
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    vbo(new Float32Array(v)); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix), gl.STATIC_DRAW);
    return { vao, n: ix.length };
  }

  function build() {
    prog.sky = program(VS_FULL, FS_SKY);
    prog.fl = program(VS_FLOWER, FS_FLOWER);
    prog.dep = program(VS_DEPTH, FS_DEPTH);
    prog.stem = program(VS_STEM, FS_FLOWER);
    prog.dot = program(VS_DOT, FS_DOT);
    prog.leaf = program(VS_LEAF, FS_LEAF);

    const inst = petals(); nInst = inst.length / 16;
    buf.petal = lite ? grid(12, 14) : grid(22, 20);
    vbo(inst);
    for (let i = 0; i < 4; i++) { gl.enableVertexAttribArray(1 + i); gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, 64, i * 16); gl.vertexAttribDivisor(1 + i, 1); }
    buf.stem = grid(12, 60);

    buf.full = gl.createVertexArray(); gl.bindVertexArray(buf.full);
    vbo(new Float32Array([-1, -1, 3, -1, -1, 3])); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    const R = rng(99), d = [];
    buf.nDot = lite ? 46 : 80;
    for (let i = 0; i < buf.nDot; i++) d.push((R() - .5) * 9, R() * 7 - 3, (R() - .55) * 6, R());
    buf.dot = gl.createVertexArray(); gl.bindVertexArray(buf.dot);
    vbo(new Float32Array(d)); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);

    // x: отступ от края (-1 слева, 1 справа), y: высота на экране, угол, размер | мягкость, 0 лист / 1 лепесток, прозрачность, скорость
    const lv = [
      -1.02, -.02, .95, .34, .16, 0, .95, 1.9, 1.05, -.06, 2.35, .36, .20, 0, .95, 2.2,
      -1.05, -.62, .55, .40, .24, 0, .95, 2.6, 1.02, -.80, 2.7, .30, .14, 1, .85, 2.1,
      1.08, -1.30, 2.2, .46, .26, 0, .95, 2.9, -1.0, -1.45, .8, .28, .16, 1, .85, 2.3,
      -1.08, -1.95, .4, .44, .24, 0, .95, 2.8, 1.04, -2.35, 2.5, .36, .18, 0, .95, 2.5,
      -1.0, -2.55, 1.0, .30, .16, 1, .85, 2.4, 1.05, -3.2, 2.2, .32, .18, 1, .8, 2.9,
    ];
    buf.leaf = gl.createVertexArray(); gl.bindVertexArray(buf.leaf); buf.nLeaf = lv.length / 8;
    vbo(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    vbo(new Float32Array(lv));
    for (let i = 0; i < 2; i++) { gl.enableVertexAttribArray(1 + i); gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, 32, i * 16); gl.vertexAttribDivisor(1 + i, 1); }

    sm.size = lite ? 1024 : 1536; sm.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, sm.tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, sm.size, sm.size);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    sm.fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, sm.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, sm.tex, 0);
    gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  function resize() {
    const r = Math.min(devicePixelRatio || 1, lite ? 1.75 : 1.6) * quality;
    const w = Math.round(cv.clientWidth * r), h = Math.round(cv.clientHeight * r);
    if (w && h && (w !== W || h !== H)) { cv.width = W = w; cv.height = H = h; }
  }

  /* ---------- состояние ---------- */
  const cur = { bloom: 0, tod: 0, el: .07, az: 0, size: 3.4, ox: .4, oy: 0, scroll: 0, show: 1, drift: 0, leaves: 1, px: 0, py: 0 };
  const goal = { ...cur };
  const speed = { px: 2.5, py: 2.5, tod: 3.2, show: 3.2, ox: 3.6, oy: 3.6, size: 3.6 };

  function palette(t) {
    const i = clamp(Math.floor(t), 0, SKY.length - 2), k = clamp(t - i);
    const c = SKY[i].map((a, n) => a.map((v, m) => Math.pow(mix(Math.pow(v, 2.2), Math.pow(SKY[i + 1][n][m], 2.2), k), 1 / 2.2)));
    return { c, stars: mix(STARS[i], STARS[i + 1], k), day: mix(DAYL[i], DAYL[i + 1], k) };
  }

  function draw() {
    resize();
    const ar = W / H, pal = palette(cur.tod), S = pal.c.slice(0, 5).flat(), slide = 0;
    const lin = c => c.map(v => Math.pow(v, 2.2));
    const night = 1 - pal.day;

    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    const vis = cur.show > .02;
    // свет: ночью луна слева сзади, утром солнце справа
    const lk = clamp(cur.tod / 1.6), evening = clamp((cur.tod - 4) / 1);
    const sun = norm([mix(-.75, .85, lk), mix(.95, .95, lk), mix(.35, .45, lk) - evening * .3]);
    const sway = still ? [0, 0] : [Math.sin(time * .55) * .045 + cur.px * .05, Math.cos(time * .43) * .03];
    const setFlower = (u, vp, svp) => {
      gl.uniformMatrix4fv(u.uVP, false, vp); if (u.uSVP) gl.uniformMatrix4fv(u.uSVP, false, svp);
      gl.uniform2fv(u.uSway, sway); if (u.uBloom) gl.uniform1f(u.uBloom, cur.bloom);
      if (u.uTime) gl.uniform1f(u.uTime, still ? 20 : time); if (u.uDrift) gl.uniform1f(u.uDrift, cur.drift);
    };
    const c0 = [0, .42, 0];
    const svp = mul(ortho(1.95, .1, 8), lookAt([c0[0] + sun[0] * 4, c0[1] + sun[1] * 4, c0[2] + sun[2] * 4], c0));

    if (vis) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, sm.fb); gl.viewport(0, 0, sm.size, sm.size);
      gl.enable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT); gl.colorMask(false, false, false, false);
      gl.useProgram(prog.dep.p); setFlower(prog.dep.u, svp);
      gl.bindVertexArray(buf.petal.vao); gl.drawElementsInstanced(gl.TRIANGLES, buf.petal.n, gl.UNSIGNED_SHORT, 0, nInst - 12);
      gl.colorMask(true, true, true, true); gl.disable(gl.DEPTH_TEST);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.clear(gl.DEPTH_BUFFER_BIT);

    // небо
    let u = prog.sky.u; gl.useProgram(prog.sky.p);
    gl.uniform2f(u.uRes, W, H); gl.uniform2f(u.uPtr, cur.px, cur.py); gl.uniform3fv(u.uS, S); gl.uniform3fv(u.uGlow, pal.c[5]);
    gl.uniform1f(u.uTime, still ? 20 : time); gl.uniform1f(u.uScroll, cur.scroll); gl.uniform1f(u.uStars, pal.stars); gl.uniform1f(u.uDay, pal.day);
    gl.uniform1f(u.uMoon, cur.tod < 3 ? clamp(1.7 - 1.75 * cur.tod) : clamp(cur.tod - 4.9)); gl.uniform1f(u.uSunUp, cur.tod < 3 ? clamp((cur.tod - 1.1) / 1.9) : cur.tod < 4 ? 1 + (cur.tod - 3) * 2.2 : cur.tod < 5 ? mix(3.2, .34, cur.tod - 4) : Math.max(0, .34 - (cur.tod - 5) * .6)); gl.uniform1f(u.uSlide, slide); gl.uniform1f(u.uLate, cur.tod > 4 ? 1 : 0);
    gl.bindVertexArray(buf.full); gl.drawArrays(gl.TRIANGLES, 0, 3);

    // камера
    const fov = 28 * Math.PI / 180, vh = Math.max(cur.size, cur.size * .80 / ar), dist = vh / 2 / Math.tan(fov / 2);
    const el = cur.el + cur.py * .035, az = cur.az + cur.px * .10;
    const eye = [c0[0] + Math.sin(az) * Math.cos(el) * dist, c0[1] + Math.sin(el) * dist, c0[2] + Math.cos(az) * Math.cos(el) * dist];
    const vp = mul(persp(fov, ar, .1, 60, cur.ox, cur.oy - (1 - cur.show) * 2.6), lookAt(eye, c0));
    const cr = Math.cos(az), sr = Math.sin(az), sunW = [sun[0] * cr + sun[2] * sr, sun[1], -sun[0] * sr + sun[2] * cr];

    if (vis) {
      gl.enable(gl.DEPTH_TEST);
      for (const [pr, geo, n] of [[prog.stem, buf.stem, 0], [prog.fl, buf.petal, cur.drift > .02 ? nInst : nInst - 12]]) {
        u = pr.u; gl.useProgram(pr.p); setFlower(u, vp, svp);
        gl.uniform3fv(u.uEye, eye); gl.uniform3fv(u.uSun, sun);
        const kI = mix(1.15, 2.15, pal.day);
        gl.uniform3fv(u.uSunC, lin(pal.c[5]).map(v => v * kI));
        gl.uniform3fv(u.uSkyC, lin(pal.c[6]).map((v, i) => v * mix(1.9, 1.15, pal.day) + [.05, .035, .04][i] * night));
        gl.uniform3fv(u.uGndC, lin(pal.c[4]).map((v, i) => v * .8 + [.10, .045, .045][i]));
        gl.uniform1f(u.uDay, pal.day); if (u.uBloom) gl.uniform1f(u.uBloom, cur.bloom);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sm.tex); gl.uniform1i(u.uSM, 0);
        gl.bindVertexArray(geo.vao);
        if (n) gl.drawElementsInstanced(gl.TRIANGLES, geo.n, gl.UNSIGNED_SHORT, 0, n); else gl.drawElements(gl.TRIANGLES, geo.n, gl.UNSIGNED_SHORT, 0);
      }
    }
    // светлячки
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
    u = prog.dot.u; gl.useProgram(prog.dot.p);
    const vpD = mul(persp(fov, ar, .1, 60, cur.ox * .5, cur.oy * .5), lookAt([Math.sin(az * .3) * dist, .8, Math.cos(az * .3) * dist], c0));
    gl.uniformMatrix4fv(u.uVP, false, vpD); gl.uniform1f(u.uTime, still ? 20 : time); gl.uniform1f(u.uPx, H * .14); gl.uniform1f(u.uScroll, cur.scroll); gl.uniform1f(u.uDay, pal.day); gl.uniform1f(u.uShow, 1);
    gl.bindVertexArray(buf.dot); gl.drawArrays(gl.POINTS, 0, buf.nDot);
    gl.disable(gl.DEPTH_TEST);
    // листья на переднем плане
    if (cur.leaves > .02) {
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); u = prog.leaf.u; gl.useProgram(prog.leaf.p);
      gl.uniform1f(u.uScroll, cur.scroll); gl.uniform1f(u.uAr, ar); gl.uniform1f(u.uTime, still ? 20 : time); gl.uniform2f(u.uPtr, cur.px, cur.py);
      gl.uniform3fv(u.uS, S); gl.uniform1f(u.uDay, pal.day); gl.uniform1f(u.uSlide, (1 - cur.leaves) * -.3);
      gl.bindVertexArray(buf.leaf); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, buf.nLeaf);
    }
    gl.depthMask(true); gl.disable(gl.BLEND);
  }

  /* ---------- запасной вариант без WebGL ----------
     Та же геометрия лепестков, но считается в скрипте и рисуется на обычном 2D-холсте. */
  let flat = null, parts = null;
  const css = (c, a = 1) => `rgba(${c.map(v => Math.round(clamp(v) * 255))},${a})`;
  const blend = (a, b, k) => a.map((v, i) => mix(v, b[i], k));
  const sm3 = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
  function point(p, s, t, o) { // повторяет shape() из шейдера
    const ty = p[11], sd = p[10] * 6.283, a = mix(p[4], p[6], o); let b = mix(p[5], p[7], o); if (Math.abs(b) < .03) b = .03;
    let L = p[2], w, edge = 1; const W = p[3], as = Math.abs(s);
    if (ty < .5) { edge = 1 - .36 * Math.pow(as, 2.7) + .026 * Math.sin(s * 6 + sd * 3); const q = t * edge; w = W * mix(.2, 1, sm3(0, .72, q)) * (1 - .2 * sm3(.72, 1.05, q)); L *= mix(.9, 1, o); }
    else if (ty < 1.5) w = W * Math.pow(Math.max(Math.sin(3.1416 * Math.pow(mix(.06, .995, t), .72)), 0), .75);
    else if (ty < 2.5) w = W * Math.pow(Math.max(Math.sin(3.1416 * Math.pow(mix(.02, .998, t), .8)), 0), 1.15) + .006;
    else w = 0;
    const q = t * edge, th = a + b * q, rr = p[13] + L * (Math.cos(a) - Math.cos(th)) / b, y = p[12] + L * (Math.sin(th) - Math.sin(a)) / b, x = s * w;
    const Rw = ty > 1.5 && ty < 2.5 ? 9 : mix(Math.max(rr, .11), p[15], o * .92), ph = 2.1 * Math.tanh(x / Rw / 2.1), nx = mix(-1, -Math.cos(th), o), ny = mix(0, Math.sin(th), o);
    const off = Rw * (1 - Math.cos(ph)) + (ty > 1.5 && ty < 2.5 ? Math.abs(x) * .55 : 0), X = rr + nx * off, Z = Rw * Math.sin(ph), c = Math.cos(p[0]), n = Math.sin(p[0]);
    return [X * c - Z * n, y + ny * off, X * n + Z * c];
  }
  function draw2d() {
    resize();
    const c = flat, ar = W / H, pal = palette(cur.tod), S = pal.c, day = pal.day, u = cur.scroll, hz = H * (1 - (.36 - u * .10)), tm = still ? 20 : time;
    let g = c.createLinearGradient(0, 0, 0, hz); g.addColorStop(0, css(S[0])); g.addColorStop(.52, css(S[1])); g.addColorStop(1, css(S[2]));
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    const R = rng(77);
    if (pal.stars > .02) for (let i = 0; i < 90; i++) { const x = R() * W, y = R() * hz * .8, q = R(); c.fillStyle = `rgba(225,240,235,${pal.stars * (.35 + .5 * q) * (.7 + .3 * Math.sin(tm * (.6 + q) + q * 90))})`; c.beginPath(); c.arc(x, y, H * .0008 + q * H * .0011, 0, TAU); c.fill(); }
    const lamp = (x, y, rad, col, a) => { if (a < .02) return; const q = c.createRadialGradient(x, y, rad, x, y, rad * 9); q.addColorStop(0, `rgba(${col},${.36 * a})`); q.addColorStop(1, `rgba(${col},0)`); c.fillStyle = q; c.fillRect(0, 0, W, H); c.fillStyle = `rgba(${col},${a})`; c.beginPath(); c.arc(x, y, rad, 0, TAU); c.fill(); };
    const late = cur.tod > 4, wide = clamp(ar, .7, 2.2);
    if (late) lamp(W / 2 + .34 * wide * H, H * (.20 + u * .25), H * .05, '244,241,224', clamp(cur.tod - 4.9));
    else lamp(W / 2 + (ar < .85 ? .125 * H : 0), H * (ar < .85 ? .495 + u * .5 : .17 + u * .8), H * .05, '244,241,224', clamp(1.7 - 1.75 * cur.tod));
    const up = cur.tod < 3 ? clamp((cur.tod - 1.1) / 1.9) : cur.tod < 4 ? 1 + (cur.tod - 3) * 2.2 : cur.tod < 5 ? mix(3.2, .34, cur.tod - 4) : Math.max(0, .34 - (cur.tod - 5) * .6);
    lamp(W / 2 + (.035 * wide + Math.max(up - 1, 0) * .14) * H, hz + H * (.10 - up * .19), H * .058, '255,249,232', sm3(0, .35, up));
    for (let i = 0; i < 4; i++) {
      const k = i / 3, base = hz + H * (.015 + i * .062), A = H * (.05 + i * .008), col = blend(S[3], S[4], k * k * .85 + k * .1);
      g = c.createLinearGradient(0, base - A, 0, base + H * .17); g.addColorStop(0, css(col)); g.addColorStop(1, css(blend(col, blend(S[2], S[3], .35), (1 - k * .6) * .6)));
      c.fillStyle = g; c.beginPath(); c.moveTo(0, H);
      for (let x = 0; x <= W + 12; x += 12) { const q = (x - W / 2) / H * (1.05 - i * .13) + i * 3.7, f = i + 1; c.lineTo(x, base - (Math.sin(q * 1.3 + f * 2.1) * .5 + Math.sin(q * 2.7 + f * 5.3) * .27 + Math.sin(q * 6.1 + f * 1.7) * .09) * A); }
      c.lineTo(W, H); c.fill();
    }
    const spots = ['250,120,107', '255,204,184', '255,230,158'];
    for (let i = 0; i < 26; i++) { const x = R() * W, y = H * (.9 + R() * .1) + R() * H * .02, q = R(); c.fillStyle = `rgba(${spots[i % 3]},${mix(.20, .45, day) * (.5 + q * .5)})`; c.beginPath(); c.arc(x, y, H * (.010 + q * .018), 0, TAU); c.fill(); }
    if (cur.show < .02) return;

    // камера та же, что и в 3D
    parts ||= (() => { const f = petals(), a = []; for (let i = 0; i < f.length / 16 - 12; i++) a.push([...f.slice(i * 16, i * 16 + 16)]); return a; })();
    const vh = Math.max(cur.size, cur.size * .80 / ar), fov = 28 * Math.PI / 180, dist = vh / 2 / Math.tan(fov / 2), el = cur.el + cur.py * .035, az = cur.az + cur.px * .10;
    const ca = Math.cos(az), sa = Math.sin(az), ce = Math.cos(el), se = Math.sin(el), F = H / 2 / Math.tan(fov / 2);
    const cx = W * (.5 + cur.ox / 2), cy = H * (.5 - (cur.oy - (1 - cur.show) * 2.6) / 2), sw = still ? 0 : Math.sin(tm * .55) * .045;
    const eye = p => { const k = p[1] < 0 ? Math.pow(Math.max(p[1] + 5, 0) / 5, 2) : 1 + p[1] * .4, X = p[0] + sw * k - .16 * Math.sin(Math.max(-p[1], 0) * .55), Y = p[1] - .42, Z = p[2]; const x = X * ca - Z * sa, z = X * sa + Z * ca; return [x, Y * ce - z * se, dist - (Y * se + z * ce)]; };
    const pr = p => { const e = eye(p), k = F / e[2]; return [cx + e[0] * k, cy - e[1] * k, e[2]]; };
    const lum = mix(.74, 1, day), warm = blend([.80, .86, 1], [1, 1, 1], day), tint = v => css(v.map((q, i) => q * lum * warm[i]));
    const list = parts.map(p => { const o = sm3(p[8], p[8] + p[9], cur.bloom); return { p, o, z: eye(point(p, 0, p[11] === 2 ? .5 : .62, o))[2] }; });
    list.push({ stem: 1, z: eye([0, -1.2, 0])[2] + .02 }); list.sort((a, b) => b.z - a.z);
    c.lineJoin = c.lineCap = 'round';
    for (const { p, o, stem } of list) {
      if (stem) { c.strokeStyle = tint([.25, .45, .27]); c.lineWidth = F / dist * .11; c.beginPath(); for (let y = 0; y > -6; y -= .3) { const q = pr([0, y, 0]); c.lineTo(q[0], q[1]); } c.stroke(); continue; }
      const ty = p[11], a = pr(point(p, 0, 0, o)), b = pr(point(p, 0, 1, o));
      if (ty === 3) { if (o < .25) continue; c.strokeStyle = tint([.99, .72, .47]); c.lineWidth = F / dist * .014; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); c.fillStyle = tint([1, .78, .20]); c.beginPath(); c.arc(b[0], b[1], F / dist * .034, 0, TAU); c.fill(); continue; }
      c.beginPath();
      const pt = (s, t, i) => { const q = pr(point(p, s, t, o)); i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]); };
      for (let i = 0; i <= 10; i++) pt(-1, i / 10, i); for (let i = 1; i < 12; i++) pt(-1 + i / 6, 1, 1); for (let i = 10; i >= 0; i--) pt(1, i / 10, 1);
      c.closePath(); g = c.createLinearGradient(a[0], a[1], b[0] + .01, b[1] + .01);
      if (ty === 0) {
        // лицом к нам лепесток светлее, изнанка и глубина темнее
        const m = eye(point(p, 0, .55, o)), e = eye(point(p, 0, .95, o)), sh = clamp(.80 + p[1] * .12 + (m[0] + e[0]) * .10 + p[10] * .08, .66, 1.06), f = q => q.map(v => v * sh);
        g.addColorStop(0, tint(f(blend([.80, .16, .26], [1, .74, .50], o * .35)))); g.addColorStop(.5, tint(f(blend([.90, .30, .34], [.98, .46, .40], o)))); g.addColorStop(1, tint(f(blend([.97, .48, .44], [1, .72, .60], o * (.55 + p[1] * .45)))));
        c.strokeStyle = tint(f([.86, .33, .35]));
      } else if (ty === 1) { const inner = p[1] < .1; g.addColorStop(0, tint(inner ? [.60, .68, .34] : [.27, .45, .26])); g.addColorStop(1, tint(inner ? [.90, .52, .50] : [.45, .42, .30])); c.strokeStyle = tint([.20, .36, .22]); }
      else { g.addColorStop(0, tint([.15, .35, .24])); g.addColorStop(1, tint([.32, .56, .34])); c.strokeStyle = tint([.13, .31, .21]); }
      c.fillStyle = g; c.fill(); c.lineWidth = F / dist * .006; c.stroke();
      if (ty === 2) { c.beginPath(); c.strokeStyle = tint([.48, .66, .44]); for (let i = 0; i <= 8; i++) pt(0, i / 8, i); c.stroke(); }
    }
  }

  window.Scene = {
    init(canvas) {
      cv = canvas;
      try {
        gl = cv.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
        if (!gl) throw new Error('no webgl2');
        build(); ok = true;
        cv.addEventListener('webglcontextlost', e => { e.preventDefault(); ok = false; });
        cv.addEventListener('webglcontextrestored', () => { W = H = 1; build(); ok = true; });
      } catch (e) { console.warn('WebGL недоступен, рисую без 3D:', e.message); ok = false; flat = cv.getContext('2d'); }
      return ok;
    },
    get ok() { return ok; }, get flat() { return !!flat; },
    cur, goal,
    aim(o) { Object.assign(goal, o); },
    snap() { Object.assign(cur, goal); },
    step(dt) {
      time += dt;
      for (const k in goal) cur[k] += (goal[k] - cur[k]) * (1 - Math.exp(-dt * (speed[k] || 6)));
    },
    draw() { if (ok) draw(); else if (flat) draw2d(); },
    setTime(t) { time = t; },
    get quality() { return quality; }, set quality(q) { quality = clamp(q, .5, 1); },
    skyColor(t) { return palette(t).c; },
  };
})();
