# misc-webapp

Набор веб-приложений. Чистые HTML + JS (ES-модули), без сборки. Сайт — папка `docs/`, публикуется на
GitHub Pages из `master`: https://dimmik.github.io/misc-webapp/

- Корень `docs/` — список (`docs/apps.js`), ставится как отдельное приложение.
- Каждое приложение — папка `docs/<id>/` со своими `manifest.webmanifest` (id/scope `./`), `sw.js`, значками.
  Новое: папка + запись в `docs/apps.js`; `tests/pwa.test.js` проверит, что sw.js кэширует все файлы
  и версия кэша совпадает с `js/version.js`.
- При каждом изменении приложения повышать `js/version.js` и имя кэша в его `sw.js`; корня — `CACHE` в `docs/sw.js`
  (число 13 пропускать).
- Все приложения живут на одном origin: ключи localStorage, базы и кэши — с префиксом id.
- Тесты: `npm test` (node ≥ 20; локально node — в `~/.local/node-v26.13.0-linux-x64/bin`).
- Значки: `python3 tools/make-icons.py` (Pillow).
- Токен GitHub — `~/misc-webapp/token` (вне git), только подстановкой:
  `GH_TOKEN="$(tr -d '\n\r ' < ~/misc-webapp/token)" gh …`. Никогда не печатать.
- Свои готовые PR сливать сразу, не спрашивая. В отчёте — прямая ссылка на приложение.

## Скорочтение (`docs/speedread/`)

- Без DOM и под тестами (`tests/speedread.test.js`): `js/fb2.js` (терпимый разбор), `js/zip.js`, `js/text.js`
  (якорь, предложения, задержки), `js/speed.js` (разгон), `js/shake.js` (встряхивание).
- `js/reader.js` — показ слов и строка текста; `js/main.js` — список, загрузка, настройки, управление; `js/store.js` — IndexedDB и localStorage.
- Пауза всегда возвращает к началу предложения; каждый пуск начинается с начальной скорости. Рамка со словом не должна сдвигаться между чтением и паузой.
