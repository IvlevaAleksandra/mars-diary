import { describe, expect, it } from 'vitest'
import {
  cameraChoices,
  fetchGallery,
  mergePhotos,
  shouldLoadMore,
  sortPhotos,
  visiblePhotos,
} from './day.js'

const photo = (sol, id, camera = 'CAM', cameraLabel = 'Camera') => ({
  id,
  sol,
  camera,
  cameraLabel,
  takenMs: Date.parse('2026-01-01T00:00:00Z') + sol * 1000,
})

const dataset = [
  photo(10, 'a'),
  photo(10, 'b'),
  photo(12, 'c'),
  photo(15, 'd'),
  photo(15, 'e'),
]

function fakeFetch(query) {
  const { gte, lte, order = 'desc', page = 0 } = query
  const list = dataset
    .filter((item) => (gte == null || item.sol >= gte) && (lte == null || item.sol <= lte))
    .sort((a, b) => {
      const bySol = order === 'asc' ? a.sol - b.sol : b.sol - a.sol
      return bySol || a.id.localeCompare(b.id)
    })
  return {
    photos: list,
    hasMore: false,
    total: list.length,
    page,
    perPage: 100,
  }
}

describe('порядок и объединение', () => {
  it('сортирует по времени съёмки, затем по id', () => {
    const photos = [
      { id: 'b', takenMs: 2 },
      { id: 'a', takenMs: 1 },
      { id: 'c', takenMs: 2 },
      { id: 'd', takenMs: Number.NaN },
    ]
    expect(sortPhotos(photos).map((item) => item.id)).toEqual(['a', 'b', 'c', 'd'])
  })

  it('объединяет страницы без дублей', () => {
    const merged = mergePhotos([photo(10, 'a')], [photo(10, 'a'), photo(10, 'b')])
    expect(merged.map((item) => item.id)).toEqual(['a', 'b'])
  })

  it('фильтрует по камере', () => {
    const photos = [photo(10, 'a', 'NAV', 'Navcam'), photo(10, 'b', 'MAST', 'Mastcam')]
    expect(visiblePhotos(photos, 'all')).toHaveLength(2)
    expect(visiblePhotos(photos, 'NAV').map((item) => item.id)).toEqual(['a'])
  })

  it('подгружает страницу, когда до конца осталось около пяти фото', () => {
    expect(shouldLoadMore(9, 10, true)).toBe(true)
    expect(shouldLoadMore(4, 10, true)).toBe(true)
    expect(shouldLoadMore(3, 10, true)).toBe(false)
    expect(shouldLoadMore(9, 10, false)).toBe(false)
    expect(shouldLoadMore(0, 0, true)).toBe(false)
  })

  it('собирает уникальные камеры по подписям', () => {
    const photos = [
      photo(10, 'a', 'NAV', 'Navcam'),
      photo(10, 'b', 'MAST', 'Mastcam'),
      photo(10, 'c', 'NAV', 'Navcam'),
    ]
    expect(cameraChoices(photos)).toEqual([
      ['MAST', 'Mastcam'],
      ['NAV', 'Navcam'],
    ])
  })
})

describe('поиск дня', () => {
  it('находит точный сол', async () => {
    const result = await fetchGallery({
      fetchBounded: fakeFetch,
      targetSol: 12,
      prefer: 'exact',
    })
    expect(result.sol).toBe(12)
    expect(result.requestedSol).toBe(12)
    expect(result.photos.map((item) => item.id)).toEqual(['c'])
    expect(result.hasMore).toBe(false)
  })

  it('идёт назад, если выбран день без снимков', async () => {
    const result = await fetchGallery({
      fetchBounded: fakeFetch,
      targetSol: 14,
      prefer: 'lte',
    })
    expect(result.sol).toBe(12)
    expect(result.requestedSol).toBe(14)
  })

  it('идёт вперёд для следующего дня', async () => {
    const result = await fetchGallery({
      fetchBounded: fakeFetch,
      targetSol: 11,
      prefer: 'gte',
    })
    expect(result.sol).toBe(12)
  })

  it('выбирает ближайший день в любую сторону', async () => {
    const back = await fetchGallery({
      fetchBounded: fakeFetch,
      targetSol: 11,
      prefer: 'nearest',
    })
    expect(back.sol).toBe(10)

    const forward = await fetchGallery({
      fetchBounded: fakeFetch,
      targetSol: 14,
      prefer: 'nearest',
    })
    expect(forward.sol).toBe(15)
  })

  it('не выходит за пределы ленты', async () => {
    const afterEnd = await fetchGallery({
      fetchBounded: fakeFetch,
      targetSol: 50,
      prefer: 'lte',
    })
    expect(afterEnd.sol).toBe(15)

    const beforeStart = await fetchGallery({
      fetchBounded: fakeFetch,
      targetSol: -5,
      prefer: 'gte',
    })
    expect(beforeStart.sol).toBe(10)
  })

  it('возвращает пустой результат, если снимков нет', async () => {
    const result = await fetchGallery({
      fetchBounded: async () => ({ photos: [], hasMore: false, total: 0 }),
      targetSol: 10,
      prefer: 'nearest',
    })
    expect(result.sol).toBeNull()
    expect(result.photos).toEqual([])
    expect(result.hasMore).toBe(false)
  })

  it('пробрасывает hasMore и nextPage первой страницы', async () => {
    const result = await fetchGallery({
      fetchBounded: async (query) => ({
        ...fakeFetch(query),
        hasMore: query.gte === 10 && query.lte === 10,
        total: 12,
      }),
      targetSol: 10,
      prefer: 'exact',
    })
    expect(result.hasMore).toBe(true)
    expect(result.nextPage).toBe(1)
    expect(result.total).toBe(12)
  })
})
