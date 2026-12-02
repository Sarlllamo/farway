# FARWAY — лендинг «авто из-за границы под ключ»

Обычный статический сайт: HTML + CSS + JS, без сборки и без сервера.

## Как открыть у себя
Просто открой `index.html` двойным кликом в браузере.
Удобнее — в VS Code поставить расширение **Live Server**, ПКМ по `index.html` → «Open with Live Server»: страница будет сама обновляться при сохранении.

## Структура
- `index.html` — вся разметка и тексты
- `css/style.css` — стили, цвета в начале файла (`--accent` — главный оранжевый)
- `js/scene.js` — главная сцена на canvas: город → море → таможня → автовоз → салон (настройки машины в `CAR` в начале файла)
- `js/main.js` — калькулятор, карточки «в пути», форма, анимации

## Главная сцена: 3D-машина и эвакуатор
Пять сцен на canvas: аукцион (скан, табло ставок в рублях) → море (палуба судна, качка, маршрут) → таможня (рентген-арка, шлагбаум) → эвакуатор на трассе → салон (подъезд и разворот 360° одной камерой).

Машина и эвакуатор — 3D-модели, отрендеренные в картинки:
- `assets/car/body_*.webp`, `wheel_*.webp` — X7 под разный свет (cool, sodium, led, dusk, studio) и рентген (xray);
- `assets/car/spin_00…35.webp` — разворот на подиуме;
- `assets/truck/*` — эвакуатор Kenworth и его колёса;
- `js/car-meta.js` — координаты колёс, фар, платформы.

**Лицензии моделей проверь перед коммерческим запуском.** BMW X7 — CC BY-NC-SA (некоммерческая), подпись автора стоит в подвале.

Перерендерить с другими моделями (нужны Python, numpy, opencv-python):
```
MODEL=car.glb python tools/build_assets.py              # кузов, колесо, разворот
MODEL=car.glb python tools/build2.py car cool sodium led dusk xray
TRUCK=truck.glb python tools/build2.py truck dusk
MODEL=car.glb python tools/build3.py blur      # размытие вращения колёс
MODEL=car.glb python tools/build3.py arrive    # подъезд в салоне в проекции разворота
```

## Фото в карточках «в пути»
Берутся по ссылкам с Pexels (бесплатная лицензия). Надёжнее скачать в `img/` и поменять `img` в массиве `cars` (`js/main.js`).

## Что поменять под себя
- Название FARWAY: `index.html`, `js/scene.js` (вывески), `README`
- Цифры в блоке статистики и сроки по странам — `index.html`
- Машины «в пути» — массив `cars` в `js/main.js`
- Тексты про страны в окне «Подробнее» — объект `COUNTRIES` в `js/main.js`
- Ставки калькулятора — объект `CALC` в `js/main.js` (обязательно проверь актуальные ставки и курс)
- Ссылки Telegram / WhatsApp — `index.html` (блок «Заявка» и плавающая кнопка `fab`)
- Приём заявок — `FORM_ENDPOINT` в `js/main.js` (например, Formspree)

## Выложить на GitHub Pages
1. Зарегистрируйся на github.com.
2. New repository → имя, например `farway` → Public → Create.
3. «uploading an existing file» → перетащи содержимое папки (index.html, css, js) → Commit changes.
4. Settings → Pages → Source: «Deploy from a branch», Branch: `main`, папка `/ (root)` → Save.
5. Через 1–2 минуты сайт будет по адресу `https://ТВОЙ_НИК.github.io/farway/`.

Свой домен потом подключается там же: Settings → Pages → Custom domain.
