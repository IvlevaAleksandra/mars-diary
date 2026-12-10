import { cameraLabel } from '../lib/cameras.js'
import { PAGE_SIZE } from '../lib/day.js'
import { parseUtc, solToUtcDate } from '../lib/sol.js'

export const ROVERS = {
  curiosity: {
    id: 'curiosity',
    name: 'Curiosity',
    landingDate: '2012-08-06',
    landingIso: '2012-08-06T05:17:57Z',
  },
  perseverance: {
    id: 'perseverance',
    name: 'Perseverance',
    landingDate: '2021-02-18',
    landingIso: '2021-02-18T20:55:00Z',
  },
}

const CURIOSITY_LATEST = 'https://mars.nasa.gov/api/v1/raw_image_items/msl/latest/'
const PERSEVERANCE_LATEST =
  'https://mars.nasa.gov/rss/api/?ver=1.2&feed=raw_images&feedtype=json&category=mars2020&num=1&page=0&order=sol+desc&latest=true'

function query(params) {
  return params.map(([key, value]) => `${key}=${value}`).join('&')
}

export function buildListUrl(rover, { gte, lte, order = 'desc', page = 0 } = {}) {
  const ord = order === 'asc' ? 'sol+asc' : 'sol+desc'
  const bounds = []
  if (gte != null) bounds.push(['condition_2', `${Math.trunc(gte)}:sol:gte`])
  if (lte != null) bounds.push(['condition_3', `${Math.trunc(lte)}:sol:lte`])

  if (rover === 'curiosity') {
    return `https://mars.nasa.gov/api/v1/raw_image_items/?${query([
      ['order', ord],
      ['per_page', String(PAGE_SIZE)],
      ['page', String(page)],
      ['condition_1', 'msl:mission'],
      ['extended', 'thumbnail::sample_type::noteq'],
      ...bounds,
    ])}`
  }

  return `https://mars.nasa.gov/rss/api/?${query([
    ['ver', '1.2'],
    ['feed', 'raw_images'],
    ['feedtype', 'json'],
    ['category', 'mars2020'],
    ['num', String(PAGE_SIZE)],
    ['page', String(page)],
    ['order', ord],
    ...bounds,
  ])}`
}

export function toHttps(url) {
  if (typeof url !== 'string' || !url) return ''
  if (url.startsWith('https://')) return url
  if (url.startsWith('http://')) return `https://${url.slice('http://'.length)}`
  return ''
}

export function curiosityThumb(url) {
  const secure = toHttps(url)
  if (!secure) return ''
  return secure.replace(/EDR_[A-Z]/, 'EDR_T')
}

function isThumbnail(sampleType, flag) {
  if (flag === true) return true
  return /thumb/i.test(String(sampleType || ''))
}

function withDate(photo, landingIso, takenMs) {
  if (Number.isFinite(takenMs)) {
    return { ...photo, takenMs, estimated: false }
  }
  if (!Number.isFinite(photo.sol)) return null
  const day = solToUtcDate(photo.sol, landingIso)
  return { ...photo, takenMs: parseUtc(`${day}T12:00:00Z`), estimated: true }
}

export function normalizeCuriosity(raw) {
  if (!raw || typeof raw !== 'object') return null
  const sampleType = raw.extended?.sample_type
  if (isThumbnail(sampleType, raw.is_thumbnail)) return null
  const full = toHttps(raw.https_url || raw.url)
  if (!full) return null
  const sol = Number(raw.sol)
  if (!Number.isFinite(sol)) return null
  const camera = raw.instrument || 'Camera'
  const thumb = camera === 'CHEMCAM_RMI' ? full : curiosityThumb(full)
  const photo = {
    id: String(raw.imageid || raw.id || full),
    rover: 'curiosity',
    sol,
    camera,
    cameraLabel: cameraLabel(camera),
    thumb,
    medium: full,
    full,
  }
  return withDate(photo, ROVERS.curiosity.landingIso, parseUtc(raw.date_taken))
}

