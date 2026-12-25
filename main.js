/* Страницы, прокрутка и письмо */
(() => {
  'use strict';
  const T = window.TEXTS, $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, k) => a + (b - a) * k, ease = k => k * k * (3 - 2 * k);
  // короткие предлоги и союзы не отрываются от следующего слова
  const tie = s => String(s).replace(/(^|[\s«(])(а|в|и|к|о|с|у|на|не|но|за|по|от|до|из|что|как|то|ты|мы|я) (?=\S)/gi, '$1$2\u00A0').replace(/(^|[\s\u00A0«(])(а|в|и|к|о|с|у|на|не|но|за|по|от|до|из|что|как|то|ты|мы|я) (?=\S)/gi, '$1$2\u00A0');
  window.tie = tie;
  // «где-то» и «крепко-крепко» не разрываются на дефисе
  const write = window.writeText = (e, text) => e.replaceChildren(...tie(text).split(/([^\s\u00A0]*[а-яё]-[а-яё][^\s\u00A0]*)/i).map((t, i) => {
    if (i % 2 === 0) return document.createTextNode(t);
    const s = document.createElement('span'); s.style.whiteSpace = 'nowrap'; s.textContent = t; return s;
  }));
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) write(e, text); return e; };
  const link = (text, href, cls) => { const a = el('a', cls, text); a.href = href; return a; };
  const plural = (n, a, b, c) => { const m = n % 100, k = n % 10; return m > 10 && m < 20 ? c : k === 1 ? a : k > 1 && k < 5 ? b : c; };

  /* ---------- тексты ---------- */
  $$('[data-t]').forEach(e => { e.textContent = tie(T[e.dataset.t]); });

  const story = $('.story');
  // сторона текста, цвет текста и положение камеры для каждой сцены
  const VIEW = [
    // текст   чернила  раскр.  время  высота  поворот размер
    ['left',  'light', 0,    0,    .07, 0,    3.3],
    ['left',  'light', .10,  .22,  .10, .35,  2.75],
    ['right', 'light', .36,  .72,  .24, .95,  2.85],
    ['right', 'light', .56,  1.02, .38, 1.5,  2.95],
    ['left',  'dark',  .78,  2.05, .56, 2.2,  3.05],
    ['left',  'dark',  1,    2.7,  .92, 3.0,  2.75],
    ['right', 'dark',  1,    3,    .55, 3.9,  3.35],
  ];
  T.scenes.forEach((s, i) => {
    const v = VIEW[Math.min(i, VIEW.length - 1)], sec = el('section', v[0]), say = el('div', 'say');
    const title = i === 0 && T.name ? `${T.name}, это тебе` : s.title;
    say.append(el(i ? 'h2' : 'h1', '', title), el('p', '', s.text));
    if (i === T.scenes.length - 1) {
      const go = el('div', 'go'); go.append(link(T.toGame, '#buket', 'btn'), link(T.toLetter, '#pismo', 'btn ghost')); say.append(go);
    }
    sec.append(say); story.append(sec);
  });
  const secs = $$('.story section'), says = $$('.story .say');

  const paper = $('#paper');
  paper.append(el('h1', '', T.name ? `Привет, ${T.name}!` : T.letterHello));
  T.letter.forEach(t => paper.append(el('p', '', t)));
  if (/^\d{4}-\d\d-\d\d$/.test(T.together)) {
    const [y, m, d] = T.together.split('-').map(Number), now = new Date();
    const n = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(y, m - 1, d)) / 864e5);
    if (n > 0) paper.append(el('p', 'days', `Сегодня мы вместе уже ${n.toLocaleString('ru-RU')} ${plural(n, 'день', 'дня', 'дней')}.`));
  }
  paper.append(el('p', 'bye', T.letterEnd + (T.from ? `, ${T.from}` : '.')), el('p', 'ps', T.letterPS), link(T.backToFlower, '#cvetok', 'btn'));

  /* ---------- размеры ---------- */
  let vh = innerHeight, narrow = false, centers = [], page = '', m = {};
  const mail = $('.mail'), stage = $('.stage'), flap = $('.flap'), back = $('.env.back'), front = $('.env.front'), clip = $('.clip'), hint = $('.hint');
  function measure() {
    narrow = innerWidth <= 700 || innerWidth <= innerHeight;
    vh = innerHeight;
    if (page === 'cvetok') centers = secs.map(s => s.offsetTop + s.offsetHeight / 2);
    if (page === 'pismo') {
      const H = stage.clientHeight, w = back.offsetWidth, h = back.offsetHeight, p = paper.offsetHeight;
      const right = paper.getBoundingClientRect().right, menu = $('nav a').getBoundingClientRect().left;
      m = { H, w, h, p, y0: Math.max(H * .53 - h * .42, hint.offsetTop + hint.offsetHeight + 12), y1: H - h * .34, a: H * .7, cover: menu < right };
      mail.style.height = `${H + m.a + p + H * .12}px`;
    }
  }

  /* ---------- кадр каждой страницы ---------- */
  const nav = $('nav');
  function ink(k) { if (document.body.dataset.ink !== k) document.body.dataset.ink = k; }

  function frameStory() {
    const y = scrollY + vh / 2; let u = 0;
    if (y <= centers[0]) u = 0;
    else if (y >= centers.at(-1)) u = centers.length - 1;
    else for (let i = 0; i < centers.length - 1; i++) if (y < centers[i + 1]) { u = i + (y - centers[i]) / (centers[i + 1] - centers[i]); break; }
    const n = VIEW.length - 1; u = clamp(u * n / Math.max(1, centers.length - 1), 0, n);
    const i = Math.min(n - 1, Math.floor(u)), k = u - i, e = ease(k), A = VIEW[i], B = VIEW[i + 1];
    const at = c => mix(A[c], B[c], e), side = v => v[0] === 'left' ? 1 : -1;
    const ox = mix(side(A), side(B), ease(clamp((k - .2) / .6))) * .42;
    Scene.aim(narrow
      ? { ox: 0, oy: mix(-.30, -.36, u / n), size: at(6) * 1.02, el: at(4) * .82 }
      : { ox, oy: mix(-.10, -.02, clamp(u)), size: at(6), el: at(4) });
    Scene.aim({ bloom: at(2), tod: mix(A[3], B[3], k), az: mix(A[5], B[5], k), scroll: u / n, show: 1, drift: clamp((u - 4.4) / 1.2), leaves: 1 });
    ink((k < .5 ? A : B)[1]);
    // текст проявляется рядом со своей сценой и тает, когда уезжает
    says.forEach((s, j) => {
      const d = Math.abs(clamp(y, centers[0], centers.at(-1)) - centers[j]) / vh, o = 1 - ease(clamp((d - .20) / (narrow ? .26 : .34)));
      s.style.opacity = o; s.style.visibility = o < .01 ? 'hidden' : 'visible';
    });
  }
  function frameGame() {
    Scene.aim({ tod: 4, show: 0, bloom: 1, scroll: .55, leaves: 0, drift: 0, ox: 0 });
    ink('dark');
  }
  function frameMail() {
    const s = scrollY, { H, h, p, y0, y1, a, w } = m;
    const open = ease(clamp(s / (a * .78))), pull = Math.max(0, s - a * .82), end = a + p + H * .12, q = clamp(s / end);
    const ey = mix(y0, y1, ease(clamp(pull / (H * .8))));
    const py = Math.max(ey + 16 + (1 - open) * h * .42 - pull * 1.02, y1 - p + 26);
    back.style.transform = front.style.transform = `translate3d(0,${ey}px,0)`;
    flap.style.transform = `translate3d(0,${ey + 1}px,0) rotateX(${open * 180}deg)`;
    flap.style.zIndex = open > .5 ? 2 : 5;
    paper.style.transform = `translate3d(0,${py}px,0)`;
    clip.style.clipPath = `inset(0 0 ${Math.max(0, H - (ey + h - 10))}px 0)`;
    hint.style.opacity = 1 - clamp(s / (H * .3));
    nav.classList.toggle('gone', m.cover && py < 58); // меню не лежит поверх письма
    Scene.aim({ tod: 5 + ease(clamp(q * 1.15)), show: 1, scroll: q * .5, leaves: 0, drift: 0, bloom: mix(.82, 0, clamp(q * 1.1)), az: q * 1.6, el: .22,
      ox: narrow ? 0 : -.66, oy: narrow ? mix(-.62, -.3, q) : -.16, size: narrow ? 3.4 : 3.2 });
    ink('light');
  }
  const FRAME = { cvetok: frameStory, buket: frameGame, pismo: frameMail };

  /* ---------- переходы ---------- */
  const pages = $$('.page');
  let timer = 0;
  function show(name, first) {
    const next = pages.find(p => p.dataset.page === name);
    const swap = () => {
      pages.forEach(p => { p.hidden = p !== next; p.classList.toggle('away', p === next && !first); });
      page = name; nav.classList.remove('gone'); scrollTo(0, 0); measure();
      window.Game[name === 'buket' ? 'open' : 'close']();
      requestAnimationFrame(() => { measure(); requestAnimationFrame(() => next.classList.remove('away')); });
    };
    $$('nav a').forEach(a => a.hash.slice(1) === name ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
    clearTimeout(timer);
    if (first) return swap();
    pages.forEach(p => p.classList.add('away')); timer = setTimeout(swap, 340);
  }
  function route(first) {
    const h = location.hash.slice(1), name = FRAME[h] ? h : 'cvetok';
    if (name !== page || first) show(name, first === true);
  }
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  addEventListener('hashchange', () => route());
  document.addEventListener('click', e => { // ссылка на уже открытую страницу листает её в начало
    const a = e.target.closest('a[href^="#"]');
    if (a && a.hash.slice(1) === page) { e.preventDefault(); scrollTo({ top: 0, behavior: 'smooth' }); }
  });

  /* ---------- запуск ---------- */
  const live = Scene.init($('#sky'));
  if (!live) document.body.classList.add('flat');
  if (matchMedia('(pointer: fine)').matches) addEventListener('pointermove', e => Scene.aim({ px: e.clientX / innerWidth * 2 - 1, py: 1 - e.clientY / innerHeight * 2 }), { passive: true });
  addEventListener('resize', measure);
  route(true);
  document.fonts?.ready.then(measure);
  FRAME[page](); Scene.snap();

  let last = performance.now(), n = 0, avg = .016, since = 0, tried = 0, was = 1, done = false, tint = '';
  const bar = $('meta[name=theme-color]');
  function tick(now) {
    const raw = (now - last) / 1000, dt = Math.min(.05, raw); last = now; n++;
    // На слабом телефоне снижаем чёткость фона, пока прокрутка не станет плавной. Если не помогло
    // (например, iPhone в режиме энергосбережения сам держит 30 кадров), возвращаем как было.
    if (raw < .25) avg += (raw - avg) * .05;
    if (!done && avg > .024 && n - since > 70) {
      since = n;
      if (tried && avg > tried * .92) { Scene.quality = was; done = true; }
      else { tried = avg; was = Scene.quality; Scene.quality = was * .82; if (Scene.quality === was) done = true; }
    }
    // панели браузера красим в цвет неба
    if (n % 8 === 1) {
      const c = `rgb(${Scene.skyColor(Scene.cur.tod)[0].map(v => Math.round(v * 255))})`;
      if (c !== tint) { tint = c; document.documentElement.style.backgroundColor = c; bar.content = c; }
    }
    FRAME[page](); Scene.step(dt);
    // в игре фон почти неподвижен, поэтому рисуем его реже и отдаём силы игре
    if (page !== 'buket' || n % 3 === 0 || Math.abs(Scene.cur.tod - Scene.goal.tod) > .02) Scene.draw();
    if (!live) { const c = Scene.skyColor(Scene.cur.tod).map(c => `rgb(${c.map(v => Math.round(v * 255))})`); $('#sky').style.background = `linear-gradient(${c[0]},${c[1]} 45%,${c[2]} 66%,${c[4]} 66.2%)`; }
    window.Game.frame(dt);
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
})();
