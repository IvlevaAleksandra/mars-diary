# Mars Diary

Учебный каталог свежих фотографий марсоходов **Curiosity** и **Perseverance**.
Данные берутся из официальных публичных лент NASA/JPL Raw Images, без API-ключа.

## Возможности

- Сразу открывается последний доступный день Curiosity.
- Переключение между Curiosity и Perseverance.
- Дата снимка с границами, проверкой диапазона и переводом в марсианский сол.
- Фактическая дата съёмки, сол, камера и номер кадра в подписи.
- Кнопки предыдущего/следующего дня и «Последний день».
- Если в выбранный день снимков нет — сообщение и ближайший доступный день.
- Фильтр по камерам текущего дня.
- Листание стрелками, клавишами `←` / `→`, свайпом и миниатюрами.
- Предзагрузка следующего фото.
- Автоподгрузка следующей страницы, когда до конца остаётся около пяти кадров.
- Состояния загрузки, пустого дня, ошибки и битого изображения.
- Отмена устаревших запросов через `AbortController`.
- Кроссфейд после `decode()`, отключение анимаций при `prefers-reduced-motion`.

## Стек

- Vite 8;
- нативный JavaScript (ES-модули), без UI-фреймворка;
- CSS без препроцессоров;
- Vitest для unit-тестов.

Требуется Node.js `^20.19.0` или `>=22.12.0`. Проверено на Node 26.14.0.

## Запуск

```bash
npm install
npm run dev
```

Приложение откроется на `http://localhost:5173/`.

### Скрипты

| Команда | Что делает |
| --- | --- |
| `npm run dev` | dev-сервер Vite |
| `npm run build` | production-сборка в `dist/` |
| `npm run preview` | просмотр production-сборки |
| `npm test` | unit-тесты Vitest |

## Данные

Используются только ленты Raw Images на `mars.nasa.gov`:

- Curiosity: `https://mars.nasa.gov/api/v1/raw_image_items/`;
- Perseverance: `https://mars.nasa.gov/rss/api/`.

`api.nasa.gov/mars-photos/` не используется. Подробности о параметрах, полях,
пагинации, CORS и особенностях форматов — в
[`docs/DATA_SOURCES.md`](docs/DATA_SOURCES.md). Реальные ответы для тестов лежат в
`docs/samples/`.

## Структура

```text
index.html               разметка и meta
public/favicon.svg       иконка
src/main.js              состояние и весь UI
src/styles.css           тёмная тема и адаптив
src/api/feeds.js         запросы и нормализация лент
src/lib/sol.js           солы, даты, границы
src/lib/day.js           день, сортировка, страницы, камеры
src/lib/cameras.js       подписи камер
src/state.js             минимальный store
src/**/*.test.js         unit-тесты
Dockerfile               двухэтапная сборка образа (Node 22 → nginx)
nginx.conf               SPA-fallback, gzip, кэш ассетов
docker-compose.yml       запуск одной командой
.github/workflows/       CI, деплой Pages, публикация Docker-образа
docs/DATA_SOURCES.md     описание источников и форматов
docs/TESTING.md          тесты и браузерная проверка
docs/samples/            сохранённые реальные ответы NASA для тестов
```

## Оформление и доступность

- Фон `#000`, текст `#f5f5f5`, тонкие линии, без акцентных цветов, теней и эмодзи.
- Шрифт Inter с системным fallback.
- Видимый `:focus-visible`, `aria-label`, `aria-live`, `aria-busy`, осмысленные
  `alt` у фотографий.
- Только `textContent`; динамический HTML не собирается через `innerHTML`.
- Адаптив проверен на 390 px и 1280 px; горизонтального переполнения нет.
- При `prefers-reduced-motion: reduce` анимации и плавная прокрутка отключаются.

## Демо

Демонстрационная версия публикуется на GitHub Pages автоматически при каждом
push в `main`:

- **https://ivlevaaleksandra.github.io/mars-diary/**

Сборка и публикация: `.github/workflows/deploy-pages.yml` (npm ci → `npm run build` → deploy).

## Docker

Готовый к развёртыванию образ собирается из `Dockerfile` (двухэтапная сборка:
Node 22 → статический бандл, затем nginx с SPA-fallback) и публикуется в
GitHub Container Registry workflow `docker-publish.yml`.

Локальная сборка и запуск:

```bash
docker build -t mars-diary .
docker run -d -p 8080:80 mars-diary
```

Или через Compose:

```bash
docker compose up -d
```

Приложение откроется на `http://localhost:8080/`.

Готовый образ из GHCR:

```bash
docker login ghcr.io -u IvlevaAleksandra
docker pull ghcr.io/ivlevaaleksandra/mars-diary:latest
docker run -d -p 8080:80 ghcr.io/ivlevaaleksandra/mars-diary:latest
```

## Проверки

- `npm test`: 3 файла, 36 тестов, все зелёные.
- `npm run build`: успешно.
- CI в GitHub Actions (`.github/workflows/ci.yml`): `npm test` и `npm run build`
  выполняются на каждый push и pull request.
- Браузерная проверка: 0 ошибок консоли и 0 ошибок страницы в нормальном сценарии.
  Подробный список сценариев — в [`docs/TESTING.md`](docs/TESTING.md).

## Ограничения

- Демо публикуется из ветки `main`; приватные изменения до merge не видны на Pages.
- Нет офлайн-режима и постоянного кэша.
- E2E-сценарий Playwright не входит в зависимости проекта.
- При частых запросах NASA может вернуть `429`/`5xx`; интерфейс показывает ошибку и
  кнопку «Повторить».
- Миниатюра ChemCam — полноразмерный снимок, потому что `EDR_T` для неё отдаёт `403`.

## Источники и кредиты

Снимки: NASA/JPL-Caltech и партнёры миссий. Проект неофициальный и не связан с NASA.
