import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  buildListUrl,
  curiosityThumb,
  fetchBounded,
  fetchLatestMeta,
  messageFor,
  normalizeCuriosity,
  normalizeList,
  normalizePerseverance,
  toHttps,
} from './feeds.js'

const readSample = (name) =>
  JSON.parse(readFileSync(new URL(`../../docs/samples/${name}`, import.meta.url), 'utf8'))

const curiosityList = readSample('curiosity-list.json')
const perseveranceList = readSample('perseverance-list.json')
const curiosityLatest = readSample('curiosity-latest.json')
const perseveranceLatest = readSample('perseverance-latest.json')

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('нормализация Curiosity', () => {
  it('отбрасывает thumbnail-записи и сохраняет реальные поля', () => {
    const photos = normalizeList('curiosity', curiosityList.items)
    expect(photos).toHaveLength(4)
    expect(photos.some((photo) => photo.id.endsWith('EDR_T1270726CCAM01097M_'))).toBe(false)
    expect(photos[0]).toMatchObject({
      rover: 'curiosity',
      sol: 5097,
      camera: 'CHEMCAM_RMI',
      cameraLabel: 'ChemCam',
    })
    expect(photos[0].takenMs).toBe(Date.parse('2026-12-08T05:26:23.000Z'))
    expect(photos[0].estimated).toBe(false)
  })

  it('не подставляет несуществующий thumbnail ChemCam', () => {
    const chemcam = normalizeCuriosity(curiosityList.items[0])
    expect(chemcam.thumb).toBe(chemcam.full)
  })

  it('строит thumbnail для Navcam по реальному шаблону EDR_T', () => {
    const navcam = curiosityList.items.find(
      (item) => item.instrument === 'NAV_LEFT_B' && !item.is_thumbnail,
    )
    const photo = normalizeCuriosity(navcam)
    expect(photo.thumb).toContain('EDR_T1270726CCAM01097M_')
    expect(photo.thumb).not.toBe(photo.full)
  })

  it('возвращает null для thumbnail и мусора', () => {
    const thumbnail = curiosityList.items.find((item) => item.is_thumbnail)
    expect(normalizeCuriosity(thumbnail)).toBeNull()
    expect(normalizeCuriosity(null)).toBeNull()
  })
})

describe('нормализация Perseverance', () => {
  it('берёт small/large/full_res из image_files', () => {
    const photo = normalizePerseverance(perseveranceList.images[0])
    expect(photo).toMatchObject({
      rover: 'perseverance',
      sol: 2060,
      camera: 'NAVCAM_RIGHT',
      cameraLabel: 'Navcam Right',
    })
    expect(photo.thumb).toContain('_320.jpg')
    expect(photo.medium).toContain('_1200.jpg')
    expect(photo.full).toContain('.png')
    expect(photo.takenMs).toBe(Date.parse('2026-12-06T10:30:41.451Z'))
    expect(photo.estimated).toBe(false)
  })

  it('дедуплицирует список по id', () => {
    const photos = normalizeList('perseverance', [
      perseveranceList.images[0],
      perseveranceList.images[0],
    ])
    expect(photos).toHaveLength(1)
  })
})

describe('адреса лент', () => {
  it('собирает URL Curiosity с границами солов', () => {
    const url = buildListUrl('curiosity', { gte: 5096, lte: 5097, order: 'asc', page: 1 })
    expect(url).toContain('https://mars.nasa.gov/api/v1/raw_image_items/?')
    expect(url).toContain('condition_1=msl:mission')
    expect(url).toContain('condition_2=5096:sol:gte')
    expect(url).toContain('condition_3=5097:sol:lte')
    expect(url).toContain('order=sol+asc')
    expect(url).toContain('per_page=100')
    expect(url).toContain('page=1')
    expect(url).toContain('extended=thumbnail::sample_type::noteq')
  })

  it('собирает URL Perseverance с границами солов', () => {
    const url = buildListUrl('perseverance', { gte: 2059, lte: 2060, page: 2 })
    expect(url).toContain('https://mars.nasa.gov/rss/api/?')
    expect(url).toContain('category=mars2020')
    expect(url).toContain('condition_2=2059:sol:gte')
    expect(url).toContain('condition_3=2060:sol:lte')
    expect(url).toContain('num=100')
    expect(url).toContain('page=2')
  })

  it('переводит http на https и чистит пустые адреса', () => {
    expect(toHttps('http://example.com/a.jpg')).toBe('https://example.com/a.jpg')
    expect(toHttps('https://example.com/a.jpg')).toBe('https://example.com/a.jpg')
    expect(toHttps('')).toBe('')
    expect(toHttps(null)).toBe('')
    expect(curiosityThumb('https://x/EDR_F001.jpg')).toContain('EDR_T001.jpg')
  })
})

describe('ответы лент', () => {
  it('читает latest-метаданные Curiosity', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => curiosityLatest })),
    )
    const meta = await fetchLatestMeta('curiosity')
    expect(meta.latestSol).toBe(5097)
    expect(meta.latest).toBe('2026-12-08T22:15:56Z')
  })

  it('читает latest-метаданные Perseverance', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => perseveranceLatest })),
    )
    const meta = await fetchLatestMeta('perseverance')
    expect(meta.latestSol).toBe(2060)
    expect(meta.latest).toBe('2026-12-08T20:15:54Z')
  })

  it('возвращает фотографии и признаки следующей страницы', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => curiosityList })),
    )
    const page = await fetchBounded('curiosity', { gte: 5097, lte: 5097 })
    expect(page.photos).toHaveLength(4)
    expect(page.total).toBe(82)
    expect(page.hasMore).toBe(true)
    expect(page.page).toBe(0)
  })

  it('объясняет ошибки по-русски', () => {
    expect(messageFor({ status: 404 })).toContain('404')
    expect(messageFor({ status: 429 })).toContain('ограничил')
    expect(messageFor({ status: 500 })).toContain('не отвечает')
    expect(messageFor({ kind: 'format' })).toContain('формате')
    expect(messageFor(new TypeError('network'))).toContain('CORS')
  })
})