export function normalizePerseverance(raw) {
  if (!raw || typeof raw !== 'object') return null
  if (isThumbnail(raw.sample_type, false)) return null
  const files = raw.image_files || {}
  const full = toHttps(files.full_res)
  const medium = toHttps(files.large) || toHttps(files.medium) || full
  const thumb = toHttps(files.small) || medium
  if (!medium && !full) return null
  const sol = Number(raw.sol)
  if (!Number.isFinite(sol)) return null
  const camera = raw.camera?.instrument || 'Camera'
  const photo = {
    id: String(raw.imageid || full || medium),
    rover: 'perseverance',
    sol,
    camera,
    cameraLabel: cameraLabel(camera),
    thumb,
    medium: medium || full,
    full: full || medium,
  }
  return withDate(photo, ROVERS.perseverance.landingIso, parseUtc(raw.date_taken_utc))
}

export function normalizeItem(rover, raw) {
  return rover === 'curiosity' ? normalizeCuriosity(raw) : normalizePerseverance(raw)
}

export function normalizeList(rover, records) {
  const seen = new Set()
  const photos = []
  for (const raw of records || []) {
    const photo = normalizeItem(rover, raw)
    if (!photo || seen.has(photo.id)) continue
    seen.add(photo.id)
    photos.push(photo)
  }
  return photos
}

async function readJson(url, signal) {
  let response
  try {
    response = await fetch(url, { signal, headers: { Accept: 'application/json' } })
  } catch (err) {
    if (err?.name === 'AbortError') throw err
    const error = new TypeError('network')
    error.cause = err
    throw error
  }
  if (!response.ok) {
    const error = new Error(`HTTP ${response.status}`)
    error.status = response.status
    throw error
  }
  try {
    return await response.json()
  } catch (err) {
    const error = new Error('invalid json')
    error.kind = 'format'
    error.cause = err
    throw error
  }
}

export async function fetchLatestMeta(rover, signal) {
  const data = await readJson(rover === 'curiosity' ? CURIOSITY_LATEST : PERSEVERANCE_LATEST, signal)
  const bag = data.latest_data || data
  const latestSol = Number(bag.latest_sol)
  return {
    latestSol: Number.isFinite(latestSol) ? latestSol : null,
    latest: bag.latest || '',
  }
}

export async function fetchBounded(rover, { gte, lte, order = 'desc', page = 0, signal } = {}) {
  const data = await readJson(buildListUrl(rover, { gte, lte, order, page }), signal)
  const records = rover === 'curiosity' ? data.items : data.images
  const photos = normalizeList(rover, records)
  const total = Number(rover === 'curiosity' ? data.total : data.total_results)
  const perPage = Number(data.per_page) || PAGE_SIZE
  const currentPage = Number.isFinite(Number(data.page)) ? Number(data.page) : page
  const hasMore =
    typeof data.more === 'boolean'
      ? data.more
      : Number.isFinite(total)
        ? (currentPage + 1) * perPage < total
        : (records?.length || 0) >= perPage

  return {
    photos,
    hasMore,
    total: Number.isFinite(total) ? total : null,
    page: currentPage,
    perPage,
  }
}

export function messageFor(err) {
  const status = err?.status
  if (err?.kind === 'format') {
    return 'Лента NASA вернула ответ в неожиданном формате. Попробуйте позже.'
  }
  if (status === 403) return 'NASA отклонил запрос (403). Попробуйте позже или из другого браузера.'
  if (status === 404) return 'Лента снимков не найдена (ошибка 404). Попробуйте позже.'
  if (status === 429) return 'Сервер NASA временно ограничил запросы. Подождите и нажмите «Повторить».'
  if (status >= 500) return 'Сервер NASA не отвечает. Нажмите «Повторить» чуть позже.'
  if (err instanceof TypeError) {
    return 'Не удалось связаться с лентой NASA. Проверьте интернет: так выглядит и обрыв связи, и блокировка CORS.'
  }
  return 'Не удалось загрузить снимки. Проверьте соединение и нажмите «Повторить».'
}
