/* =========================================================
   Главная сцена "путь автомобиля" (canvas).
   Аукцион → море (палуба судна) → таможня (рентген, шлагбаум) → эвакуатор → салон.

   Машина — 3D-модель BMW X7, отрендеренная в спрайты (assets/car):
   кузов сбоку в 4 вариантах освещения (ночь/день/закат/студия),
   отдельное колесо (крутится кодом) и 36 кадров разворота на 360°.
   Координаты колёс и фар — в js/car-meta.js.
   ========================================================= */
(() => {
  const canvas = document.getElementById('scene');
  const story = document.querySelector('.story');
  if (!canvas || !story) return;
  const ctx = canvas.getContext('2d');
  const buf = document.createElement('canvas');
  const bctx = buf.getContext('2d');

  const STAGES = 5;
  let W = 0, H = 0, DPR = 1, CX = 0, GY = 0, S = 1, mobile = false;
  let target = 0, cur = 0, time = 0;

  // ---------- спрайты машины ----------
  const META = window.CAR_META;
  const SPR = { body: {}, wheel: {}, blur: {}, spin: [], truck: {}, arrive: {} };
  let carReady = false, spinLoaded = false, truckReady = false;
  const loadImg = src => new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });
  if (META) {
    Promise.all(META.envs.flatMap(e => [
      loadImg(`assets/car/body_${e}.webp`).then(im => SPR.body[e] = im),
      loadImg(`assets/car/wheel_${e}.webp`).then(im => SPR.wheel[e] = im),
      loadImg(`assets/car/wheel_${e}_blur.webp`).then(im => SPR.blur[e] = im),
    ]).concat([
      loadImg('assets/car/arrive_body.webp').then(im => SPR.arrive.body = im),
      loadImg('assets/car/arrive_wheel0.webp').then(im => SPR.arrive.w0 = im),
      loadImg('assets/car/arrive_wheel1.webp').then(im => SPR.arrive.w1 = im),
      loadImg('assets/car/arrive_wheel0_blur.webp').then(im => SPR.arrive.b0 = im),
      loadImg('assets/car/arrive_wheel1_blur.webp').then(im => SPR.arrive.b1 = im),
      loadImg('assets/truck/wheel_front_dusk_blur.webp').then(im => SPR.truck.frontBlur = im),
      loadImg('assets/truck/wheel_rear_dusk_blur.webp').then(im => SPR.truck.rearBlur = im),
    ]).concat(window.TRUCK_META ? [
      loadImg('assets/truck/body_dusk.webp').then(im => SPR.truck.body = im),
      loadImg('assets/truck/wheel_front_dusk.webp').then(im => SPR.truck.front = im),
      loadImg('assets/truck/wheel_rear_dusk.webp').then(im => SPR.truck.rear = im),
    ] : [])).then(() => {
      carReady = META.envs.every(e => SPR.body[e] && SPR.wheel[e]);
      truckReady = !!(SPR.truck.body && SPR.truck.front && SPR.truck.rear);
      setTimeout(loadSpin, 800);
      window.dispatchEvent(new CustomEvent('scene-progress', { detail: 1 }));
    });
  } else window.dispatchEvent(new CustomEvent('scene-progress', { detail: 1 }));
  function loadSpin() {
    if (spinLoaded || !META) return; spinLoaded = true;
    for (let k = 0; k < META.spin.n; k++) loadImg(`assets/car/spin_${String(k).padStart(2, '0')}.webp`).then(im => SPR.spin[k] = im);
  }

  // ---------- утилиты ----------
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const seg = (v, a, b) => clamp((v - a) / (b - a));
  const easeIO = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const easeOut = t => 1 - Math.pow(1 - t, 3);
  function rng(seed) {
    return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  function skyGrad(c, stops, y0 = 0, y1 = H) {
    const g = c.createLinearGradient(0, y0, 0, y1);
    stops.forEach((col, i) => g.addColorStop(i / (stops.length - 1), col));
    c.fillStyle = g; c.fillRect(0, 0, W, H);
  }
  function glow(c, x, y, r, col) {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  function rrect(c, x, y, w, h, r) {
    c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }

  // ---------- предрасчёт декораций ----------
  let city = [], cityW = 0, rain = [], stars = [], trees = [], hills = [], sparks = [];
  function build() {
    const r = rng(42);
    city = []; let x = 0;
    while (x < Math.max(W, 900) * 1.4) {
      const w = 34 + r() * 80, h = H * (0.1 + r() * 0.3) + (r() < .1 ? H * .15 : 0);
      const wins = [];
      for (let yy = 10; yy < h - 10; yy += 13) for (let xx = 7; xx < w - 7; xx += 11) if (r() < 0.32) wins.push([xx, yy, r() < 0.2]);
      city.push({ x, w, h, wins, neon: r() < 0.3 ? (r() < 0.5 ? '#ff3d8b' : '#2de2ff') : null, ny: r() });
      x += w + 3 + r() * 8;
    }
    cityW = x;
    rain = Array.from({ length: mobile ? 90 : 200 }, () => ({ x: r() * W, y: r() * H, l: 10 + r() * 20, s: .7 + r() * .6 }));
    stars = Array.from({ length: 140 }, () => ({ x: r(), y: r() * .55, a: r(), s: r() * 1.4 + .3 }));
    trees = Array.from({ length: 34 }, () => ({ o: r(), h: .6 + r() * .7, k: r() < .5 }));
    hills = Array.from({ length: 6 }, () => ({ a: r() * 6, f: .002 + r() * .003 }));
    sparks = Array.from({ length: 70 }, () => ({ x: r(), y: r(), s: r() * 2 + .5, v: .2 + r() * .6, p: r() * 6 }));
  }
  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = canvas.clientWidth; H = canvas.clientHeight;
    [canvas, buf].forEach(cv => { cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR); });
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0); bctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    mobile = W < 760;
    S = clamp(Math.min(W / 1250, H / 760), 0.42, 1.35);
    if (mobile) S = clamp(W / 820, 0.4, 0.6);
    CX = mobile ? W * 0.5 : W * 0.64;
    GY = mobile ? H * 0.42 : H * 0.76;
    build();
  }

  // =========================================================
  //  ВЕКТОРНАЯ МАШИНА (кроссовер в пропорциях GLE).
  //  Локальные координаты: земля y=0, длина ~414 единиц, морда вправо.
  // =========================================================
  const WR = 41, WY = -41, WX = [-122, 126];
  const PAINT = { hi: '#a9b1bf', mid: '#2b3039', low: '#0d0f14', deep: '#050608' };

  function bodyPath(c) {
    c.beginPath();
    c.moveTo(-196, -34);
    c.lineTo(-204, -84);
    c.quadraticCurveTo(-205, -120, -191, -130);
    c.lineTo(-171, -152);
    c.quadraticCurveTo(-162, -162, -140, -163);
    c.lineTo(30, -162);
    c.quadraticCurveTo(52, -161, 71, -147);
    c.lineTo(108, -115);
    c.quadraticCurveTo(119, -108, 139, -105);
    c.lineTo(189, -99);
    c.quadraticCurveTo(209, -95, 211, -72);
    c.lineTo(209, -42);
    c.quadraticCurveTo(207, -31, 196, -31);
    c.lineTo(181, -31);
    c.arc(WX[1], -38, 54, 0.12, Math.PI - 0.12, true);
    c.lineTo(-69, -31);
    c.arc(WX[0], -38, 54, 0.12, Math.PI - 0.12, true);
    c.lineTo(-189, -31);
    c.closePath();
  }
  function dloPath(c) { // остекление
    c.beginPath();
    c.moveTo(-177, -124); c.lineTo(-161, -147); c.quadraticCurveTo(-154, -155, -138, -155);
    c.lineTo(27, -155); c.quadraticCurveTo(45, -155, 62, -142); c.lineTo(99, -115); c.lineTo(-175, -115); c.closePath();
  }

  function vWheel(c, x, rot, spin) {
    c.save(); c.translate(x, WY);
    // шина с боковиной
    const tg = c.createRadialGradient(0, 0, 28, 0, 0, WR);
    tg.addColorStop(0, '#1d1f24'); tg.addColorStop(.7, '#0c0d10'); tg.addColorStop(1, '#050506');
    c.fillStyle = tg; c.beginPath(); c.arc(0, 0, WR, 0, 7); c.fill();
    c.strokeStyle = 'rgba(255,255,255,.06)'; c.lineWidth = 1.2; c.beginPath(); c.arc(0, 0, 36, 0, 7); c.stroke();
    // обод
    c.fillStyle = '#16181d'; c.beginPath(); c.arc(0, 0, 31, 0, 7); c.fill();
    // тормозной диск и суппорт
    const dg = c.createRadialGradient(0, 0, 6, 0, 0, 26);
    dg.addColorStop(0, '#5a5f68'); dg.addColorStop(1, '#2a2d33');
    c.fillStyle = dg; c.beginPath(); c.arc(0, 0, 26, 0, 7); c.fill();
    c.fillStyle = '#c8202a'; c.beginPath(); c.arc(0, 0, 25, -2.5, -1.3); c.arc(0, 0, 15, -1.3, -2.5, true); c.closePath(); c.fill();
    // спицы (5 двойных), с размытием на скорости
    const passes = spin > .3 ? 4 : 1;
    for (let p = 0; p < passes; p++) {
      c.save();
      c.rotate(rot + p * 0.09 * spin);
      c.globalAlpha = passes > 1 ? .38 : 1;
      for (let i = 0; i < 10; i++) {
        c.rotate(Math.PI / 5);
        const g = c.createLinearGradient(0, -3, 0, 3);
        g.addColorStop(0, '#eef1f5'); g.addColorStop(1, '#8b929c');
        c.fillStyle = g;
        c.beginPath(); c.moveTo(7, -2.6); c.lineTo(30, -3.6 + (i % 2 ? 1.8 : -1.8)); c.lineTo(30, 2.2 + (i % 2 ? 1.8 : -1.8)); c.lineTo(7, 2.6); c.closePath(); c.fill();
      }
      c.restore();
    }
    // кромка обода
    c.strokeStyle = 'rgba(230,234,240,.75)'; c.lineWidth = 1.6; c.beginPath(); c.arc(0, 0, 31, 0, 7); c.stroke();
    // центральный колпачок
    const cg = c.createRadialGradient(-2, -2, 1, 0, 0, 8);
    cg.addColorStop(0, '#f4f6f9'); cg.addColorStop(1, '#3b3f46');
    c.fillStyle = cg; c.beginPath(); c.arc(0, 0, 7.5, 0, 7); c.fill();
    if (spin > .3) { // радиальное размытие
      const bg = c.createRadialGradient(0, 0, 8, 0, 0, 31);
      bg.addColorStop(0, 'rgba(160,166,176,.0)'); bg.addColorStop(.6, `rgba(160,166,176,${.18 * spin})`); bg.addColorStop(1, 'rgba(160,166,176,0)');
      c.fillStyle = bg; c.beginPath(); c.arc(0, 0, 31, 0, 7); c.fill();
    }
    // затенение верхней части колеса аркой
    const sg = c.createLinearGradient(0, -WR, 0, WR);
    sg.addColorStop(0, 'rgba(0,0,0,.55)'); sg.addColorStop(.45, 'rgba(0,0,0,0)');
    c.fillStyle = sg; c.beginPath(); c.arc(0, 0, WR, 0, 7); c.fill();
    c.restore();
  }

  function vBody(c, o) {
    const p = o.paint || PAINT;
    // колёсные ниши
    c.fillStyle = '#030304';
    WX.forEach(wx => { c.beginPath(); c.arc(wx, -38, 50, Math.PI, 0); c.lineTo(wx + 50, -31); c.lineTo(wx - 50, -31); c.fill(); });
    // основа кузова
    bodyPath(c);
    const g = c.createLinearGradient(0, -163, 0, -31);
    g.addColorStop(0, p.hi); g.addColorStop(.22, p.mid); g.addColorStop(.6, p.low); g.addColorStop(1, p.deep);
    c.fillStyle = g; c.fill();

    c.save(); bodyPath(c); c.clip();
    // отражение неба над линией плеча, отражение земли под ней
    const sky = c.createLinearGradient(0, -120, 0, -92);
    sky.addColorStop(0, 'rgba(200,210,230,.0)'); sky.addColorStop(1, 'rgba(200,210,230,.22)');
    c.fillStyle = sky;
    c.beginPath(); c.moveTo(-210, -120); c.quadraticCurveTo(0, -112, 215, -104); c.lineTo(215, -92); c.quadraticCurveTo(0, -98, -210, -104); c.fill();
    const low = c.createLinearGradient(0, -92, 0, -31);
    low.addColorStop(0, 'rgba(255,255,255,.07)'); low.addColorStop(.25, 'rgba(0,0,0,.25)'); low.addColorStop(1, 'rgba(0,0,0,.6)');
    c.fillStyle = low;
    c.beginPath(); c.moveTo(-210, -104); c.quadraticCurveTo(0, -98, 215, -92); c.lineTo(215, -20); c.lineTo(-210, -20); c.fill();
    // резкая линия плеча
    c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 1.2;
    c.beginPath(); c.moveTo(-200, -104); c.quadraticCurveTo(0, -98, 206, -92); c.stroke();
    c.strokeStyle = 'rgba(0,0,0,.6)'; c.lineWidth = 1;
    c.beginPath(); c.moveTo(-200, -102); c.quadraticCurveTo(0, -96, 206, -90); c.stroke();
    // нижняя линия-штамповка
    c.strokeStyle = 'rgba(255,255,255,.12)'; c.lineWidth = 1;
    c.beginPath(); c.moveTo(-160, -62); c.quadraticCurveTo(0, -58, 170, -60); c.stroke();
    // бегущий блик
    const hx = o.shine ?? 0;
    const sh = c.createLinearGradient(hx - 90, 0, hx + 90, 0);
    sh.addColorStop(0, 'rgba(255,255,255,0)'); sh.addColorStop(.5, 'rgba(255,255,255,.2)'); sh.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = sh; c.fillRect(-215, -170, 430, 150);
    // пороги и нижний пластик
    c.fillStyle = 'rgba(0,0,0,.55)'; c.fillRect(-215, -46, 430, 30);
    c.fillStyle = 'rgba(200,205,212,.55)'; c.fillRect(-68, -45, 136, 3);
    // линии дверей
    c.strokeStyle = 'rgba(0,0,0,.7)'; c.lineWidth = 1.3;
    c.beginPath();
    c.moveTo(-44, -153); c.lineTo(-46, -52);
    c.moveTo(68, -132); c.quadraticCurveTo(76, -84, 70, -54);
    c.moveTo(-112, -152); c.quadraticCurveTo(-124, -100, -114, -56);
    c.stroke();
    c.restore();

    // кант кузова сверху
    c.save(); bodyPath(c); c.clip();
    c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 2; bodyPath(c); c.stroke();
    c.restore();

    // стёкла
    dloPath(c);
    const wg = c.createLinearGradient(0, -155, 0, -115);
    wg.addColorStop(0, '#323a4a'); wg.addColorStop(.5, '#141821'); wg.addColorStop(1, '#06070a');
    c.fillStyle = wg; c.fill();
    c.save(); c.clip();
    c.fillStyle = 'rgba(255,255,255,.1)';
    c.beginPath(); c.moveTo(-96, -156); c.lineTo(-64, -156); c.lineTo(-104, -114); c.lineTo(-136, -114); c.fill();
    c.fillStyle = 'rgba(255,255,255,.05)';
    c.beginPath(); c.moveTo(10, -156); c.lineTo(38, -156); c.lineTo(8, -114); c.lineTo(-20, -114); c.fill();
    c.restore();
    // стойки
    c.fillStyle = '#07080a';
    c.fillRect(-48, -155, 9, 41);
    c.beginPath(); c.moveTo(-116, -155); c.lineTo(-106, -155); c.lineTo(-110, -114); c.lineTo(-120, -114); c.fill();
    // хромированная окантовка окон
    dloPath(c); c.strokeStyle = 'rgba(214,220,228,.9)'; c.lineWidth = 1.8; c.stroke();
    // рейлинги
    c.strokeStyle = '#c3c9d2'; c.lineWidth = 3; c.lineCap = 'round';
    c.beginPath(); c.moveTo(-150, -167); c.lineTo(18, -166); c.stroke();
    c.fillStyle = '#2a2d33'; c.fillRect(-148, -167, 6, 5); c.fillRect(14, -167, 6, 5);
    // зеркало
    c.fillStyle = p.low; c.beginPath(); c.moveTo(70, -128); c.quadraticCurveTo(70, -138, 84, -138); c.lineTo(96, -136); c.lineTo(98, -124); c.lineTo(74, -122); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(255,255,255,.3)'; c.lineWidth = 1; c.stroke();
    // ручки (заподлицо, хром)
    c.fillStyle = 'rgba(220,226,234,.75)'; rrect(c, -34, -100, 22, 3.5, 1.7); c.fill(); rrect(c, 80, -98, 22, 3.5, 1.7); c.fill();
    // фара + светодиодная полоса
    const L = o.lights || 0;
    c.fillStyle = '#0b0d12';
    c.beginPath(); c.moveTo(168, -101); c.lineTo(209, -93); c.lineTo(210, -79); c.lineTo(174, -84); c.closePath(); c.fill();
    c.strokeStyle = `rgba(225,245,255,${.55 + .45 * L})`; c.lineWidth = 2;
    c.beginPath(); c.moveTo(172, -97); c.lineTo(207, -90); c.stroke();
    c.fillStyle = `rgba(235,248,255,${.35 + .6 * L})`; c.beginPath(); c.arc(198, -85, 4, 0, 7); c.fill();
    // решётка в профиль
    c.fillStyle = '#0a0b0e'; c.fillRect(204, -76, 7, 22);
    // фонарь
    const B = o.brake || 0;
    c.fillStyle = `rgba(${170 + 85 * B},20,30,1)`;
    c.beginPath(); c.moveTo(-205, -114); c.lineTo(-184, -116); c.lineTo(-183, -104); c.lineTo(-204, -100); c.closePath(); c.fill();
    c.strokeStyle = `rgba(255,${80 + 60 * B},${80 + 60 * B},${.6 + .4 * B})`; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(-203, -110); c.lineTo(-186, -112); c.stroke();
    // кант арок
    c.strokeStyle = '#121418'; c.lineWidth = 5;
    WX.forEach(wx => { c.beginPath(); c.arc(wx, -38, 53, Math.PI + 0.12, -0.12); c.stroke(); });
  }

  // =========================================================
  //  СПРАЙТ-МАШИНА: кузов + вращающиеся колёса
  // =========================================================
  const U = () => 418 / (5.15 * META.spin.bodyScale);
  function spriteCar(c, o) {
    const env = o.env || 'studio', u = U(), B = META.body, ws = META.wheelSprite;
    const body = SPR.body[env] || SPR.body.studio, wheel = SPR.wheel[o.wheelEnv || env] || SPR.wheel.studio;
    c.save();
    if (o.pitch) { const pv = (META.wheels[0].x - B.w / 2) * u; c.translate(pv, 0); c.rotate(o.pitch); c.translate(-pv, 0); }
    c.drawImage(body, -B.w / 2 * u, -B.ground * u, B.w * u, B.h * u);
    c.restore();
    const rot = (o.rot || 0) * (41 / (META.wheels[0].r * u));
    const spin = o.spin || 0, blur = SPR.blur[o.wheelEnv || env];
    META.wheels.forEach(w => {
      c.save();
      c.translate((w.x - B.w / 2) * u, (w.y - B.ground) * u);
      c.save(); c.rotate(rot); c.drawImage(wheel, -ws.cx * u, -ws.cy * u, ws.size * u, ws.size * u); c.restore();
      if (spin > .05 && blur) { c.globalAlpha = Math.min(1, spin * 1.3); c.drawImage(blur, -ws.cx * u, -ws.cy * u, ws.size * u, ws.size * u); c.globalAlpha = 1; }
      c.restore();
    });
    const tl = META.taillight;
    if (o.brake > 0) {
      c.globalCompositeOperation = 'lighter';
      glow(c, (tl[0] - B.w / 2) * u - 4, (tl[1] - B.ground) * u, 34, `rgba(255,30,40,${.6 * o.brake})`);
      c.globalCompositeOperation = 'source-over';
    }
  }
  function headPos() {
    if (!carReady) return [206, -88];
    const u = U(), h = META.headlight; return [(h[0] - META.body.w / 2) * u, (h[1] - META.body.ground) * u];
  }
  function carShape(c, o) {
    if (carReady && !o.vector) spriteCar(c, o);
    else { vBody(c, o); vWheel(c, WX[0], o.rot || 0, o.spin || 0); vWheel(c, WX[1], o.rot || 0, o.spin || 0); }
  }

  function drawCar(c, x, gy, s, o = {}) {
    c.save(); c.translate(x, gy);
    // тень
    c.save(); c.scale(s, s);
    const sh = c.createRadialGradient(0, 0, 10, 0, 0, 250);
    sh.addColorStop(0, 'rgba(0,0,0,.7)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = sh; c.save(); c.scale(1, .07); c.beginPath(); c.arc(0, 0, 250, 0, 7); c.fill(); c.restore();
    c.restore();
    // отражение на мокром / глянцевом полу
    if (o.reflect) {
      c.save(); c.scale(s, -s); c.globalAlpha = o.reflect;
      carShape(c, { ...o, lights: 0 });
      c.restore();
      const fg = c.createLinearGradient(0, 0, 0, 170 * s);
      fg.addColorStop(0, o.floor || 'rgba(8,9,14,.4)'); fg.addColorStop(1, o.floorEnd || 'rgba(8,9,14,1)');
      c.fillStyle = fg; c.fillRect(-235 * s, 1, 470 * s, 175 * s);
    }
    c.scale(s, s);
    if (o.bounce) c.translate(0, Math.sin(time * 9) * .7);
    carShape(c, o);
    // свет фар
    if (o.lights > 0) {
      c.globalCompositeOperation = 'lighter';
      const [hx, hy] = headPos();
      const lg = c.createLinearGradient(hx, 0, hx + 620, 0);
      lg.addColorStop(0, `rgba(210,235,255,${.34 * o.lights})`); lg.addColorStop(1, 'rgba(210,235,255,0)');
      c.fillStyle = lg; c.beginPath(); c.moveTo(hx - 2, hy - 6); c.lineTo(hx + 640, hy - 90); c.lineTo(hx + 640, hy + 130); c.lineTo(hx - 2, hy + 6); c.fill();
      glow(c, hx + 2, hy, 26, `rgba(225,245,255,${.7 * o.lights})`);
      c.globalCompositeOperation = 'source-over';
    }
    c.restore();
  }

  // =========================================================
  //  Общие кинематографичные эффекты
  // =========================================================
  function cone(c, x, y, w0, w1, h, col, a, sway = 0) {
    const g = c.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, `rgba(${col},${a})`); g.addColorStop(1, `rgba(${col},0)`);
    c.fillStyle = g; c.beginPath();
    c.moveTo(x - w0 / 2, y); c.lineTo(x + w0 / 2, y); c.lineTo(x + sway + w1 / 2, y + h); c.lineTo(x + sway - w1 / 2, y + h); c.closePath(); c.fill();
  }
  function fogBand(c, y, h, col, a, t, speed = 10) {
    for (let k = 0; k < 3; k++) {
      const off = ((t * speed * (k + 1)) % (W * 1.5));
      const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, `rgba(${col},${a})`); g.addColorStop(1, `rgba(${col},0)`);
      c.save(); c.fillStyle = g;
      for (let i = -1; i < 3; i++) {
        c.setTransform(DPRm() * W * .45, 0, 0, DPRm() * h * .5, DPRm() * (i * W * .6 + off - W * .2 + k * 170), DPRm() * (y + Math.sin(t * .3 + k) * 8));
        c.beginPath(); c.arc(0, 0, 1, 0, 7); c.fill();
      }
      c.restore();
    }
  }
  const DPRm = () => DPR;
  function dustIn(c, x, y, w, h, t, a, n = 40, seed = 3) {
    const r = rng(seed);
    for (let i = 0; i < n; i++) {
      const px = x + ((r() * w + Math.sin(t * .3 + i) * 20) % w), py = y + ((r() * h - t * (6 + r() * 10)) % h + h) % h;
      c.fillStyle = `rgba(255,240,220,${a * (.3 + .7 * Math.abs(Math.sin(t + i)))})`;
      c.beginPath(); c.arc(px, py, .6 + r() * 1.4, 0, 7); c.fill();
    }
  }
  function bokeh(c, x, y, r, col, a) {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${col},${a})`); g.addColorStop(.6, `rgba(${col},${a * .35})`); g.addColorStop(1, `rgba(${col},0)`);
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
  }
  function card(c, x, y, title, value, a, accent = '#2bd47d') {
    if (a <= 0) return;
    const fs = mobile ? 10 : 12, fv = mobile ? 13 : 16;
    c.save(); c.globalAlpha = a; c.translate(0, (1 - a) * 10);
    c.font = `600 ${fv}px Manrope, sans-serif`;
    const w = Math.max(c.measureText(value).width, 90) + 34, h = mobile ? 42 : 50;
    c.fillStyle = 'rgba(10,14,22,.72)'; rrect(c, x, y, w, h, 10); c.fill();
    c.strokeStyle = 'rgba(255,255,255,.16)'; c.lineWidth = 1; c.stroke();
    c.fillStyle = accent; c.fillRect(x, y + 10, 3, h - 20);
    c.fillStyle = 'rgba(200,210,225,.7)'; c.font = `500 ${fs}px Manrope, sans-serif`; c.fillText(title, x + 14, y + (mobile ? 16 : 19));
    c.fillStyle = '#fff'; c.font = `700 ${fv}px Manrope, sans-serif`; c.fillText(value, x + 14, y + (mobile ? 33 : 39));
    c.restore();
  }
  // перевод локальной точки машины (единицы) в экран
  const carPt = (x, gy, s, ux, uy) => [x + ux * s, gy + uy * s];
  function wheelLocal(i) { const u = U(), w = META.wheels[i]; return [(w.x - META.body.w / 2) * u, (w.y - META.body.ground) * u]; }

  // =========================================================
  //  Сцена 1 — аукцион: зал, скан, карточки, табло ставок
  // =========================================================
  function scene1(c, lp, t) {
    skyGrad(c, ['#05070c', '#0a0e16', '#0c111b'], 0, H);
    const fy = GY, s = S;
    // задняя стена с панелями
    c.fillStyle = '#0b0f17'; c.fillRect(0, 0, W, fy);
    for (let x = -20; x < W; x += 120 * s) {
      c.fillStyle = 'rgba(255,255,255,.018)'; c.fillRect(x, 0, 2, fy);
    }
    // табло аукциона
    const bw = (mobile ? W * .86 : 520 * s), bh = (mobile ? 118 : 150 * s);
    const bx = mobile ? W * .07 : CX - bw / 2 + 40 * s, by = mobile ? H * .1 : fy - 470 * s;
    const sold = lp > .78;
    c.save();
    c.shadowColor = sold ? 'rgba(43,212,125,.5)' : 'rgba(80,140,255,.35)'; c.shadowBlur = 40;
    c.fillStyle = '#070b12'; rrect(c, bx, by, bw, bh, 10); c.fill(); c.restore();
    c.strokeStyle = sold ? 'rgba(43,212,125,.6)' : 'rgba(120,170,255,.25)'; c.lineWidth = 1.2; rrect(c, bx, by, bw, bh, 10); c.stroke();
    const p = mobile ? 14 : 20 * s;
    c.fillStyle = 'rgba(150,175,215,.8)'; c.font = `600 ${mobile ? 10 : 12 * s}px Manrope, sans-serif`;
    c.fillText('ЛОТ 2417  ·  АУКЦИОН ТОКИО  ·  LIVE', bx + p, by + p + 6);
    c.fillStyle = '#ff4757'; c.beginPath(); c.arc(bx + bw - p - 4, by + p + 2, 4, 0, 7); c.globalAlpha = .5 + .5 * Math.sin(t * 6); c.fill(); c.globalAlpha = 1;
    c.fillStyle = '#fff'; c.font = `700 ${mobile ? 14 : 18 * s}px Manrope, sans-serif`;
    c.fillText('BMW X7 xDrive40i · 2023 · 24 300 км', bx + p, by + p + (mobile ? 30 : 36 * s));
    const bid = Math.round(lerp(5400000, 6950000, easeOut(seg(lp, .08, .78))) / 10000) * 10000;
    c.font = `800 ${mobile ? 26 : 40 * s}px Unbounded, sans-serif`;
    c.fillStyle = sold ? '#2bd47d' : '#ffb36b';
    c.fillText(bid.toLocaleString('ru-RU') + ' ₽', bx + p, by + bh - p - 2);
    if (sold) {
      const a = easeOut(seg(lp, .78, .84));
      c.save(); c.translate(bx + bw - (mobile ? 70 : 100 * s), by + bh - (mobile ? 34 : 46 * s)); c.rotate(-.14); c.scale(1.6 - .6 * a, 1.6 - .6 * a); c.globalAlpha = a;
      c.strokeStyle = '#2bd47d'; c.lineWidth = 2.5; rrect(c, -62, -18, 124, 36, 6); c.stroke();
      c.fillStyle = '#2bd47d'; c.font = `800 14px Unbounded, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('ВЫКУПЛЕНО', 0, 1); c.restore();
    }
    // отражение табло на полу
    // пол: полированный бетон
    const fl = c.createLinearGradient(0, fy, 0, H);
    fl.addColorStop(0, '#141a24'); fl.addColorStop(1, '#05070b');
    c.fillStyle = fl; c.fillRect(0, fy, W, H - fy);
    c.globalCompositeOperation = 'lighter';
    // световая панель над машиной и конус
    cone(c, CX, 0, 380 * s, 760 * s, fy + 40 * s, '170,200,255', .14);
    c.fillStyle = 'rgba(220,235,255,.9)'; c.fillRect(CX - 190 * s, 0, 380 * s, 5);
    bokeh(c, CX, fy + 8 * s, 330 * s, '120,160,230', .22);
    dustIn(c, CX - 300 * s, 0, 600 * s, fy, t, .35, mobile ? 20 : 45);
    c.globalCompositeOperation = 'source-over';
    // машина
    const unlock = sold ? (Math.sin(seg(lp, .84, .95) * Math.PI * 4) > 0 && lp < .95 ? 1 : 0) : 0;
    drawCar(c, CX, fy, s, { env: 'cool', rot: 0, lights: unlock * .8, reflect: .3, floor: 'rgba(16,20,28,.2)', floorEnd: 'rgba(5,7,11,1)' });
    if (unlock) { // моргание поворотников при открытии
      c.globalCompositeOperation = 'lighter';
      const [hx, hy] = headPos(), tl = META.taillight, u = U();
      glow(c, CX + hx * s, fy + hy * s, 40 * s, 'rgba(255,170,40,.9)');
      glow(c, CX + (tl[0] - META.body.w / 2) * u * s, fy + (tl[1] - META.body.ground) * u * s, 40 * s, 'rgba(255,150,40,.9)');
      c.globalCompositeOperation = 'source-over';
    }
    // лазерный скан
    const sc = seg(lp, .08, .55);
    const x0 = CX - 220 * s, x1 = CX + 220 * s, sx = lerp(x0, x1, sc);
    if (sc > 0 && sc < 1) {
      c.globalCompositeOperation = 'lighter';
      const g = c.createLinearGradient(sx - 90 * s, 0, sx, 0);
      g.addColorStop(0, 'rgba(60,200,255,0)'); g.addColorStop(1, 'rgba(60,200,255,.25)');
      c.fillStyle = g; c.fillRect(sx - 90 * s, fy - 175 * s, 90 * s, 175 * s);
      c.fillStyle = 'rgba(170,240,255,.95)'; c.fillRect(sx, fy - 185 * s, 2, 190 * s);
      c.strokeStyle = 'rgba(60,200,255,.12)'; c.lineWidth = 1; c.beginPath();
      for (let y = fy - 175 * s; y < fy; y += 12 * s) { c.moveTo(sx - 90 * s, y); c.lineTo(sx, y); }
      c.stroke();
      c.globalCompositeOperation = 'source-over';
    }
    // карточки с данными, появляются когда скан проходит точку
    const fw = wheelLocal(1);
    const items = [
      { ux: -150, uy: -120, title: 'История', value: 'Без ДТП ✓', dx: -40, dy: -110 },
      { ux: fw[0], uy: fw[1], title: 'Ходовая и диски', value: 'Оригинал R22', dx: 30, dy: 50 },
      { ux: 40, uy: -150, title: 'Оценка аукциона', value: '4.5 / B', dx: 10, dy: -120 },
      { ux: -40, uy: -70, title: 'Пробег', value: '24 300 км ✓', dx: -30, dy: 70 },
    ].slice(0, mobile ? 2 : 4);
    items.forEach(it => {
      const [ax, ay] = carPt(CX, fy, s, it.ux, it.uy);
      const a = clamp((sx - ax) / 40 + (sc >= 1 ? 1 : 0)) * (1 - seg(lp, .9, .98));
      if (a <= 0) return;
      const cx = ax + it.dx * s, cy = ay + it.dy * s;
      c.strokeStyle = `rgba(160,230,255,${.6 * a})`; c.lineWidth = 1;
      c.beginPath(); c.moveTo(ax, ay); c.lineTo(cx, cy + 20); c.stroke();
      c.fillStyle = `rgba(160,230,255,${a})`; c.beginPath(); c.arc(ax, ay, 3.5, 0, 7); c.fill();
      c.strokeStyle = `rgba(160,230,255,${.4 * a})`; c.beginPath(); c.arc(ax, ay, 8 + 4 * Math.sin(t * 4), 0, 7); c.stroke();
      card(c, cx, cy, it.title, it.value, a);
    });
  }

  // =========================================================
  //  Сцена 2 — в море: палуба судна на рассвете, горизонт качается
  // =========================================================
  function scene2(c, lp, t) {
    const s = S;
    const hz = mobile ? H * .24 : H * .4;            // линия горизонта
    const roll = Math.sin(t * .55) * .028 + Math.sin(t * .31 + 1) * .012; // качка
    const heave = Math.sin(t * .8) * 10 * s;
    const sunUp = easeOut(seg(lp, 0, 1));
    // ---- небо и море во вращаемой системе (камера качается вместе с судном) ----
    c.save();
    c.translate(W / 2, hz + heave); c.rotate(roll); c.translate(-W / 2, -hz);
    const big = W * 1.6;
    const sky = c.createLinearGradient(0, hz - H, 0, hz);
    sky.addColorStop(0, '#070b1e'); sky.addColorStop(.45, '#1c2246'); sky.addColorStop(.75, '#6a4a68'); sky.addColorStop(.92, '#d9826a'); sky.addColorStop(1, '#f6b27a');
    c.fillStyle = sky; c.fillRect(-big, hz - H * 1.2, W + big * 2, H * 1.2);
    // солнце встаёт по скроллу
    const sx = W * (mobile ? .7 : .74), sy = hz + 12 * s - sunUp * 70 * s;
    c.globalCompositeOperation = 'lighter';
    bokeh(c, sx, sy, 520 * s, '255,150,90', .28);
    bokeh(c, sx, sy, 160 * s, '255,200,150', .45);
    c.globalCompositeOperation = 'source-over';
    c.save(); c.beginPath(); c.rect(-big, hz - H, W + big * 2, H); c.clip();
    c.fillStyle = '#fff3dc'; c.beginPath(); c.arc(sx, sy, 34 * s, 0, 7); c.fill();
    c.restore();
    // облака-перья
    for (let i = 0; i < 9; i++) {
      const cy = hz - (40 + i * 26) * s, cx = ((i * 330 + t * (4 + i)) % (W + 800)) - 400, len = (260 + (i * 97) % 260) * s;
      const g = c.createLinearGradient(cx, 0, cx + len, 0);
      const warm = 1 - i / 9;
      g.addColorStop(0, 'rgba(255,170,140,0)'); g.addColorStop(.5, `rgba(${200 + 55 * warm},${120 + 60 * warm},${120 + 20 * warm},${.18 + .12 * warm})`); g.addColorStop(1, 'rgba(255,170,140,0)');
      c.fillStyle = g; c.fillRect(cx, cy, len, (3 + (i % 3) * 2) * s);
    }
    // далёкое судно на горизонте
    const fx = W * .2 + ((t * 4) % 200);
    c.fillStyle = '#2a2236'; c.fillRect(fx, hz - 9 * s, 70 * s, 7 * s); c.fillRect(fx + 50 * s, hz - 16 * s, 12 * s, 8 * s);
    c.globalCompositeOperation = 'lighter'; bokeh(c, fx + 56 * s, hz - 18 * s, 6 * s, '255,230,200', .8); c.globalCompositeOperation = 'source-over';
    // море
    const sea = c.createLinearGradient(0, hz, 0, hz + H);
    sea.addColorStop(0, '#6a5a72'); sea.addColorStop(.06, '#2c3452'); sea.addColorStop(.4, '#111a30'); sea.addColorStop(1, '#050913');
    c.fillStyle = sea; c.fillRect(-big, hz, W + big * 2, H * 1.3);
    // солнечная дорожка
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 70; i++) {
      const d = i / 70, yy = hz + 2 + d * d * H * .7;
      const spread = (20 + d * 260) * s;
      const xx = sx + Math.sin(i * 12.9 + t * 1.7) * spread;
      const a = (.5 - d * .45) * (.5 + .5 * Math.sin(t * 3 + i * 1.7));
      c.fillStyle = `rgba(255,${190 + 40 * (1 - d)},${140},${Math.max(0, a)})`;
      c.fillRect(xx, yy, (6 + d * 40) * s, 1.5 + d * 2);
    }
    c.globalCompositeOperation = 'source-over';
    // волны
    for (let row = 0; row < 22; row++) {
      const d = row / 22, yy = hz + 4 + d * d * H * .75;
      c.strokeStyle = `rgba(160,180,220,${.04 + d * .08})`; c.lineWidth = .8 + d * 1.6;
      c.beginPath();
      for (let x = -200; x <= W + 200; x += 24) { const y = yy + Math.sin(x * (.012 - d * .006) + t * (1 + d) + row * 1.3) * (1 + d * 6) * s; x > -200 ? c.lineTo(x, y) : c.moveTo(x, y); }
      c.stroke();
    }
    // чайки
    c.strokeStyle = 'rgba(20,20,35,.75)'; c.lineWidth = 1.6;
    for (let i = 0; i < 3; i++) {
      const gx = ((i * 260 + t * (30 + i * 8)) % (W + 300)) - 150, gy = hz - (90 + i * 40) * s + Math.sin(t * 1.5 + i) * 10, f = Math.sin(t * 6 + i) * 5 * s;
      c.beginPath(); c.moveTo(gx - 11 * s, gy - f); c.quadraticCurveTo(gx - 5 * s, gy - 6 * s, gx, gy); c.quadraticCurveTo(gx + 5 * s, gy - 6 * s, gx + 11 * s, gy - f); c.stroke();
    }
    c.restore();

    // ---- палуба (неподвижна относительно камеры) ----
    const bwTop = GY - 120 * s, bwY = GY - 40 * s;
    // брызги из-за борта
    c.globalCompositeOperation = 'lighter';
    const r = rng(8);
    for (let i = 0; i < 26; i++) {
      const ph = (t * .5 + r()) % 1, x = r() * W, y = bwTop - ph * 90 * s;
      c.fillStyle = `rgba(220,230,255,${(1 - ph) * .12})`; c.beginPath(); c.arc(x, y, (4 + ph * 16) * s, 0, 7); c.fill();
    }
    c.globalCompositeOperation = 'source-over';
    // фальшборт и леера
    const bw = c.createLinearGradient(0, bwY - 30 * s, 0, GY);
    bw.addColorStop(0, '#3c3f45'); bw.addColorStop(1, '#16181c');
    c.fillStyle = bw; c.fillRect(0, bwY - 30 * s, W, GY - bwY + 30 * s);
    c.fillStyle = 'rgba(255,190,140,.35)'; c.fillRect(0, bwY - 30 * s, W, 2);
    c.fillStyle = 'rgba(120,60,40,.25)'; for (let x = 20; x < W; x += 140 * s) c.fillRect(x, bwY - 26 * s, 3 * s, GY - bwY + 26 * s);
    c.strokeStyle = '#2a2d33'; c.lineWidth = 4 * s;
    c.beginPath(); c.moveTo(0, bwTop); c.lineTo(W, bwTop); c.moveTo(0, bwTop + 36 * s); c.lineTo(W, bwTop + 36 * s); c.stroke();
    c.strokeStyle = 'rgba(255,180,120,.4)'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(0, bwTop - 2 * s); c.lineTo(W, bwTop - 2 * s); c.stroke();
    c.fillStyle = '#25282e'; for (let x = 30; x < W; x += 90 * s) c.fillRect(x, bwTop, 6 * s, bwY - 30 * s - bwTop);
    // настил палубы
    const dk = c.createLinearGradient(0, GY, 0, H);
    dk.addColorStop(0, '#3a4442'); dk.addColorStop(1, '#121716');
    c.fillStyle = dk; c.fillRect(0, GY - 2, W, H - GY + 2);
    c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = 1;
    for (let k = -12; k <= 12; k++) { c.beginPath(); c.moveTo(W / 2 + k * 90 * s, GY); c.lineTo(W / 2 + k * 260 * s, H); c.stroke(); }
    c.fillStyle = 'rgba(245,196,0,.75)'; c.beginPath(); c.moveTo(0, GY + 46 * s); c.lineTo(W, GY + 46 * s); c.lineTo(W, GY + 52 * s); c.lineTo(0, GY + 52 * s); c.fill();
    // тёплый свет рассвета на палубе
    c.globalCompositeOperation = 'lighter';
    bokeh(c, W * .7, GY + 20 * s, 600 * s, '255,150,90', .12);
    c.globalCompositeOperation = 'source-over';
    // машина, закреплённая ремнями, с упорами под колёсами
    drawCar(c, CX, GY, s, { env: 'dusk', rot: 0, reflect: .12, floor: 'rgba(40,50,48,.25)', floorEnd: 'rgba(18,23,22,1)', shine: Math.sin(t * .5) * 160 });
    [0, 1].forEach(i => {
      const [wx, wy] = wheelLocal(i), X = CX + wx * s, R0 = META.wheels[i].r * U() * s;
      c.fillStyle = '#c9a227';
      [-1, 1].forEach(d => { c.beginPath(); c.moveTo(X + d * R0 * .7, GY); c.lineTo(X + d * R0 * 1.25, GY); c.lineTo(X + d * R0 * .95, GY - R0 * .45); c.closePath(); c.fill(); });
      c.strokeStyle = 'rgba(245,196,0,.95)'; c.lineWidth = 3 * s;
      c.beginPath(); c.moveTo(X - R0 * 1.9, GY + 8 * s); c.lineTo(X - R0 * .2, GY + wy * s * .5); c.moveTo(X + R0 * 1.9, GY + 8 * s); c.lineTo(X + R0 * .2, GY + wy * s * .5); c.stroke();
      c.fillStyle = '#7c8088'; [-1.9, 1.9].forEach(d => { c.beginPath(); c.arc(X + d * R0, GY + 8 * s, 4 * s, 0, 7); c.fill(); });
    });
    // карточка маршрута
    const cw = mobile ? W * .86 : 330 * s, ch = mobile ? 92 : 118 * s;
    const cx0 = mobile ? W * .07 : W - cw - 60 * s, cy0 = mobile ? 136 : 110 * s;
    c.fillStyle = 'rgba(8,12,22,.62)'; rrect(c, cx0, cy0, cw, ch, 14); c.fill();
    c.strokeStyle = 'rgba(255,255,255,.14)'; c.lineWidth = 1; rrect(c, cx0, cy0, cw, ch, 14); c.stroke();
    const fs = mobile ? 11 : 12 * s, pad = mobile ? 14 : 18 * s;
    c.fillStyle = 'rgba(200,210,230,.75)'; c.font = `600 ${fs}px Manrope, sans-serif`;
    c.fillText('Судно FARWAY STAR  ·  в пути', cx0 + pad, cy0 + pad + 4);
    c.fillStyle = '#2bd47d'; c.beginPath(); c.arc(cx0 + cw - pad - 4, cy0 + pad, 4, 0, 7); c.fill();
    const ly = cy0 + ch * .55, lx0 = cx0 + pad + 6, lx1 = cx0 + cw - pad - 6, prog = .15 + .75 * easeIO(lp);
    c.strokeStyle = 'rgba(255,255,255,.25)'; c.setLineDash([4, 5]); c.beginPath(); c.moveTo(lx0, ly); c.lineTo(lx1, ly); c.stroke(); c.setLineDash([]);
    c.strokeStyle = '#ff5a1f'; c.lineWidth = 2; c.beginPath(); c.moveTo(lx0, ly); c.lineTo(lerp(lx0, lx1, prog), ly); c.stroke();
    [lx0, lx1].forEach((x, i) => { c.fillStyle = i ? '#fff' : '#ff5a1f'; c.beginPath(); c.arc(x, ly, 4, 0, 7); c.fill(); });
    c.save(); c.translate(lerp(lx0, lx1, prog), ly); c.fillStyle = '#fff';
    c.beginPath(); c.moveTo(-9, -3); c.lineTo(9, -3); c.lineTo(6, 4); c.lineTo(-7, 4); c.closePath(); c.fill(); c.fillRect(-3, -9, 6, 6); c.restore();
    c.fillStyle = '#fff'; c.font = `700 ${fs}px Manrope, sans-serif`;
    c.fillText('Осака', lx0 - 4, ly + (mobile ? 22 : 26 * s));
    c.textAlign = 'right'; c.fillText('Владивосток', lx1 + 4, ly + (mobile ? 22 : 26 * s)); c.textAlign = 'left';
    c.fillStyle = 'rgba(200,210,230,.75)'; c.font = `500 ${fs}px Manrope, sans-serif`; c.textAlign = 'center';
    c.fillText(`${Math.max(1, Math.round(4 - prog * 3.4))} дн. до порта · 16 узлов`, (lx0 + lx1) / 2, ly - (mobile ? 10 : 12 * s)); c.textAlign = 'left';
  }

  // =========================================================
  //  Сцена 3 — ночная таможня: рентген-арка, светофор, шлагбаум
  // =========================================================
  function scene3(c, lp, t) {
    const s = S;
    skyGrad(c, ['#03050a', '#070b14', '#0c1220'], 0, GY);
    // навес с LED-полосами
    const roofY = GY - 360 * s, rx0 = mobile ? -40 : W * .3;
    c.fillStyle = '#0d1119'; c.fillRect(rx0, roofY - 50 * s, W - rx0, 50 * s);
    c.fillStyle = '#1c3c8c'; c.fillRect(rx0, roofY - 18 * s, W - rx0, 18 * s);
    c.fillStyle = '#e9f0ff'; c.font = `700 ${12 * s}px Unbounded, sans-serif`; c.textBaseline = 'middle';
    c.fillText('ТАМОЖЕННЫЙ  КОНТРОЛЬ  ·  CUSTOMS', Math.max(rx0, 10) + 24 * s, roofY - 9 * s); c.textBaseline = 'alphabetic';
    c.globalCompositeOperation = 'lighter';
    for (let x = rx0 + 40 * s; x < W; x += 150 * s) {
      c.fillStyle = 'rgba(235,245,255,.95)'; c.fillRect(x, roofY, 90 * s, 3 * s);
      cone(c, x + 45 * s, roofY, 90 * s, 300 * s, GY - roofY + 40 * s, '200,220,255', .09);
    }
    c.globalCompositeOperation = 'source-over';
    // опоры навеса
    c.fillStyle = '#151a24';
    for (let x = rx0 + 20 * s; x < W; x += 300 * s) c.fillRect(x, roofY, 12 * s, GY - roofY);
    // мокрый асфальт с отражениями
    const ag = c.createLinearGradient(0, GY - 20 * s, 0, H);
    ag.addColorStop(0, '#151a22'); ag.addColorStop(1, '#05070a');
    c.fillStyle = ag; c.fillRect(0, GY - 20 * s, W, H);
    c.globalCompositeOperation = 'lighter';
    for (let x = rx0 + 40 * s; x < W; x += 150 * s) {
      const g = c.createLinearGradient(0, GY, 0, H); g.addColorStop(0, 'rgba(200,220,255,.12)'); g.addColorStop(1, 'rgba(200,220,255,0)');
      c.fillStyle = g; c.fillRect(x + 30 * s, GY, 30 * s, H - GY);
    }
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = 'rgba(255,255,255,.35)'; c.fillRect(0, GY + 34 * s, W, 3 * s);
    // будка
    const bx = W * (mobile ? .86 : .955);
    c.fillStyle = '#121824'; rrect(c, bx, GY - 210 * s, 110 * s, 170 * s, 6 * s); c.fill();
    const bw2 = c.createLinearGradient(0, GY - 195 * s, 0, GY - 125 * s);
    bw2.addColorStop(0, 'rgba(255,215,150,.75)'); bw2.addColorStop(1, 'rgba(200,140,80,.45)');
    c.fillStyle = bw2; c.fillRect(bx + 10 * s, GY - 195 * s, 90 * s, 70 * s);
    c.fillStyle = 'rgba(40,30,20,.35)'; for (let y = GY - 192 * s; y < GY - 125 * s; y += 7 * s) c.fillRect(bx + 10 * s, y, 90 * s, 2 * s);
    c.globalCompositeOperation = 'lighter'; bokeh(c, bx + 55 * s, GY - 160 * s, 120 * s, '255,190,110', .12); c.globalCompositeOperation = 'source-over';
    // позиции: арка, шлагбаум
    const archX = mobile ? W * .1 : W * .38, px = mobile ? W * .95 : W * .9;
    const armL = 220 * s, stopX = px - armL - 245 * s;
    // движение: медленно через арку, стоп, после шлагбаума — газ
    let x, spin;
    if (lp < .45) { const a = seg(lp, 0, .45); x = lerp(-260 * s, stopX, easeOut(a)); spin = (1 - a) * .6; }
    else if (lp < .66) { x = stopX; spin = 0; }
    else { const b = seg(lp, .66, 1); x = lerp(stopX, W + 320 * s, b * b); spin = Math.min(1, b * 3); }
    const go = lp > .55;
    // светофор
    c.fillStyle = '#0a0a0c'; rrect(c, bx - 34 * s, GY - 270 * s, 18 * s, 40 * s, 4 * s); c.fill();
    c.globalCompositeOperation = 'lighter';
    bokeh(c, bx - 25 * s, GY - 260 * s, (go ? 6 : 22) * s, '255,50,40', go ? .2 : .9);
    bokeh(c, bx - 25 * s, GY - 241 * s, (go ? 22 : 6) * s, '43,212,125', go ? .9 : .2);
    c.globalCompositeOperation = 'source-over';
    // столб шлагбаума
    c.fillStyle = '#20242c'; c.fillRect(px - 10 * s, GY - 120 * s, 20 * s, 120 * s);
    // шлагбаум и столбики стоят за полосой — машина проезжает перед ними
    // стрела шлагбаума
    const ang = easeIO(seg(lp, .58, .68)) * Math.PI * .47;
    c.save(); c.translate(px, GY - 105 * s); c.rotate(ang);
    for (let i = 0; i < 10; i++) { c.fillStyle = i % 2 ? '#eee' : '#d8262c'; c.fillRect(-armL + i * armL / 10, -5 * s, armL / 10, 10 * s); }
    c.globalCompositeOperation = 'lighter';
    for (let i = 1; i < 10; i += 3) bokeh(c, -armL + i * armL / 10, 0, 10 * s, '255,60,60', .5 + .5 * Math.sin(t * 5 + i));
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = '#20242c'; c.beginPath(); c.arc(0, 0, 13 * s, 0, 7); c.fill();
    c.restore();
    for (let i = 0; i < 6; i++) { c.fillStyle = i % 2 ? '#111' : '#f5c400'; c.fillRect(px + 60 * s, GY + 10 * s - (i + 1) * 18 * s, 22 * s, 18 * s); }
    // задняя стойка арки
    const aw = 110 * s, ah = 230 * s;
    c.fillStyle = '#1a1f2a'; c.fillRect(archX - aw / 2 - 16 * s, GY - ah - 10 * s, 16 * s, ah + 10 * s);
    // машина + рентген внутри арки
    const pitch = lp < .45 ? Math.sin(seg(lp, .32, .45) * Math.PI) * .016 : (lp > .66 && lp < .8 ? -Math.sin(seg(lp, .66, .8) * Math.PI) * .012 : 0);
    const opts = { env: 'led', rot: x / (41 * s), spin, pitch, brake: lp > .3 && lp < .66 ? 1 : 0, lights: .7, reflect: .25, floor: 'rgba(16,20,28,.2)', floorEnd: 'rgba(5,7,10,1)' };
    drawCar(c, x, GY, s, opts);
    c.save(); c.beginPath(); c.rect(archX - aw / 2, GY - ah, aw, ah); c.clip();
    c.fillStyle = 'rgba(2,10,20,.92)'; c.fillRect(archX - aw / 2, GY - ah, aw, ah);
    c.globalCompositeOperation = 'lighter';
    drawCar(c, x, GY, s, { ...opts, env: 'xray', lights: 0, brake: 0, reflect: 0 });
    for (let y = GY - ah; y < GY; y += 6 * s) { c.fillStyle = 'rgba(80,200,255,.04)'; c.fillRect(archX - aw / 2, y, aw, 1); }
    c.restore();
    // передняя часть арки
    c.fillStyle = '#1e2430'; c.fillRect(archX + aw / 2, GY - ah - 10 * s, 16 * s, ah + 10 * s);
    c.fillStyle = '#1e2430'; c.fillRect(archX - aw / 2 - 16 * s, GY - ah - 34 * s, aw + 32 * s, 26 * s);
    c.globalCompositeOperation = 'lighter';
    const scanY = GY - ah + ((t * 160) % ah);
    c.fillStyle = 'rgba(120,230,255,.9)'; c.fillRect(archX - aw / 2, scanY, aw, 2);
    c.fillStyle = 'rgba(80,200,255,.8)'; c.fillRect(archX - aw / 2 - 16 * s, GY - ah - 10 * s, aw + 32 * s, 3);
    bokeh(c, archX, GY - ah - 20 * s, 120 * s, '80,200,255', .25);
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = 'rgba(170,230,255,.9)'; c.font = `700 ${10 * s}px Unbounded, sans-serif`; c.textAlign = 'center';
    c.fillText('X-RAY', archX, GY - ah - 17 * s); c.textAlign = 'left';
    // плашка
    const ok = seg(lp, .5, .57) * (1 - seg(lp, .8, .88));
    if (ok > 0) {
      const oy = GY - 215 * s - (1 - ok) * 20;
      c.globalAlpha = ok;
      const ox = stopX - 140 * s;
      c.fillStyle = '#2bd47d'; rrect(c, ox - 100 * s, oy - 22 * s, 200 * s, 44 * s, 22 * s); c.fill();
      c.fillStyle = '#04140b'; c.font = `700 ${15 * s}px Manrope, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('✓  Пошлины оплачены', ox, oy + 1);
      c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.globalAlpha = 1;
    }
  }

  // =========================================================
  //  Сцена 4 — эвакуатор на трассе в сумерках
  // =========================================================
  const TM = window.TRUCK_META;
  function drawTruck(c, x, gy, s, t, rot, env) {
    if (!truckReady) return;
    const tu = 81.17 / TM.scale; // единиц на пиксель спрайта (1 м = 81.17 ед.)
    c.save(); c.translate(x, gy); c.scale(s, s);
    // тень
    c.save(); c.scale(1, .05);
    const sh = c.createRadialGradient(0, 0, 10, 0, 0, 450);
    sh.addColorStop(0, 'rgba(0,0,0,.75)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = sh; c.beginPath(); c.arc(0, 0, 450, 0, 7); c.fill(); c.restore();
    // машина на платформе
    const deckX = ((TM.deck.x0 + TM.deck.x1) / 2 - TM.w / 2) * tu - 30, deckY = (TM.deck.y - TM.ground) * tu;
    drawCar(c, deckX, deckY, 1, { env, rot: 0, shine: Math.sin(t * .8) * 160 });
    // ремни
    c.strokeStyle = 'rgba(245,196,0,.9)'; c.lineWidth = 2.2;
    [wheelLocal(0)[0], wheelLocal(1)[0]].forEach(wx => { c.beginPath(); c.moveTo(deckX + wx - 34, deckY); c.lineTo(deckX + wx, deckY - 30); c.lineTo(deckX + wx + 34, deckY); c.stroke(); });
    c.drawImage(SPR.truck.body, -TM.w / 2 * tu, -TM.ground * tu, TM.w * tu, TM.h * tu);
    TM.wheels.forEach(w => {
      const sp = TM['sprite_' + w.sprite], img = SPR.truck[w.sprite + 'Blur'] || SPR.truck[w.sprite];
      c.drawImage(img, (w.x - TM.w / 2) * tu - sp.c * tu, (w.y - TM.ground) * tu - sp.cy * tu, sp.size * tu, sp.size * tu);
    });
    // маячки, фары, фонари
    c.globalCompositeOperation = 'lighter';
    const f = TM.flashers[0], fx = (f[0] - TM.w / 2) * tu, fyy = (f[1] - TM.ground) * tu;
    const blink = (Math.sin(t * 9) > .2 ? 1 : 0), blink2 = (Math.sin(t * 9 + 2.5) > .2 ? 1 : 0);
    glow(c, fx - 30, fyy, 70, `rgba(255,150,20,${.85 * blink})`); glow(c, fx + 30, fyy, 70, `rgba(255,150,20,${.85 * blink2})`);
    glow(c, fx, fyy, 260, `rgba(255,140,20,${.12 * (blink + blink2)})`);
    const hl = TM.headlight, hx = (hl[0] - TM.w / 2) * tu, hy = (hl[1] - TM.ground) * tu;
    const lg = c.createLinearGradient(hx, 0, hx + 700, 0);
    lg.addColorStop(0, 'rgba(255,240,215,.35)'); lg.addColorStop(1, 'rgba(255,240,215,0)');
    c.fillStyle = lg; c.beginPath(); c.moveTo(hx, hy - 6); c.lineTo(hx + 720, hy - 80); c.lineTo(hx + 720, hy + 110); c.lineTo(hx, hy + 6); c.fill();
    glow(c, hx, hy, 30, 'rgba(255,245,225,.9)');
    const tl = TM.taillight; glow(c, (tl[0] - TM.w / 2) * tu, (tl[1] - TM.ground) * tu, 40, 'rgba(255,30,30,.8)');
    c.globalCompositeOperation = 'source-over';
    c.restore();
  }
  function scene4(c, lp, t) {
    const s = S;
    skyGrad(c, ['#070a1c', '#1a1a3c', '#6a3448', '#d0704a'], 0, GY - 40 * s);
    // заходящее солнце за дымкой
    c.globalCompositeOperation = 'lighter';
    bokeh(c, W * .22, GY - 70 * s, 300 * s, '255,140,80', .35);
    c.globalCompositeOperation = 'source-over';
    const mv = t * 90 + lp * W * 1.6;
    // далёкий город
    const r = rng(5);
    for (let k = 0; k < 2; k++) {
      let x = -((mv * .04) % (W * 1.2)) + k * W * 1.2;
      const r3 = rng(9);
      while (x < (k + 1) * W * 1.2 - ((mv * .04) % (W * 1.2))) {
        const w = (20 + r3() * 50) * s, h = (20 + r3() * 90) * s;
        c.fillStyle = '#120f22'; c.fillRect(x, GY - 40 * s - h, w, h);
        for (let i = 0; i < 4; i++) { c.fillStyle = `rgba(255,200,130,${.3 + r3() * .4})`; c.fillRect(x + r3() * w, GY - 40 * s - r3() * h, 2, 2); }
        x += w + 4;
      }
    }
    // дымка у горизонта
    const hz = c.createLinearGradient(0, GY - 120 * s, 0, GY);
    hz.addColorStop(0, 'rgba(200,110,90,0)'); hz.addColorStop(1, 'rgba(120,70,80,.55)');
    c.fillStyle = hz; c.fillRect(0, GY - 120 * s, W, 120 * s);
    // дорога
    const rg = c.createLinearGradient(0, GY - 40 * s, 0, H);
    rg.addColorStop(0, '#1a1620'); rg.addColorStop(1, '#060508');
    c.fillStyle = rg; c.fillRect(0, GY - 40 * s, W, H);
    // встречный поток: световые следы
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 8; i++) {
      const y = GY - 26 * s + (i % 3) * 5 * s, x = ((t * (1400 + i * 90) + i * 400) % (W + 900)) - 450;
      const g = c.createLinearGradient(x, 0, x + 380 * s, 0);
      const col = i % 2 ? '255,60,50' : '255,235,210';
      g.addColorStop(0, `rgba(${col},0)`); g.addColorStop(1, `rgba(${col},.55)`);
      c.fillStyle = g; c.fillRect(x, y, 380 * s, 2);
    }
    // разметка (смаз)
    for (let x = -((mv * 3.2) % (260 * s)); x < W; x += 260 * s) { c.fillStyle = 'rgba(255,240,220,.35)'; c.fillRect(x, GY + 38 * s, 160 * s, 3 * s); }
    c.globalCompositeOperation = 'source-over';
    // фонари вдоль трассы: проносятся, свет пробегает по эвакуатору
    const spacing = 620 * s, off = (mv * 2.2) % spacing;
    for (let x = W + spacing - off; x > -spacing; x -= spacing) {
      c.fillStyle = '#0b0a10'; c.fillRect(x, GY - 470 * s, 6 * s, 430 * s); c.fillRect(x - 70 * s, GY - 470 * s, 76 * s, 5 * s);
      c.globalCompositeOperation = 'lighter';
      bokeh(c, x - 66 * s, GY - 464 * s, 26 * s, '255,190,110', .9);
      cone(c, x - 66 * s, GY - 462 * s, 30 * s, 520 * s, 470 * s, '255,170,90', .1);
      bokeh(c, x - 66 * s, GY + 10 * s, 200 * s, '255,160,80', .12);
      c.globalCompositeOperation = 'source-over';
    }
    // эвакуатор
    const ts = mobile ? W * .96 / 780 : Math.min(W * .58 / 780, s * 1.05);
    const tx = (mobile ? W * .5 : CX + 20 * s) + Math.sin(t * .5) * 8;
    const bounce = Math.sin(t * 7) * .8;
    drawTruck(c, tx, GY + 26 * s + bounce, ts, t, t * 16, 'dusk');
    // отбойник на переднем плане (смаз движения)
    const gy2 = Math.min(H - 20, GY + 120 * s);
    c.fillStyle = 'rgba(150,150,165,.55)'; c.fillRect(0, gy2, W, 7 * s);
    c.fillStyle = 'rgba(60,60,72,.9)'; c.fillRect(0, gy2 + 7 * s, W, 6 * s);
    for (let x = -((mv * 5) % (200 * s)); x < W; x += 200 * s) { c.fillStyle = 'rgba(25,25,30,.8)'; c.fillRect(x, gy2, 18 * s, H - gy2); }
    c.globalCompositeOperation = 'lighter';
    c.strokeStyle = 'rgba(255,220,190,.12)'; c.lineWidth = 1.4;
    for (let k = 0; k < 14; k++) {
      const y = H * (.1 + (k * .37 % 1) * .8), len = 160 + (k * 53 % 220);
      const x = W - ((t * (1300 + k * 50) + k * 337) % (W + 500));
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + len, y); c.stroke();
    }
    c.globalCompositeOperation = 'source-over';
  }

  // =========================================================
  //  Сцена 5 — салон, выдача ключей
  // =========================================================
  function scene5(c, lp, t) {
    skyGrad(c, ['#050609', '#0b0d14', '#111420'], 0, H);
    const fy = GY, wy0 = fy - 420 * S;
    c.fillStyle = '#0e1220'; c.fillRect(0, wy0, W, fy - wy0);
    const panels = Math.ceil(W / (150 * S)) + 1;
    const on = easeOut(seg(lp, .25, .6));
    for (let i = 0; i < panels; i++) {
      const x = i * 150 * S;
      const g = c.createLinearGradient(0, wy0 + 70 * S, 0, fy);
      g.addColorStop(0, `rgba(255,200,140,${.05 + .18 * on})`); g.addColorStop(1, `rgba(255,140,80,${.02 + .08 * on})`);
      c.fillStyle = g; c.fillRect(x + 4 * S, wy0 + 70 * S, 142 * S, fy - wy0 - 70 * S);
    }
    c.fillStyle = '#05070c'; c.fillRect(0, wy0, W, 70 * S);
    c.save();
    c.font = `800 ${34 * S}px Unbounded, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.shadowColor = `rgba(255,120,60,${.9 * on})`; c.shadowBlur = 30 * on;
    c.fillStyle = `rgba(255,255,255,${.25 + .75 * on})`;
    c.fillText('F  A  R  W  A  Y', W * .5, wy0 + 36 * S);
    c.restore();
    const fl = c.createLinearGradient(0, fy, 0, H);
    fl.addColorStop(0, '#1a1d28'); fl.addColorStop(1, '#06070b');
    c.fillStyle = fl; c.fillRect(0, fy, W, H - fy);
    c.globalAlpha = .12 * (0.3 + on);
    for (let i = 0; i < panels; i++) { c.fillStyle = '#ffb27a'; c.fillRect(i * 150 * S + 4 * S, fy + 2, 142 * S, (H - fy) * .5); }
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'lighter';
    [-1, 0, 1].forEach((k, i) => {
      const bx = CX + k * 260 * S, sw = Math.sin(t * .6 + i) * 40 * S;
      const a = on * (k === 0 ? .32 : .2);
      const g = c.createLinearGradient(0, 0, 0, fy);
      g.addColorStop(0, `rgba(255,236,210,${a})`); g.addColorStop(1, 'rgba(255,236,210,0)');
      c.fillStyle = g; c.beginPath(); c.moveTo(bx - 10, 0); c.lineTo(bx + 10, 0); c.lineTo(bx + sw + 220 * S, fy + 30 * S); c.lineTo(bx + sw - 220 * S, fy + 30 * S); c.fill();
    });
    glow(c, CX, fy + 10 * S, 380 * S, `rgba(255,170,110,${.22 * on})`);
    c.globalCompositeOperation = 'source-over';
    // поворотный подиум
    const pod = easeOut(seg(lp, .2, .4));
    if (pod > 0) {
      c.save(); c.translate(CX, fy + 6 * S); c.scale(1, .16);
      const pr = 300 * S * 1.08;
      const pg = c.createRadialGradient(0, 0, pr * .2, 0, 0, pr);
      pg.addColorStop(0, `rgba(40,44,58,${.9 * pod})`); pg.addColorStop(.92, `rgba(22,24,32,${.95 * pod})`); pg.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = pg; c.beginPath(); c.arc(0, 0, pr, 0, 7); c.fill();
      c.lineWidth = 10; c.strokeStyle = `rgba(255,120,50,${.75 * pod})`;
      c.shadowColor = '#ff6a2a'; c.shadowBlur = 30 * pod;
      const a0 = t * .8; c.beginPath(); c.arc(0, 0, pr * .93, a0, a0 + Math.PI * 1.4); c.stroke();
      c.shadowBlur = 0; c.restore();
    }
    // машина заезжает боком, затем подиум разворачивает её по скроллу
    const arrive = easeOut(seg(lp, 0, .3));
    const x = lerp(-300 * S, CX, arrive);
    const moving = arrive < 1;
    // подъезд и разворот рисуются в одной проекции (та же камера, что у кадров разворота) — без «подмены»
    const sp = META && META.spin, AR = META && META.arrive, A = SPR.arrive;
    const arriveReady = carReady && AR && A.body && A.w0 && A.w1;
    if (!arriveReady) {
      drawCar(c, x, fy, S * 1.08, { env: 'studio', rot: x / (41 * S * 1.08), spin: moving ? 1 - arrive : 0, lights: moving ? 1 : .8, brake: moving ? 0 : 1, reflect: .28, floor: 'rgba(14,16,24,.25)', floorEnd: 'rgba(6,7,11,1)' });
    } else {
      const n = sp.n, k = (418 * S * 1.08) / (5.15 * sp.scale);
      const ox = x - CX, dx = CX - sp.w / 2 * k, dy = fy - sp.ground * k, dw = sp.w * k, dh = sp.h * k;
      const spinOn = SPR.spin[0] ? seg(lp, .32, .36) : 0;      // короткий кроссфейд на идентичный кадр
      const fi = seg(lp, .36, .97) * n, kk = Math.round(fi) % n;
      const wheelSpin = moving ? Math.min(1, (1 - arrive) * 1.6) : 0;
      const drawArrive = (alpha) => {
        c.save(); c.globalAlpha = alpha;
        c.drawImage(A.body, dx + ox, dy, dw, dh);
        AR.wheels.forEach((w, i) => {
          const img = i ? A.w1 : A.w0, bl = i ? A.b1 : A.b0;
          const wx = dx + ox + w.x * k, wy = dy + w.y * k, rot = ox / (w.r * k); // в точке остановки угол = 0, как в кадре разворота
          c.save(); c.translate(wx, wy);
          c.save(); c.rotate(rot); c.drawImage(img, -w.cx * k, -w.cy * k, w.size * k, w.size * k); c.restore();
          if (wheelSpin > .05 && bl) { c.globalAlpha = alpha * wheelSpin; c.drawImage(bl, -w.cx * k, -w.cy * k, w.size * k, w.size * k); }
          c.restore();
        });
        c.restore();
      };
      const drawSpin = (alpha) => { const im = SPR.spin[kk] || SPR.spin[0]; if (im) { c.save(); c.globalAlpha = alpha; c.drawImage(im, dx, dy, dw, dh); c.restore(); } };
      const drawAll = () => { if (spinOn < 1) drawArrive(1); if (spinOn > 0) drawSpin(spinOn); };
      // тень
      c.save(); c.translate(CX + (spinOn > 0 ? 0 : ox), fy); c.scale(1, .1);
      const sh = c.createRadialGradient(0, 0, 10, 0, 0, 270 * S);
      sh.addColorStop(0, 'rgba(0,0,0,.75)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = sh; c.beginPath(); c.arc(0, 0, 270 * S, 0, 7); c.fill(); c.restore();
      // отражение на глянцевом полу
      c.save(); c.translate(0, fy * 2); c.scale(1, -1); c.globalAlpha = .22; drawAll(); c.restore();
      const fg = c.createLinearGradient(0, fy, 0, fy + 170 * S);
      fg.addColorStop(0, 'rgba(14,16,24,.2)'); fg.addColorStop(1, 'rgba(6,7,11,1)');
      c.fillStyle = fg; c.fillRect(0, fy + 1, W, 175 * S);
      drawAll();
      // свет фар при подъезде и стопы при остановке
      c.globalCompositeOperation = 'lighter';
      const frontX = dx + ox + (sp.w / 2 + 2.5 * sp.scale * 1.02) * k, lightY = dy + (sp.ground - .78 * sp.scale) * k;
      if (spinOn < 1) {
        const L = (moving ? 1 : .6) * (1 - spinOn);
        const lg = c.createLinearGradient(frontX, 0, frontX + 500 * S, 0);
        lg.addColorStop(0, `rgba(210,235,255,${.3 * L})`); lg.addColorStop(1, 'rgba(210,235,255,0)');
        c.fillStyle = lg; c.beginPath(); c.moveTo(frontX, lightY - 5); c.lineTo(frontX + 520 * S, lightY - 70 * S); c.lineTo(frontX + 520 * S, lightY + 90 * S); c.lineTo(frontX, lightY + 5); c.fill();
      }
      c.globalCompositeOperation = 'source-over';
    }
    if (on > 0) {
      c.globalCompositeOperation = 'lighter';
      sparks.forEach(p => {
        let y = (p.y * H - t * 30 * p.v) % H; if (y < 0) y += H;
        c.fillStyle = `rgba(255,200,120,${on * (.3 + .4 * Math.abs(Math.sin(t * 2 + p.p)))})`;
        c.beginPath(); c.arc(p.x * W, y, p.s, 0, 7); c.fill();
      });
      c.globalCompositeOperation = 'source-over';
    }
    const kA = seg(lp, .55, .7);
    if (kA > 0) {
      const ky = fy - 310 * S * 1.08 + Math.sin(t * 2) * 6 - (1 - kA) * 30;
      c.save(); c.globalAlpha = kA; c.translate(CX, ky); c.rotate(Math.sin(t * 1.5) * .15);
      glow(c, 0, 0, 70 * S, 'rgba(255,140,60,.5)');
      c.fillStyle = '#15171d'; rrect(c, -22 * S, -34 * S, 44 * S, 68 * S, 18 * S); c.fill();
      c.strokeStyle = 'rgba(255,255,255,.3)'; c.lineWidth = 1.5; c.stroke();
      c.fillStyle = '#ff5a1f'; c.beginPath(); c.arc(0, -8 * S, 7 * S, 0, 7); c.fill();
      c.fillStyle = 'rgba(255,255,255,.6)'; rrect(c, -10 * S, 8 * S, 20 * S, 4 * S, 2); c.fill(); rrect(c, -10 * S, 16 * S, 20 * S, 4 * S, 2); c.fill();
      c.strokeStyle = '#c9ced6'; c.lineWidth = 3 * S; c.beginPath(); c.arc(0, -46 * S, 12 * S, 0, 7); c.stroke();
      c.restore();
    }
  }

  const scenes = [scene1, scene2, scene3, scene4, scene5];

  // ---------- переход: диагональная шторка со световой полосой ----------
  function transition(i, k, t) {
    scenes[i + 1](bctx, 0, t);
    const e = easeIO(k), slant = H * .35;
    const edge = lerp(W + slant + 40, -40, e);
    ctx.save();
    ctx.beginPath(); ctx.moveTo(edge, 0); ctx.lineTo(W + slant + 40, 0); ctx.lineTo(W + slant + 40, H); ctx.lineTo(edge - slant, H); ctx.closePath();
    ctx.clip(); ctx.drawImage(buf, 0, 0, W, H); ctx.restore();
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    ctx.translate(edge, 0); ctx.transform(1, 0, -slant / H, 1, 0, 0);
    const g = ctx.createLinearGradient(-60, 0, 20, 0);
    g.addColorStop(0, 'rgba(255,120,50,0)'); g.addColorStop(.75, 'rgba(255,140,70,.45)'); g.addColorStop(1, 'rgba(255,240,220,.9)');
    ctx.fillStyle = g; ctx.fillRect(-60, 0, 80, H);
    ctx.restore();
  }

  // ---------- цикл ----------
  const stageTexts = document.querySelectorAll('.stage-text');
  const pills = document.querySelectorAll('#stages button');
  const counter = document.getElementById('stageCounter');
  let lastActive = -1;
  const TR = 0.2;

  function readScroll() {
    const r = story.getBoundingClientRect();
    target = clamp(-r.top / (story.offsetHeight - innerHeight));
  }
  function frame(now) {
    time = now / 1000;
    cur += (target - cur) * 0.09;
    if (Math.abs(target - cur) < 0.00005) cur = target;
    const f = Math.min(cur * STAGES, STAGES - 0.0001);
    const i = Math.floor(f), lp = f - i;
    const local = i < STAGES - 1 ? clamp(lp / (1 - TR)) : lp;
    if (story.getBoundingClientRect().bottom > 0) {
      scenes[i](ctx, local, time);
      if (i < STAGES - 1 && lp > 1 - TR) transition(i, (lp - (1 - TR)) / TR, time);
    }
    const active = (i < STAGES - 1 && lp > 1 - TR / 2) ? i + 1 : i;
    if (active !== lastActive) {
      stageTexts.forEach((el, n) => el.classList.toggle('is-active', n === active));
      pills.forEach((el, n) => el.classList.toggle('active', n === active));
      if (counter) counter.textContent = `0${active + 1} / 0${STAGES}`;
      lastActive = active;
    }
    pills.forEach((el, n) => { el.querySelector('i').style.width = (clamp(f - n) * 100) + '%'; });
    requestAnimationFrame(frame);
  }

  pills.forEach(btn => btn.addEventListener('click', () => {
    const n = +btn.dataset.go;
    const y = story.offsetTop + ((n + 0.35) / STAGES) * (story.offsetHeight - innerHeight);
    window.scrollTo({ top: y, behavior: 'smooth' });
  }));

  addEventListener('resize', resize);
  addEventListener('scroll', readScroll, { passive: true });
  resize(); readScroll(); cur = target;
  requestAnimationFrame(frame);
})();
