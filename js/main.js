/* =========================================================
   Интерфейс: прелоадер, меню, анимации появления, счётчики,
   3D-карточки, магнитные кнопки, калькулятор, форма
   ========================================================= */

// ---------- Прелоадер (ждёт картинки сцены, но не дольше 3.5 c) ----------
(() => {
  const loader = document.getElementById('loader');
  const num = document.getElementById('loaderNum');
  const bar = loader.querySelector('.loader__road i');
  document.body.classList.add('loading');
  let real = 0, shown = 0, finished = false;
  const start = performance.now();
  addEventListener('scene-progress', e => real = e.detail);
  function tick(now) {
    const el = now - start;
    const goal = Math.max(Math.min(el / 1200, 1) * .6, real, el > 3500 ? 1 : 0);
    shown += (goal - shown) * .08;
    num.textContent = Math.round(shown * 200);
    bar.style.width = (shown * 100) + '%';
    if (shown > .995 && el > 900 && !finished) {
      finished = true; num.textContent = 200;
      setTimeout(() => { loader.classList.add('done'); document.body.classList.remove('loading'); }, 150);
      return;
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
})();

// ---------- Шапка и меню ----------
const header = document.getElementById('header');
addEventListener('scroll', () => header.classList.toggle('scrolled', scrollY > 40), { passive: true });
const burger = document.getElementById('burger');
const nav = document.getElementById('nav');
burger.addEventListener('click', () => { burger.classList.toggle('open'); nav.classList.toggle('open'); });
nav.querySelectorAll('a').forEach(a => a.addEventListener('click', () => { burger.classList.remove('open'); nav.classList.remove('open'); }));

// ---------- Свечение за курсором ----------
const glowEl = document.getElementById('cursorGlow');
let gx = innerWidth / 2, gy = innerHeight / 2, tx = gx, ty = gy;
addEventListener('mousemove', e => { tx = e.clientX; ty = e.clientY; });
(function moveGlow() {
  gx += (tx - gx) * .12; gy += (ty - gy) * .12;
  glowEl.style.transform = `translate(${gx}px, ${gy}px)`;
  requestAnimationFrame(moveGlow);
})();

// ---------- Появление при скролле + счётчики ----------
function countUp(el) {
  const to = +el.dataset.count, suf = el.dataset.suffix || '';
  const start = performance.now(), dur = 1600;
  (function step(now) {
    const k = Math.min(1, (now - start) / dur), e = 1 - Math.pow(1 - k, 4);
    el.textContent = Math.round(to * e) + suf;
    if (k < 1) requestAnimationFrame(step);
  })(start);
}
const io = new IntersectionObserver(entries => {
  entries.forEach(en => {
    if (!en.isIntersecting) return;
    en.target.classList.add('visible');
    en.target.querySelectorAll('[data-count]').forEach(countUp);
    en.target.querySelectorAll('.progress i').forEach(i => i.style.width = i.dataset.w + '%');
    io.unobserve(en.target);
  });
}, { threshold: 0.15 });

// ---------- Карточки "в пути" (ЗАМЕНИ на свои машины и фото) ----------
const pimg = id => `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=800`;
const cars = [
  { name: 'Mercedes-AMG GLE 53', meta: '2023 · 3.0 гибрид · 24 000 км', from: 'Германия', to: 'Новосибирск', p: 72, img: pimg(35440180), status: 'В пути', st: '#ff5a1f' },
  { name: 'Zeekr 001', meta: '2025 · электро · новый', from: 'Китай', to: 'Москва', p: 38, img: pimg(29802094), status: 'Растаможка', st: '#ffb36b' },
  { name: 'Kia Carnival', meta: '2023 · 2.2 дизель · 28 000 км', from: 'Корея', to: 'Екатеринбург', p: 94, img: pimg(20071941), status: 'Почти у вас', st: '#2bd47d' },
  { name: 'BMW X5 xDrive40i', meta: '2022 · 3.0 бензин · 52 000 км', from: 'Германия', to: 'Казань', p: 55, img: pimg(19909381), status: 'В пути', st: '#ff5a1f' },
  { name: 'Toyota Land Cruiser', meta: '2021 · 3.5 бензин · 61 000 км', from: 'ОАЭ', to: 'Краснодар', p: 18, img: pimg(15279958), status: 'Выкуплен', st: '#3b6cff' },
  { name: 'Lexus RX', meta: '2022 · гибрид · 33 000 км', from: 'Япония', to: 'Владивосток', p: 64, img: pimg(1005632), status: 'В порту', st: '#ffb36b' },
];
document.getElementById('transitList').innerHTML = cars.map(c => `
  <article class="car-card reveal">
    <div class="car-card__img">
      <span class="car-card__flag">${c.from}</span>
      <span class="car-card__status" style="--st:${c.st}">${c.status}</span>
      <img src="${c.img}" alt="${c.name}" loading="lazy" onload="this.classList.add('loaded')">
    </div>
    <div class="car-card__body">
      <h3>${c.name}</h3>
      <div class="meta">${c.meta}</div>
      <div class="route"><span>${c.from}</span><span>${c.p}%</span><span>${c.to}</span></div>
      <div class="progress"><i data-w="${c.p}"></i></div>
    </div>
  </article>`).join('');

document.querySelectorAll('.reveal').forEach(el => io.observe(el));

// ---------- 3D-наклон карточек стран ----------
document.querySelectorAll('.tilt').forEach(card => {
  card.addEventListener('mousemove', e => {
    const r = card.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    card.style.transform = `rotateY(${(x - .5) * 14}deg) rotateX(${(.5 - y) * 14}deg) translateZ(0)`;
    card.style.setProperty('--mx', x * 100 + '%'); card.style.setProperty('--my', y * 100 + '%');
  });
  card.addEventListener('mouseleave', () => { card.style.transform = ''; });
});

// ---------- Магнитные кнопки ----------
if (matchMedia('(hover: hover)').matches) {
  document.querySelectorAll('.magnetic').forEach(btn => {
    btn.addEventListener('mousemove', e => {
      const r = btn.getBoundingClientRect();
      btn.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * .25}px, ${(e.clientY - r.top - r.height / 2) * .35}px)`;
    });
    btn.addEventListener('mouseleave', () => { btn.style.transform = ''; });
  });
}

// ---------- Калькулятор ----------
/* ВАЖНО: это упрощённая модель для примера. Ставки пошлин, утильсбора и курс
   меняются — перед запуском сайта проверь и поправь значения ниже. */
const CALC = {
  eur: 100,              // курс евро, ₽
  // доставка до РФ по странам, ₽
  delivery: { jp: 180000, kr: 160000, cn: 140000, eu: 260000, us: 420000, ae: 230000 },
  // ставки €/см³ для авто 3–5 лет и старше 5 лет (физлица, по объёму)
  tiers: [ // [до см³, 3–5 лет, старше 5]
    [1000, 1.5, 3.0], [1500, 1.7, 3.2], [1800, 2.5, 3.5], [2300, 2.7, 4.8], [3000, 3.0, 5.0], [Infinity, 3.6, 5.7],
  ],
  under3: { percent: 0.48, minPerCc: 3.5 }, // до 3 лет: % от цены, но не меньше €/см³
  util: [3400, 5200, 5200],   // утильсбор (личное пользование), ₽
  broker: 60000,             // брокер, СБКТС, ЭПТС, ₽
  service: 100000,           // услуги компании, ₽
};
const $ = id => document.getElementById(id);
const fmt = n => Math.round(n).toLocaleString('ru-RU') + ' ₽';
let age = 1, country = 'kr';

function segGroup(id, cb) {
  $(id).querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
    $(id).querySelectorAll('button').forEach(x => x.classList.remove('on'));
    b.classList.add('on'); cb(b.dataset.v); calc();
  }));
}
segGroup('cAge', v => age = +v);
segGroup('cCountry', v => country = v);

function fillRange(el) { el.style.setProperty('--fill', ((el.value - el.min) / (el.max - el.min) * 100) + '%'); }

function calc() {
  const price = +$('cPrice').value, vol = +$('cVolume').value;
  $('cPriceOut').textContent = fmt(price);
  $('cVolumeOut').textContent = vol.toLocaleString('ru-RU') + ' см³';
  fillRange($('cPrice')); fillRange($('cVolume'));

  let duty;
  if (age === 0) duty = Math.max(price * CALC.under3.percent, vol * CALC.under3.minPerCc * CALC.eur);
  else { const t = CALC.tiers.find(r => vol <= r[0]); duty = vol * (age === 1 ? t[1] : t[2]) * CALC.eur; }

  const parts = [
    ['Автомобиль', price, '#ffffff'],
    ['Доставка', CALC.delivery[country], '#3b6cff'],
    ['Таможенная пошлина', duty, '#ff5a1f'],
    ['Утильсбор', CALC.util[age], '#ffb36b'],
    ['Брокер и документы', CALC.broker, '#2bd47d'],
    ['Наши услуги', CALC.service, '#b27cff'],
  ];
  const total = parts.reduce((s, p) => s + p[1], 0);
  const max = Math.max(...parts.map(p => p[1]));
  $('calcBars').innerHTML = parts.map(([n, v, col]) =>
    `<div class="bar" style="--col:${col}"><span>${n}</span><b>${fmt(v)}</b><i style="--w:${(v / max * 100).toFixed(1)}%"></i></div>`).join('');
  animateNumber($('calcTotal'), total);
}
let shown = 0, anim;
function animateNumber(el, to) {
  cancelAnimationFrame(anim);
  const from = shown, start = performance.now();
  (function step(now) {
    const k = Math.min(1, (now - start) / 500);
    shown = from + (to - from) * (1 - Math.pow(1 - k, 3));
    el.textContent = fmt(shown);
    if (k < 1) anim = requestAnimationFrame(step);
  })(start);
}
['cPrice', 'cVolume'].forEach(id => $(id).addEventListener('input', calc));
calc();

// ---------- Кнопка «Пропустить», прогресс, плавающая кнопка ----------
const storyEl = document.querySelector('.story');
document.getElementById('skipStory').addEventListener('click', () => {
  document.getElementById('countries').scrollIntoView({ behavior: 'smooth' });
});
const progressTop = document.getElementById('progressTop');
const fab = document.getElementById('fab');
const skipBtn = document.getElementById('skipStory');
addEventListener('scroll', () => {
  const max = document.documentElement.scrollHeight - innerHeight;
  progressTop.style.transform = `scaleX(${scrollY / max})`;
  const afterStory = scrollY > storyEl.offsetHeight - innerHeight * .5;
  fab.classList.toggle('show', afterStory);
}, { passive: true });

// ---------- Окно страны ----------
const COUNTRIES = {
  jp: { code: 'JP', title: 'Япония', c1: '#ff3b5c', c2: '#ffffff', calc: 'jp',
    lead: 'Японские аукционы — самый прозрачный рынок: у каждой машины есть аукционный лист с оценкой состояния и схемой всех дефектов.',
    stats: [['40–60', 'дней доставка'], ['от 3 лет', 'выгодная растаможка'], ['4.5+', 'оценки авто']],
    why: ['Аукционный лист с оценкой — видно каждую царапину', 'Аккуратная эксплуатация и честный пробег', 'Огромный выбор гибридов и праворульных авто', 'Короткое плечо: порт Владивостока рядом'],
    route: [['Аукцион', 'Токио / Нагоя'], ['Порт', 'Владивосток'], ['Вы', 'ваш город']],
    models: ['Toyota Land Cruiser', 'Lexus RX', 'Honda Vezel', 'Toyota Alphard', 'Nissan X-Trail', 'Subaru Forester'] },
  kr: { code: 'KR', title: 'Корея', c1: '#3b6cff', c2: '#ff3b5c', calc: 'kr',
    lead: 'В Корее машины продаются с полной историей обслуживания и страховых случаев — всё проверяется по VIN до покупки.',
    stats: [['30–45', 'дней доставка'], ['левый', 'руль'], ['100%', 'история по VIN']],
    why: ['Полная история ДТП и ТО по базе страховых', 'Свежие авто 2–4 лет с небольшим пробегом', 'Kia и Hyundai дешевле, чем у дилера в РФ', 'Регулярные рейсы до Владивостока'],
    route: [['Площадка', 'Сеул / Инчхон'], ['Порт', 'Владивосток'], ['Вы', 'ваш город']],
    models: ['Kia Carnival', 'Hyundai Palisade', 'Genesis GV80', 'Kia Sorento', 'Hyundai Santa Fe'] },
  cn: { code: 'CN', title: 'Китай', c1: '#ff3b3b', c2: '#ffd23b', calc: 'cn',
    lead: 'Новые электромобили и гибриды напрямую от дилеров Китая — с полной комплектацией и русификацией.',
    stats: [['25–40', 'дней доставка'], ['новые', 'авто 0 км'], ['EV', 'и гибриды']],
    why: ['Новые машины в максимальных комплектациях', 'Русификация мультимедиа под ключ', 'Доставка по суше через Казахстан или Забайкальск', 'Цены ниже, чем у официальных дилеров'],
    route: [['Дилер', 'Пекин / Гуанчжоу'], ['Граница', 'Забайкальск'], ['Вы', 'ваш город']],
    models: ['Zeekr 001', 'Zeekr 7X', 'Li Auto L9', 'BYD Han', 'Xiaomi SU7', 'Lixiang L7'] },
  eu: { code: 'EU', title: 'Европа', c1: '#ffd23b', c2: '#ff3b3b', calc: 'eu',
    lead: 'Премиальные автомобили из Германии, Нидерландов и Италии с сервисной историей у официальных дилеров.',
    stats: [['30–50', 'дней доставка'], ['премиум', 'сегмент'], ['ТО', 'у официалов']],
    why: ['Сервисная история у официальных дилеров', 'Богатые комплектации и редкие цвета', 'Проверка на месте нашим специалистом', 'Логистика через Беларусь или Грузию'],
    route: [['Дилер', 'Германия'], ['Транзит', 'Беларусь'], ['Вы', 'ваш город']],
    models: ['Mercedes GLE', 'BMW X5', 'Porsche Cayenne', 'Audi Q7', 'Mercedes G-Class'] },
  us: { code: 'US', title: 'США', c1: '#3b6cff', c2: '#ffffff', calc: 'us',
    lead: 'Самый большой выбор в мире: пикапы, маслкары и премиум с аукционов Copart и IAAI и от дилеров.',
    stats: [['60–90', 'дней доставка'], ['V8', 'и пикапы'], ['Carfax', 'отчёт']],
    why: ['Огромный выбор и низкие цены на рынке', 'Отчёт Carfax по каждой машине', 'Пикапы и маслкары, которых нет у нас', 'Морем через Европу или Грузию'],
    route: [['Аукцион', 'США'], ['Порт', 'Поти / Клайпеда'], ['Вы', 'ваш город']],
    models: ['Ford F-150', 'Dodge Challenger', 'Cadillac Escalade', 'Jeep Grand Cherokee', 'Tesla Model Y'] },
  ae: { code: 'AE', title: 'ОАЭ', c1: '#2bd47d', c2: '#ffffff', calc: 'ae',
    lead: 'Дубай — хаб машин со всего мира: дилерские авто, редкие комплектации и быстрая логистика.',
    stats: [['20–35', 'дней доставка'], ['GCC', 'спецификации'], ['быстро', 'оформление']],
    why: ['Свежие дилерские авто с гарантией', 'Редкие комплектации и топовые версии', 'Быстрая доставка морем или через Казахстан', 'Удобные платежи'],
    route: [['Дилер', 'Дубай'], ['Порт', 'Новороссийск'], ['Вы', 'ваш город']],
    models: ['Toyota Land Cruiser 300', 'Lexus LX', 'Mercedes G 63', 'Range Rover', 'Nissan Patrol'] },
};
const modal = document.getElementById('countryModal');
let currentCountry = null;
function openCountry(key) {
  const d = COUNTRIES[key]; currentCountry = key;
  const panel = modal.querySelector('.modal__panel');
  panel.style.setProperty('--c1', d.c1); panel.style.setProperty('--c2', d.c2);
  $('mCode').textContent = d.code; $('mTitle').textContent = d.title; $('mLead').textContent = d.lead;
  $('mStats').innerHTML = d.stats.map(([b, s]) => `<div><b>${b}</b><span>${s}</span></div>`).join('');
  $('mWhy').innerHTML = d.why.map(w => `<li>${w}</li>`).join('');
  $('mRoute').innerHTML = d.route.map(([b, s]) => `<div><b>${b}</b>${s}</div>`).join('');
  $('mModels').innerHTML = d.models.map(m => `<span>${m}</span>`).join('');
  panel.scrollTop = 0;
  modal.classList.add('open'); modal.setAttribute('aria-hidden', 'false');
  document.body.classList.add('modal-open');
}
function closeModal() { modal.classList.remove('open'); modal.setAttribute('aria-hidden', 'true'); document.body.classList.remove('modal-open'); }
document.querySelectorAll('[data-country]').forEach(card => {
  card.addEventListener('click', () => openCountry(card.dataset.country));
  card.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openCountry(card.dataset.country); } });
});
modal.querySelectorAll('[data-close]').forEach(el => el.addEventListener('click', closeModal));
addEventListener('keydown', e => { if (e.key === 'Escape') { closeModal(); closeSelects(); } });
$('mCalc').addEventListener('click', () => {
  const btn = $('cCountry').querySelector(`[data-v="${COUNTRIES[currentCountry].calc}"]`);
  closeModal(); btn.click();
  setTimeout(() => $('calc').scrollIntoView({ behavior: 'smooth' }), 250);
});
$('mLead2').addEventListener('click', () => {
  setSelect('country', COUNTRIES[currentCountry].title);
  closeModal();
  setTimeout(() => $('contact').scrollIntoView({ behavior: 'smooth' }), 250);
});

// ---------- Кастомные выпадающие списки ----------
function closeSelects(except) { document.querySelectorAll('.select.open').forEach(s => s !== except && s.classList.remove('open')); }
function setSelect(name, value) {
  const sel = document.querySelector(`.select[data-name="${name}"]`);
  const li = [...sel.querySelectorAll('li')].find(l => l.dataset.v === value);
  if (!li) return;
  sel.querySelectorAll('li').forEach(l => l.classList.toggle('on', l === li));
  sel.querySelector('.select__value').textContent = value;
  sel.querySelector('input').value = value;
}
document.querySelectorAll('.select').forEach(sel => {
  sel.querySelector('.select__btn').addEventListener('click', e => {
    e.stopPropagation(); closeSelects(sel); sel.classList.toggle('open');
  });
  sel.querySelectorAll('li').forEach(li => li.addEventListener('click', () => {
    setSelect(sel.dataset.name, li.dataset.v); sel.classList.remove('open');
  }));
});
document.addEventListener('click', () => closeSelects());

// ---------- Маска телефона ----------
const phone = $('phone');
phone.addEventListener('input', () => {
  let d = phone.value.replace(/\D/g, '');
  if (d.startsWith('8')) d = '7' + d.slice(1);
  if (!d.startsWith('7')) d = '7' + d;
  d = d.slice(0, 11);
  const p = [d.slice(1, 4), d.slice(4, 7), d.slice(7, 9), d.slice(9, 11)];
  let out = '+7';
  if (p[0]) out += ` (${p[0]}`; if (p[0].length === 3) out += ')';
  if (p[1]) out += ` ${p[1]}`; if (p[2]) out += `-${p[2]}`; if (p[3]) out += `-${p[3]}`;
  phone.value = d.length > 1 ? out : '';
});

// ---------- Калькулятор -> форма ----------
const countryNames = { jp: 'Япония', kr: 'Корея', cn: 'Китай', eu: 'Европа', us: 'США', ae: 'ОАЭ' };
$('calcToForm').addEventListener('click', () => {
  const ages = ['до 3 лет', '3–5 лет', 'старше 5 лет'];
  const txt = `${countryNames[country]}, ${$('cPriceOut').textContent}, ${$('cVolumeOut').textContent}, ${ages[age]} → итого ≈ ${$('calcTotal').textContent}`;
  $('calcHidden').value = txt;
  $('formCalc').hidden = false;
  $('formCalc').innerHTML = `Ваш расчёт приложен к заявке:<br><b>${txt}</b>`;
  setSelect('country', countryNames[country]);
});

// ---------- Форма ----------
// ---------- Форма ----------
/* На GitHub Pages нет сервера, поэтому заявки нужно отправлять во внешний сервис.
   Самый простой вариант — Formspree: зарегистрируйся, получи адрес вида
   https://formspree.io/f/xxxxxxx и впиши его сюда. Пока пусто — форма просто показывает уведомление. */
const FORM_ENDPOINT = '';
const toast = $('toast');
$('leadForm').addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.target;
  let ok = true;
  [form.name, form.phone].forEach(inp => {
    const bad = inp === form.phone ? inp.value.replace(/\D/g, '').length < 11 : !inp.value.trim();
    inp.parentElement.classList.toggle('error', bad);
    if (bad) ok = false;
  });
  if (!ok) return;
  if (FORM_ENDPOINT) {
    try { await fetch(FORM_ENDPOINT, { method: 'POST', body: new FormData(form), headers: { Accept: 'application/json' } }); } catch (err) { /* без сети */ }
  }
  form.reset(); $('formCalc').hidden = true;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 3500);
});
