/* Мини-игра «Собери букет»: шмель бросает цветы в вазу, одинаковые сливаются в больший. */
(() => {
  'use strict';
  const TAU = Math.PI * 2, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, k) => a + (b - a) * k;

  /* ---------- физика ---------- */
  const W = 420, H = 640, L = 15, R = W - 15, RIM = 118, FLOOR = H - 21, CORNER = 34;
  const RAD = [16, 21, 27, 34, 42, 50, 60, 71, 85, 104];

  class World {
    constructor(rand = Math.random) { this.rand = rand; this.reset(); }
    reset() { this.b = []; this.score = 0; this.seen = 0; this.shakes = 3; this.full = 0; this.dead = false; this.id = 1; this.next = 0; this.held = 0; this.events = []; this.drops = 0; }
    pick() {
      // сначала только мелочь, потом до космеи; редкость растёт с размером
      const top = this.drops < 6 ? 2 : this.drops < 16 ? 3 : 4, w = [4.4, 4, 3.4, 2.8, 2].slice(0, top + 1);
      let r = this.rand() * w.reduce((a, b) => a + b); for (let i = 0; i < w.length; i++) if ((r -= w[i]) < 0) return i; return 0;
    }
    add(t, x, y, vy = 0) {
      const o = { id: this.id++, t, x, y, px: x, py: y, vx: 0, vy, a: this.rand() * TAU, w: 0, r: RAD[t], g: 1, age: 0, blink: this.rand() * 5, hit: false, over: 0 };
      this.b.push(o); return o;
    }
    drop(x) {
      const r = RAD[this.held], o = this.add(this.held, clamp(x, L + r + 1, R - r - 1), RIM - 46, 120);
      this.drops++; this.held = this.next; this.next = this.pick(); return o;
    }
    shake() {
      if (!this.shakes || this.dead) return false; this.shakes--;
      for (const o of this.b) { o.vx += (this.rand() - .5) * 900; o.vy -= 260 + this.rand() * 420; o.w += (this.rand() - .5) * 14; }
      return true;
    }
    step(dt) {
      const N = 8, h = dt / N, b = this.b;
      for (const o of b) { o.age += dt; if (o.g < 1) { o.g = Math.min(1, o.g + dt * 5.5); } o.r = RAD[o.t] * (.62 + .38 * o.g); }
      for (let n = 0; n < N; n++) {
        const con = [];
        for (const o of b) { o.vy += 1500 * h; o.px = o.x; o.py = o.y; o.x += o.vx * h; o.y += o.vy * h; }
        for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) {
          const p = b[i], q = b[j], dx = q.x - p.x, dy = q.y - p.y, s = p.r + q.r, d2 = dx * dx + dy * dy;
          if (d2 >= s * s) continue;
          if (p.t === q.t && p.g >= .5 && q.g >= .5) { p.hit = q.hit = true; continue; } // сейчас сольются, не расталкиваем
          const d = Math.sqrt(d2) || .01, nx = dx / d, ny = dy / d, mp = 1 / (RAD[p.t] ** 2), mq = 1 / (RAD[q.t] ** 2), pen = Math.min(s - d, 2) * .8, m = mp + mq;
          p.x -= nx * pen * mp / m; p.y -= ny * pen * mp / m; q.x += nx * pen * mq / m; q.y += ny * pen * mq / m;
          con.push([p, q, nx, ny, mp / m, mq / m]); p.hit = q.hit = true;
        }
        for (const o of b) {
          const r = o.r;
          if (o.x < L + r) { o.x = L + r; con.push([o, null, -1, 0]); }
          if (o.x > R - r) { o.x = R - r; con.push([o, null, 1, 0]); }
          if (o.y > FLOOR - r) { o.y = FLOOR - r; con.push([o, null, 0, 1]); o.hit = true; }
          if (r < CORNER && o.y > FLOOR - CORNER) for (const cx of [L + CORNER, R - CORNER]) {
            const dx = o.x - cx, dy = o.y - (FLOOR - CORNER), d = Math.hypot(dx, dy);
            if ((cx < W / 2 ? dx < 0 : dx > 0) && d > CORNER - r) { const k = (CORNER - r) / d; o.x = cx + dx * k; o.y = FLOOR - CORNER + dy * k; }
          }
        }
        for (const o of b) { o.vx = clamp((o.x - o.px) / h, -1500, 1500); o.vy = clamp((o.y - o.py) / h, -1500, 1500); }
        for (const [p, q, nx, ny, kp, kq] of con) { // трение и вращение
          const tx = -ny, ty = nx;
          if (!q) { const v = p.vx * tx + p.vy * ty + p.w * p.r, f = v * .16; p.vx -= tx * f; p.vy -= ty * f; p.w -= f * 1.1 / p.r; continue; }
          const v = (p.vx - q.vx) * tx + (p.vy - q.vy) * ty + p.w * p.r + q.w * q.r, f = v * .10;
          p.vx -= tx * f * kp; p.vy -= ty * f * kp; q.vx += tx * f * kq; q.vy += ty * f * kq; p.w -= f * kp / p.r; q.w -= f * kq / q.r;
        }
        for (const o of b) { o.vx *= .9994; o.vy *= .9994; o.w *= .997; o.a += o.w * h; }
      }
      this.merge();
      // ваза полна, если спокойный цветок долго торчит над краем
      this.full = 0;
      if (!this.dead) for (const o of b) {
        const out = o.hit && o.age > .9 && o.y - o.r < RIM; o.over = out ? o.over + dt : Math.max(0, o.over - dt * 2);
        this.full = Math.max(this.full, o.over / 2.2); if (o.over > 2.2) { this.dead = true; this.events.push({ k: 'dead' }); break; }
      }
    }
    merge() {
      const b = this.b;
      for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) {
        const p = b[i], q = b[j]; if (p.t !== q.t || p.g < .5 || q.g < .5) continue;
        const s = p.r + q.r + 1.2; if ((p.x - q.x) ** 2 + (p.y - q.y) ** 2 > s * s) continue;
        const x = (p.x + q.x) / 2, y = (p.y + q.y) / 2, t = p.t + 1;
        b.splice(j, 1); b.splice(i, 1);
        const pts = (t * (t + 1)) / 2; this.score += pts;
        let first = false;
        if (t < RAD.length) {
          const o = this.add(t, x, y); o.g = 0; o.r = RAD[t] * .62; o.hit = true; o.a = p.a;
          for (const c of b) if (c !== o) { const d = Math.hypot(c.x - x, c.y - y); if (d < RAD[t] * 1.7) { c.vx += (c.x - x) / d * 60; c.vy += (c.y - y) / d * 60 - 20; } }
        }
        this.events.push({ k: 'merge', x, y, t, pts, first });
        return this.merge();
      }
    }
    save() { return { v: 1, score: this.score, shakes: this.shakes, next: this.next, held: this.held, drops: this.drops, b: this.b.map(o => [o.t, Math.round(o.x * 10) / 10, Math.round(o.y * 10) / 10, Math.round(o.a * 100) / 100]) }; }
    load(s) {
      this.reset(); Object.assign(this, { score: s.score | 0, shakes: s.shakes | 0, next: clamp(s.next | 0, 0, 4), held: clamp(s.held | 0, 0, 4), drops: s.drops | 0 });
      for (const [t, x, y, a] of s.b) if (RAD[t] && isFinite(x + y)) { const o = this.add(t, x, y); o.a = a || 0; o.hit = true; }
    }
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { World, RAD, W, H, L, R, RIM, FLOOR }; return; }

  /* ---------- рисунки цветов ---------- */
  const T = window.TEXTS, tie = s => window.tie ? window.tie(s) : s, $ = s => document.querySelector(s);
  function ring(c, n, r0, r1, w, c0, c1, o = {}) {
    const g = c.createRadialGradient(0, 0, r0 * .6, 0, 0, r1); g.addColorStop(0, c0); g.addColorStop(1, c1);
    c.lineJoin = 'round';
    for (let i = 0; i < n; i++) {
      c.save(); c.rotate((o.rot || 0) + i / n * TAU);
      const s = r1 * (1 - (o.vary || 0) * ((i * 7 % 5) / 5)), q = o.shape;
      c.beginPath(); c.moveTo(0, -r0);
      if (q === 'point') { c.bezierCurveTo(w, -mix(r0, s, .3), w * .8, -mix(r0, s, .72), 0, -s); c.bezierCurveTo(-w * .8, -mix(r0, s, .72), -w, -mix(r0, s, .3), 0, -r0); }
      else if (q === 'notch') { c.bezierCurveTo(w * .7, -mix(r0, s, .35), w * 1.15, -s * .95, w * .42, -s); c.quadraticCurveTo(w * .15, -s * 1.0, 0, -s * .92); c.quadraticCurveTo(-w * .15, -s, -w * .42, -s); c.bezierCurveTo(-w * 1.15, -s * .95, -w * .7, -mix(r0, s, .35), 0, -r0); }
      else { c.bezierCurveTo(w * .75, -mix(r0, s, .2), w * 1.3, -s, 0, -s); c.bezierCurveTo(-w * 1.3, -s, -w * .75, -mix(r0, s, .2), 0, -r0); }
      c.fillStyle = g; c.fill(); c.strokeStyle = o.line || 'rgba(60,0,30,.22)'; c.lineWidth = o.lw || r1 * .018; c.stroke();
      if (o.vein) { c.strokeStyle = o.vein; c.lineWidth = r1 * .014; c.beginPath(); for (const k of [-.28, 0, .28]) { c.moveTo(w * k * .4, -mix(r0, s, .2)); c.quadraticCurveTo(w * k, -mix(r0, s, .5), w * k * 1.3, -mix(r0, s, .8)); } c.stroke(); }
      c.restore();
    }
  }
  const disc = (c, r, a, b) => { const g = c.createRadialGradient(-r * .3, -r * .35, r * .1, 0, 0, r); g.addColorStop(0, a); g.addColorStop(1, b); c.fillStyle = g; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill(); };
  const dots = (c, n, r, s, col) => { c.fillStyle = col; for (let i = 0; i < n; i++) { const a = i * 2.39996, q = Math.sqrt((i + .5) / n) * r; c.beginPath(); c.arc(Math.cos(a) * q, Math.sin(a) * q, s, 0, TAU); c.fill(); } };
  function face(c, r, sleep, dark = '#3a1a26', blush = 'rgba(240,80,90,.45)') {
    c.fillStyle = blush; for (const s of [-1, 1]) { c.beginPath(); c.ellipse(s * r * .62, r * .2, r * .17, r * .11, 0, 0, TAU); c.fill(); }
    c.fillStyle = c.strokeStyle = dark; c.lineWidth = r * .1; c.lineCap = 'round';
    for (const s of [-1, 1]) {
      c.beginPath();
      if (sleep) { c.arc(s * r * .38, -r * .1, r * .15, .15 * Math.PI, .85 * Math.PI); c.stroke(); }
      else { c.ellipse(s * r * .38, -r * .06, r * .115, r * .15, 0, 0, TAU); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(s * r * .38 + r * .035, -r * .12, r * .045, 0, TAU); c.fill(); c.fillStyle = dark; }
    }
    c.beginPath(); c.arc(0, r * .16, r * .17, .12 * Math.PI, .88 * Math.PI); c.stroke();
  }
  // каждый рисунок строится в круге радиуса 100
  const ART = [
    (c, z) => { ring(c, 5, 8, 100, 60, '#8fc4f5', '#4c86dc', { line: 'rgba(20,40,120,.3)' }); ring(c, 5, 6, 58, 13, '#fff', 'rgba(255,255,255,.5)', { shape: 'point', line: 'transparent' }); disc(c, 36, '#ffe780', '#f7b92e'); face(c, 34, z); },
    (c, z) => { ring(c, 5, 6, 100, 66, '#ffb300', '#ffe14d', { line: 'rgba(170,90,0,.35)', vein: 'rgba(210,120,0,.25)', rot: .3 }); ring(c, 5, 4, 74, 40, '#ffa000', '#ffd22e', { rot: .93, line: 'rgba(170,90,0,.25)' }); disc(c, 40, '#e9ec7a', '#b4c23c'); face(c, 37, z); },
    (c, z) => { ring(c, 2, 8, 100, 62, '#5b2ea6', '#7c4bd6', { rot: .62 - TAU / 5 * .5 + .02, line: 'rgba(30,0,70,.35)' }); ring(c, 6, 6, 100, 58, '#b38bf0', '#7443cb', { rot: Math.PI / 6, line: 'rgba(30,0,70,.32)', vein: 'rgba(50,10,110,.35)' }); ring(c, 6, 6, 60, 12, '#fff3b0', 'rgba(255,240,170,0)', { shape: 'point', line: 'transparent', rot: Math.PI / 6 }); disc(c, 37, '#fff0a0', '#ffc83a'); face(c, 35, z); },
    (c, z) => { ring(c, 15, 20, 100, 17, '#dfe6ef', '#f4f7fb', { rot: .2, line: 'rgba(70,90,130,.28)' }); ring(c, 15, 20, 97, 17, '#eef1f6', '#ffffff', { line: 'rgba(70,90,130,.3)' }); disc(c, 40, '#ffdf57', '#f2a31b'); dots(c, 40, 37, 2.4, 'rgba(190,100,0,.35)'); face(c, 36, z); },
    (c, z) => { ring(c, 8, 10, 100, 44, '#ff8cc4', '#e2479a', { shape: 'notch', line: 'rgba(120,0,70,.32)', vein: 'rgba(150,0,90,.28)' }); ring(c, 8, 8, 52, 10, '#ffd3ea', 'rgba(255,200,230,0)', { shape: 'point', line: 'transparent' }); disc(c, 34, '#ffe36a', '#f4ae24'); dots(c, 26, 31, 2.4, 'rgba(180,90,0,.35)'); face(c, 32, z); },
    (c, z) => { ring(c, 4, 6, 100, 92, '#b3121f', '#ee3d2f', { line: 'rgba(90,0,10,.4)', vein: 'rgba(110,0,10,.25)' }); ring(c, 4, 6, 92, 74, '#96101d', '#f6513c', { rot: Math.PI / 4, line: 'rgba(90,0,10,.4)', vein: 'rgba(110,0,10,.25)' }); ring(c, 4, 10, 54, 20, '#2b0a18', 'rgba(43,10,24,.55)', { rot: Math.PI / 4, line: 'transparent' }); for (let i = 0; i < 26; i++) { c.save(); c.rotate(i / 26 * TAU); c.fillStyle = '#2b0a18'; c.fillRect(-.8, -45, 1.6, 14); c.beginPath(); c.arc(0, -46, 3.1, 0, TAU); c.fill(); c.restore(); } disc(c, 33, '#dbe7a2', '#9dbb62'); face(c, 32, z); },
    (c, z) => { ring(c, 18, 30, 100, 16, '#e88a00', '#ffb400', { shape: 'point', rot: .17, line: 'rgba(130,60,0,.35)' }); ring(c, 18, 30, 98, 16, '#ffad0a', '#ffd52e', { shape: 'point', line: 'rgba(150,70,0,.38)' }); disc(c, 50, '#8a4b20', '#4d240f'); dots(c, 90, 47, 2.3, 'rgba(255,190,90,.28)'); disc(c, 35, '#a86231', '#7a3f1a'); face(c, 34, z, '#2a0f05', 'rgba(255,130,90,.55)'); },
    (c, z) => { const col = ['#8fb0f2', '#a89cf0', '#c3a4f2', '#9cc4f5', '#b7b3f6']; disc(c, 95, '#a9b6f0', '#8b96de'); for (let i = 60; i--;) { const a = i * 2.39996, q = Math.sqrt((i + .5) / 60) * 86; c.save(); c.translate(Math.cos(a) * q, Math.sin(a) * q); c.scale(.17, .17); ring(c, 4, 4, 100, 62, col[i % 5], i % 2 ? '#dfe3ff' : '#f0dcff', { rot: i, line: 'rgba(50,40,130,.4)', lw: 4 }); c.fillStyle = '#fff7c8'; c.beginPath(); c.arc(0, 0, 14, 0, TAU); c.fill(); c.restore(); } c.globalAlpha = .82; disc(c, 40, '#e9e4ff', '#c9c2f7'); c.globalAlpha = 1; face(c, 38, z); },
    (c, z) => { [[20, 100, 17, '#6d0f3c', '#c2275f'], [18, 86, 16, '#7d1444', '#d23a6c'], [16, 72, 15, '#8c1a4c', '#e0507b'], [13, 58, 14, '#9c2354', '#ec6b8c'], [10, 46, 13, '#b03060', '#f58a9f']].forEach(([n, r, w, a, b], i) => ring(c, n, r * .3, r, w, a, b, { rot: i * .21, line: 'rgba(60,0,25,.42)', shape: 'point' })); disc(c, 30, '#ffc0c4', '#f0869a'); face(c, 29, z); },
    (c, z) => { [[8, 100, 50, '#f0514f', '#ffb49b'], [8, 88, 46, '#ea4650', '#ffa58f'], [7, 74, 42, '#e23f4c', '#ff9583'], [6, 60, 38, '#d93a4a', '#fb8176']].forEach(([n, r, w, a, b], i) => ring(c, n, r * .15, r, w, a, b, { rot: i * .47, shape: i % 2 ? '' : 'notch', vary: .06, line: 'rgba(130,10,40,.32)', vein: 'rgba(160,20,50,.14)' })); for (let i = 0; i < 30; i++) { c.save(); c.rotate(i / 30 * TAU + (i % 3) * .05); c.fillStyle = '#ffd98a'; c.fillRect(-.7, -38 - i % 3 * 3, 1.4, 14); c.fillStyle = '#ffc21f'; c.beginPath(); c.ellipse(0, -40 - i % 3 * 3, 2.6, 4, 0, 0, TAU); c.fill(); c.restore(); } disc(c, 28, '#ffe3c9', '#fdb79a'); face(c, 27, z); },
  ];
  let sprites = [];
  function paint(t, px, sleep, sil) {
    const cv = document.createElement('canvas'); cv.width = cv.height = Math.ceil(px * 2 + 4); const c = cv.getContext('2d');
    c.translate(cv.width / 2, cv.height / 2); c.scale(px / 100, px / 100); ART[t](c, sleep);
    if (sil) { c.globalCompositeOperation = 'source-in'; c.fillStyle = sil; c.fillRect(-200, -200, 400, 400); }
    return cv;
  }

  /* ---------- звук: тихая музыкальная шкатулка ---------- */
  let ac = null, sound = true;
  const NOTES = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51, 1567.98, 1760];
  function ping(f, when = 0, vol = .11, len = 1.1) {
    if (!sound) return;
    try {
      ac ||= new (window.AudioContext || window.webkitAudioContext)(); if (ac.state !== 'running') ac.resume();
      const t = ac.currentTime + when;
      [[1, 1], [2.01, .35], [4.1, .12]].forEach(([k, v]) => {
        const o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine'; o.frequency.value = f * k;
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol * v, t + .008); g.gain.exponentialRampToValueAtTime(.0001, t + len / k);
        o.connect(g).connect(ac.destination); o.start(t); o.stop(t + len);
      });
    } catch { /* без звука тоже можно */ }
  }

  /* ---------- игра ---------- */
  const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* приватный режим */ } } };
  const cv = $('#board'), c = cv.getContext('2d'), world = new World(), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let open = false, k = 1, bee = W / 2, aim = W / 2, wait = 0, fx = [], pops = [], time = 0, found = new Set(store.get('buket-found', [])), best = store.get('buket-best', 0), chain = 0, chainT = 0, tilt = 0, pressing = false, lean = 0;
  sound = store.get('buket-sound', true);

  const note = $('#note'), slots = $('#slots'), over = $('#over');
  function say(t) {
    note.replaceChildren();
    if (t == null) { const b = document.createElement('span'); b.textContent = tie(matchMedia('(max-width:700px),(max-aspect-ratio:1/1)').matches ? 'Бросай цветы в вазу: два одинаковых превращаются в новый' : 'Здесь будут появляться записки'); note.append(b); return; }
    const f = T.flowers[t], b = document.createElement('b'), s = document.createElement('span'); b.textContent = f.name; (window.writeText || ((e, t) => { e.textContent = t; }))(s, f.note); note.append(b, s);
    note.classList.remove('pop'); void note.offsetWidth; note.classList.add('pop');
  }
  function shelf() {
    slots.replaceChildren(...ART.map((_, t) => {
      const li = document.createElement('li'), b = document.createElement('button'), has = found.has(t);
      b.type = 'button'; b.disabled = !has; b.setAttribute('aria-label', has ? `${T.flowers[t].name}: прочитать записку` : 'Ещё не собран'); if (has) b.title = T.flowers[t].name;
      b.append(paint(t, 58, false, has ? '' : 'rgba(14,51,48,.20)')); b.onclick = () => { say(t); ping(NOTES[t], 0, .07); }; li.append(b); return li;
    }));
  }
  function hud() {
    $('#score').textContent = world.score; $('#best').textContent = best; $('#shakes').textContent = world.shakes; $('#shake').disabled = !world.shakes || world.dead;
    const n = $('#next'), x = n.getContext('2d'); x.clearRect(0, 0, 88, 88); const r = mix(20, 42, world.next / 4); x.drawImage(paint(world.next, r), 44 - r - 2, 44 - r - 2);
  }
  function discover(t) {
    if (!found.has(t)) { found.add(t); store.set('buket-found', [...found]); shelf(); }
    if (!(world.seen & (1 << t))) { world.seen |= 1 << t; say(t); if (t === RAD.length - 1) win(); }
  }
  function panel(title, text, btn, letter) {
    over.querySelector('h2').textContent = tie(title); over.querySelector('p').textContent = tie(text); $('#overMain').textContent = btn;
    $('#overLetter').textContent = T.toLetter; $('#overLetter').hidden = !letter; over.hidden = false;
  }
  function win() {
    for (let i = 0; i < (still ? 0 : 90); i++) fx.push(petal(W / 2 + (Math.random() - .5) * 200, 300, 9, 420));
    [0, 2, 4, 5, 7, 9].forEach((n, i) => ping(NOTES[n], .12 + i * .13, .1, 1.8));
    setTimeout(() => { if (!world.dead) panel(T.winTitle, T.winText, 'Играть дальше', true); }, 1500);
  }
  function restart() { world.reset(); world.held = world.pick(); world.next = world.pick(); over.hidden = true; fx = []; pops = []; say(null); hud(); keep(); }
  function keep() { store.set('buket-game', world.dead ? null : world.save()); }
  const petal = (x, y, s, v) => { const a = Math.random() * TAU, q = v * (.35 + Math.random() * .65); return { x, y, vx: Math.cos(a) * q, vy: Math.sin(a) * q - v * .3, a, w: (Math.random() - .5) * 9, s: s * (.6 + Math.random() * .7), l: 1, d: .7 + Math.random() * .5, c: '#ff9a86' }; };
  const TINT = ['#7db2f0', '#ffd23f', '#9a6be4', '#ffffff', '#f26fb4', '#f2493a', '#ffc21f', '#b7b3f6', '#d23a6c', '#ff9a86'];

  function size() {
    const d = Math.min(devicePixelRatio || 1, 2.5), w = Math.round(cv.clientWidth * d); if (!w) return;
    const h = Math.round(w * H / W); if (cv.width === w && cv.height === h && sprites.length) return;
    cv.width = w; cv.height = h; k = w / W; sprites = ART.map((_, t) => [paint(t, RAD[t] * k, false), paint(t, RAD[t] * k, true)]);
  }
  function drop() {
    if (wait > 0 || world.dead || !over.hidden) return;
    const t = world.held; world.drop(bee); wait = .46; ping(196 + t * 12, 0, .05, .25); discover(t); hud(); keep();
  }

  function stamp(t, x, y, r, a, sleep) { const s = sprites[t][sleep ? 1 : 0], q = r / RAD[t] * s.width / k; c.save(); c.translate(x, y); c.rotate(a); c.drawImage(s, -q / 2, -q / 2, q, q); c.restore(); }
  function drawBee(x, y, t) {
    const f = still ? .5 : Math.sin(t * 55); c.save(); c.translate(x, y); c.rotate(clamp(lean, -.35, .35));
    c.fillStyle = 'rgba(255,255,255,.72)'; c.strokeStyle = 'rgba(40,70,90,.35)'; c.lineWidth = 1;
    for (const s of [-1, 1]) { c.save(); c.translate(s * 5, -13); c.rotate(s * (.75 + f * .35)); c.beginPath(); c.ellipse(0, -11, 7, 13, 0, 0, TAU); c.fill(); c.stroke(); c.restore(); }
    c.save(); c.beginPath(); c.ellipse(0, 0, 21, 15.5, 0, 0, TAU); c.fillStyle = '#ffc93c'; c.fill(); c.clip();
    c.fillStyle = '#3a2118'; for (const q of [-17, -6]) c.fillRect(q, -20, 6.5, 40);
    c.fillStyle = 'rgba(255,255,255,.35)'; c.beginPath(); c.ellipse(0, -9, 16, 4, 0, 0, TAU); c.fill(); c.restore();
    c.strokeStyle = '#3a2118'; c.lineWidth = 1.7; c.lineCap = 'round'; c.beginPath(); c.moveTo(13, -12); c.quadraticCurveTo(15, -21, 21, -21); c.moveTo(17, -9); c.quadraticCurveTo(22, -16, 27, -14); c.stroke();
    c.fillStyle = '#3a2118'; c.beginPath(); c.arc(9, -2, 2.3, 0, TAU); c.arc(16.5, -2, 2.1, 0, TAU); c.fill(); c.beginPath(); c.arc(12.8, 2, 2.6, .15 * Math.PI, .85 * Math.PI); c.stroke();
    c.fillStyle = 'rgba(240,90,80,.5)'; c.beginPath(); c.arc(5.5, 3.4, 2.4, 0, TAU); c.arc(18.4, 3, 2, 0, TAU); c.fill(); c.restore();
  }
  const jar = (i = 0) => { const l = L - i, r = R + i, f = FLOOR + i, q = CORNER + i; c.beginPath(); c.moveTo(l, RIM - 4); c.lineTo(l, f - q); c.arcTo(l, f, l + q, f, q); c.lineTo(r - q, f); c.arcTo(r, f, r, f - q, q); c.lineTo(r, RIM - 4); };

  function render() {
    c.setTransform(k, 0, 0, k, 0, 0); c.clearRect(0, 0, W, H);
    c.save(); if (tilt > 0) c.translate(Math.sin(time * 60) * tilt * 7, 0);
    // задняя стенка вазы
    jar(4); c.closePath(); let g = c.createLinearGradient(L, 0, R, 0); g.addColorStop(0, 'rgba(255,255,255,.62)'); g.addColorStop(.18, 'rgba(255,255,255,.36)'); g.addColorStop(.85, 'rgba(255,255,255,.30)'); g.addColorStop(1, 'rgba(255,255,255,.60)'); c.fillStyle = g; c.fill();
    c.fillStyle = 'rgba(12,46,44,.16)'; c.beginPath(); c.ellipse(W / 2, H - 9, W * .44, 7, 0, 0, TAU); c.fill();
    // прицел
    const r = RAD[world.held];
    if (!world.dead && over.hidden) {
      const x = clamp(bee, L + r + 1, R - r - 1), ready = clamp(1 - wait / .3);
      let y = FLOOR; for (const o of world.b) { const dx = Math.abs(o.x - x), s = o.r + r; if (dx < s) y = Math.min(y, o.y - Math.sqrt(s * s - dx * dx) + r); }
      c.strokeStyle = 'rgba(140,24,56,.38)'; c.lineWidth = 2; c.setLineDash([1, 9]); c.lineCap = 'round'; c.beginPath(); c.moveTo(x, RIM - 40 + r); c.lineTo(x, Math.max(RIM, y)); c.stroke(); c.setLineDash([]);
      const bob = still ? 0 : Math.sin(time * 5) * 2;
      if (ready > 0) stamp(world.held, x, RIM - 46 + bob * .6 - (r > 40 ? r - 40 : 0) * .4, r * (.6 + .4 * ready), lean * .6, false);
      drawBee(x, Math.max(20, RIM - 46 - r - 10) + bob, time);
    }
    // цветы
    for (const o of world.b) { c.fillStyle = 'rgba(12,46,44,.13)'; c.beginPath(); c.arc(o.x + 1.5, o.y + 6, o.r * .86, 0, TAU); c.fill(); }
    for (const o of world.b) {
      const pop = o.g < 1 ? 1 + Math.sin(o.g * Math.PI) * .16 : 1, sleepy = ((time + o.blink) % (3.4 + o.blink * .5)) < .16 || world.dead || over.hidden === false;
      stamp(o.t, o.x, o.y, o.r * pop, o.a, sleepy);
    }
    // стекло поверх
    if (world.full > .08) { c.strokeStyle = `rgba(200,30,60,${clamp(world.full * 1.4)})`; c.lineWidth = 2.5; c.setLineDash([8, 8]); c.beginPath(); c.moveTo(L + 6, RIM); c.lineTo(R - 6, RIM); c.stroke(); c.setLineDash([]); }
    jar(4); c.strokeStyle = 'rgba(255,255,255,.92)'; c.lineWidth = 7; c.lineCap = 'round'; c.stroke(); jar(8); c.strokeStyle = 'rgba(12,70,66,.32)'; c.lineWidth = 1.4; c.stroke();
    c.strokeStyle = '#fff'; c.lineWidth = 9; c.beginPath(); c.moveTo(L - 9, RIM - 6); c.lineTo(L + 3, RIM - 6); c.moveTo(R - 3, RIM - 6); c.lineTo(R + 9, RIM - 6); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 6; c.beginPath(); c.moveTo(L + 13, RIM + 34); c.lineTo(L + 13, FLOOR - 150); c.moveTo(L + 13, FLOOR - 128); c.lineTo(L + 13, FLOOR - 108); c.stroke();
    c.restore();
    // лепестки и очки
    for (const p of fx) { c.save(); c.globalAlpha = clamp(p.l * 1.6); c.translate(p.x, p.y); c.rotate(p.a); c.scale(1, .55 + .4 * Math.sin(p.a * 1.7)); c.fillStyle = p.c; c.beginPath(); c.moveTo(-p.s, 0); c.quadraticCurveTo(0, -p.s * 1.1, p.s, 0); c.quadraticCurveTo(0, p.s * .8, -p.s, 0); c.fill(); c.restore(); }
    c.textAlign = 'center';
    for (const p of pops) { c.globalAlpha = clamp(p.l * 2); c.font = `700 ${p.s}px "Bona Nova",serif`; c.lineWidth = 5; c.strokeStyle = 'rgba(255,255,255,.9)'; c.strokeText(p.t, p.x, p.y); c.fillStyle = '#8c1838'; c.fillText(p.t, p.x, p.y); }
    c.globalAlpha = 1;
  }

  let acc = 0;
  window.Game = {
    open() {
      open = true; size(); shelf();
      if (!world.held && !world.next && !world.b.length) {
        const s = store.get('buket-game', null); let good = false;
        if (s && s.v === 1 && Array.isArray(s.b) && s.b.length) try { world.load(s); world.b.forEach(o => { world.seen |= 1 << o.t; }); good = true; } catch { /* испорченное сохранение */ }
        if (!good) { world.reset(); world.held = world.pick(); world.next = world.pick(); }
        say(null);
      }
      hud();
    },
    close() { if (open) keep(); open = false; },
    frame(dt) {
      if (!open) return; size(); time += dt;
      const pb = bee; bee += (clamp(aim, L + RAD[world.held] + 1, R - RAD[world.held] - 1) - bee) * (1 - Math.exp(-dt * (pressing ? 26 : 16))); lean += ((bee - pb) * .06 - lean) * .2;
      wait = Math.max(0, wait - dt); tilt = Math.max(0, tilt - dt * 1.6); chainT -= dt; if (chainT < 0) chain = 0;
      acc = Math.min(acc + dt, .05); while (acc >= 1 / 60) { world.step(1 / 60); acc -= 1 / 60; }
      for (const e of world.events.splice(0)) {
        if (e.k === 'merge') {
          chain++; chainT = 1.1; const t = Math.min(e.t, 9);
          ping(NOTES[t], 0, .1); if (chain > 1) ping(NOTES[(t + 2) % 10], .08, .07);
          if (!still) for (let i = 0; i < 7 + t * 2; i++) { const p = petal(e.x, e.y, 3 + t * .7, 90 + t * 26); p.c = TINT[t]; fx.push(p); }
          pops.push({ x: e.x, y: e.y, t: chain > 2 ? `+${e.pts}, подряд ${chain}` : `+${e.pts}`, s: 17 + t * 2, l: 1 });
          if (e.t < RAD.length) discover(e.t);
          if (world.score > best) { best = world.score; store.set('buket-best', best); } hud(); keep();
        } else if (e.k === 'dead') { keep(); hud(); setTimeout(() => { if (world.dead) panel(T.overTitle, T.overText, 'Поставить новую', false); }, 700); }
      }
      fx = fx.filter(p => (p.l -= dt / p.d) > 0); for (const p of fx) { p.vy += 260 * dt; p.vx *= .985; p.vy *= .985; p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.w * dt; }
      pops = pops.filter(p => (p.l -= dt / 1.1) > 0); for (const p of pops) p.y -= 34 * dt;
      render();
    },
    world,
  };

  /* ---------- управление ---------- */
  const at = e => { const b = cv.getBoundingClientRect(); return (e.clientX - b.left) / b.width * W; };
  cv.addEventListener('pointerdown', e => { pressing = true; aim = at(e); if (e.pointerType !== 'mouse') cv.setPointerCapture?.(e.pointerId); });
  cv.addEventListener('pointermove', e => { aim = at(e); });
  cv.addEventListener('pointerup', e => { if (!pressing) return; pressing = false; aim = at(e); bee = clamp(aim, L + RAD[world.held] + 1, R - RAD[world.held] - 1); drop(); });
  cv.addEventListener('pointercancel', () => { pressing = false; });
  addEventListener('keydown', e => {
    if (!open || e.target.closest('button,a')) return;
    if (e.key === 'ArrowLeft') aim = Math.max(L, aim - 22); else if (e.key === 'ArrowRight') aim = Math.min(R, aim + 22); else if (e.key === ' ' || e.key === 'ArrowDown') { if (!e.repeat) drop(); } else return;
    e.preventDefault();
  });
  $('#shake').onclick = () => { if (world.shake()) { tilt = 1; [0, 3, 1, 4].forEach((n, i) => ping(NOTES[n], i * .06, .05, .4)); hud(); keep(); } };
  // «Заново» посреди игры просит нажать второй раз, чтобы не потерять букет случайно
  let sure = 0; const again = $('#again');
  again.onclick = () => {
    if (sure || world.dead || world.score < 30) { clearTimeout(sure); sure = 0; again.textContent = 'Заново'; restart(); return; }
    again.textContent = 'Точно?'; sure = setTimeout(() => { sure = 0; again.textContent = 'Заново'; }, 2600);
  };
  $('#overMain').onclick = () => { if (world.dead) restart(); else over.hidden = true; };
  const snd = $('#sound'), label = () => { snd.lastElementChild.textContent = sound ? 'Звук включён' : 'Звук выключен'; snd.setAttribute('aria-pressed', sound); };
  snd.onclick = () => { sound = !sound; store.set('buket-sound', sound); label(); ping(NOTES[4], 0, .08); }; label();
  addEventListener('pagehide', () => { if (open) keep(); });
})();
