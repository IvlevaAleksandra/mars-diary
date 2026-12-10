# Источники данных

Проект использует только публичные ленты **NASA/JPL Raw Images** на `mars.nasa.gov`.
Ключ API не нужен, CORS открыт (`Access-Control-Allow-Origin: *`).
`api.nasa.gov/mars-photos/` и сторонние зеркала не используются.

## Curiosity

### Последний сол

```text
https://mars.nasa.gov/api/v1/raw_image_items/msl/latest/
```

Ответ содержит `latest_data`:

```json
{
  "success": true,
  "latest_data": {
    "total": 1526497,
    "latest": "2026-12-08T22:15:56Z",
    "new_count": 127,
    "latest_sols": [5096, 5097],
    "latest_sol": 5097,
    "sol_count": 42
  }
}
```

### Список снимков

```text
https://mars.nasa.gov/api/v1/raw_image_items/
  ?order=sol+desc
  &per_page=100
  &page=0
  &condition_1=msl:mission
  &extended=thumbnail::sample_type::noteq
  &condition_2=5097:sol:gte
  &condition_3=5097:sol:lte
```

Параметры:

| Параметр | Значение |
| --- | --- |
| `condition_1` | `msl:mission` — только Curiosity |
| `condition_2` | `<сол>:sol:gte` — нижняя граница |
| `condition_3` | `<сол>:sol:lte` — верхняя граница |
| `order` | `sol+desc` или `sol+asc` |
| `per_page` | размер страницы, в приложении `100` |
| `page` | номер страницы, начиная с `0` |
| `extended` | серверная подсказка исключить thumbnail |

Ответ:

```json
{
  "items": [],
  "more": true,
  "total": 82,
  "page": 0,
  "per_page": 5
}
```

Поля записи, которые нужны приложению:

- `imageid` — идентификатор;
- `sol` — марсианские сутки;
- `instrument` — код камеры (`NAV_LEFT_B`, `CHEMCAM_RMI`, ...);
- `date_taken` — время съёмки в UTC с `Z`;
- `https_url` — полноразмерный снимок;
- `extended.sample_type` и `is_thumbnail` — признак миниатюры.

### Миниатюры Curiosity

Отдельные thumbnail-записи (`is_thumbnail: true`, `sample_type: "thumbnail"`) в галерею
не попадают. Для обычных кадров миниатюра строится заменой фрагмента имени
`EDR_<буква>` на `EDR_T`:

```text
.../NLB_849973580EDR_F1270726CCAM01097M_.JPG
.../NLB_849973580EDR_T1270726CCAM01097M_.JPG
```

Для `CHEMCAM_RMI` такой адрес отдаёт `403`, поэтому у ChemCam миниатюрой служит
полноразмерный снимок.

## Perseverance

### Последний сол

```text
https://mars.nasa.gov/rss/api/
  ?ver=1.2
  &feed=raw_images
  &feedtype=json
  &category=mars2020
  &num=1
  &page=0
  &order=sol+desc
  &latest=true
```

Ответ:

```json
{
  "latest": "2026-12-08T20:15:54Z",
  "new_count": 113,
  "sol_count": 99,
  "latest_sols": [2060, 2059],
  "total": 1056946,
  "type": "mars2020-latest-images-1.1",
  "latest_sol": 2060
}
```

### Список снимков

```text
https://mars.nasa.gov/rss/api/
  ?ver=1.2
  &feed=raw_images
  &feedtype=json
  &category=mars2020
  &num=100
  &page=0
  &order=sol+desc
  &condition_2=2060:sol:gte
  &condition_3=2060:sol:lte
```

Параметры:

| Параметр | Значение |
| --- | --- |
| `category` | `mars2020` — только Perseverance |
| `condition_2` | `<сол>:sol:gte` |
| `condition_3` | `<сол>:sol:lte` |
| `num` | размер страницы, в приложении `100` |
| `page` | номер страницы, начиная с `0` |
| `order` | `sol+desc` или `sol+asc` |

Ответ:

```json
{
  "images": [],
  "per_page": "5",
  "total_results": 99,
  "page": 0,
  "type": "mars2020-raw-images",
  "mission": "mars2020",
  "total_images": 99
}
```

Поля записи:

- `imageid` — идентификатор;
- `sol` — марсианские сутки;
- `camera.instrument` — код камеры;
- `date_taken_utc` — время съёмки **без `Z`**, его нужно трактовать как UTC;
- `image_files.small` — 320 px;
- `image_files.medium` — 800 px;
- `image_files.large` — 1200 px;
- `image_files.full_res` — PNG в полном разрешении;
- `sample_type` — `Full` или thumbnail-значение.

`per_page` приходит строкой, поэтому в коде он приводится через `Number`.
Признака `more` у Perseverance нет: наличие следующей страницы вычисляется как
`(page + 1) * per_page < total_results`.

## Сохранённые образцы

Все файлы лежат в `docs/samples/`. Это реальные ответы лент, сохранённые 8–9 декабря
2026 года; они используются в unit-тестах и не требуют сети.

| Файл | Запрос | Содержимое |
| --- | --- | --- |
| `curiosity-latest.json` | `msl/latest/` | `latest_sol: 5097`, `latest: 2026-12-08T22:15:56Z` |
| `curiosity-list.json` | sol 5097, `per_page=5` | 5 записей, из них 1 thumbnail; `total: 82`, `more: true` |
| `curiosity-sol5000.json` | sol 5000, `per_page=2` | 2 записи; `total: 479` |
| `perseverance-latest.json` | `latest=true` | `latest_sol: 2060`, `latest: 2026-12-08T20:15:54Z` |
| `perseverance-list.json` | sol 2060, `num=5` | 5 записей; `total_results: 99` |
| `perseverance-sol2000.json` | sol 2000, `num=2` | 2 записи; `total_results: 33` |

## Что важно учитывать

1. **`latest` — это время обновления ленты, а не обязательно дата последнего кадра.**
   У Perseverance в образце `latest` равен 8 декабря, а первый снимок sol 2060 снят
   6 декабря. Поэтому верхняя граница календаря берётся по фактическим `date_taken`
   загруженных фотографий, а не по `latest`.
2. **`latest_sol` может опережать реально доступные кадры.** Если точный сол пуст,
   `fetchGallery` ищет ближайший день со снимками.
3. **Широкий диапазон солов не гарантирует все снимки дня.** API отдаёт страницу,
   отсортированную по солу; поэтому приложение запрашивает конкретный сол и
   догружает его страницы через `page`.
4. **Серверный фильтр thumbnail не является гарантией.** Приложение всё равно
   проверяет `is_thumbnail` / `sample_type` на клиенте.
5. **CORS и User-Agent.** С обычным браузерным User-Agent ленты отвечают `200` и
   `Access-Control-Allow-Origin: *`. HeadlessChrome может получить `403` от
   CloudFront NASA — это ограничение инфраструктуры NASA, не приложения. Для
   браузерных проверок использовался обычный Chrome User-Agent.
6. **Лимиты.** При частых запросах возможны `429`/`5xx`; интерфейс показывает
   русское сообщение и кнопку «Повторить». Незавершённые запросы отменяются через
   `AbortController`.
