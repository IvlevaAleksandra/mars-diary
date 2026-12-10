export const PAGE_SIZE = 100
export const NEAR_END = 5

export function sortPhotos(photos) {
  return [...photos].sort((a, b) => {
    const ta = Number.isFinite(a.takenMs) ? a.takenMs : Number.POSITIVE_INFINITY
    const tb = Number.isFinite(b.takenMs) ? b.takenMs : Number.POSITIVE_INFINITY
    if (ta !== tb) return ta - tb
    return String(a.id).localeCompare(String(b.id))
  })
}

export function mergePhotos(existing, incoming) {
  const map = new Map()
  for (const photo of existing) map.set(photo.id, photo)
  for (const photo of incoming) map.set(photo.id, photo)
  return sortPhotos([...map.values()])
}

export function visiblePhotos(photos, camera) {
  if (!camera || camera === 'all') return photos
  return photos.filter((photo) => photo.camera === camera)
}

export function shouldLoadMore(index, length, hasMore) {
  if (!hasMore || length <= 0) return false
  return length - 1 - index <= NEAR_END
}

export function cameraChoices(photos) {
  const labels = new Map()
  for (const photo of photos) {
    if (!photo.camera || labels.has(photo.camera)) continue
    labels.set(photo.camera, photo.cameraLabel || photo.camera)
  }
  return [...labels.entries()].sort((a, b) => a[1].localeCompare(b[1], 'en'))
}

function makeResult(requestedSol, sol, photos, response) {
  const unique = [...new Map(photos.map((photo) => [photo.id, photo])).values()]
  const hasMore = Boolean(response?.hasMore) && unique.length > 0
  return {
    requestedSol,
    sol,
    photos: sortPhotos(unique),
    hasMore,
    nextPage: hasMore ? 1 : 0,
    total: Number.isFinite(response?.total) ? response.total : unique.length,
  }
}

function probeSol(response) {
  const photos = response?.photos || []
  if (!photos.length) return null
  return photos[0].sol
}

export async function fetchGallery({ fetchBounded, targetSol, prefer = 'lte', signal }) {
  const load = (query) => fetchBounded({ ...query, signal })

  const exact = await load({ gte: targetSol, lte: targetSol, order: 'desc', page: 0 })
  const ofSol = exact.photos.filter((photo) => photo.sol === targetSol)
  if (ofSol.length) return makeResult(targetSol, targetSol, ofSol, exact)

  if (prefer === 'exact') prefer = 'lte'

  let candidateSol = null
  let candidateResponse = null

  if (prefer === 'nearest') {
    const [before, after] = await Promise.all([
      load({ lte: targetSol, order: 'desc', page: 0 }),
      load({ gte: targetSol, order: 'asc', page: 0 }),
    ])
    const beforeSol = probeSol(before)
    const afterSol = probeSol(after)
    if (beforeSol != null && afterSol != null) {
      candidateSol =
        targetSol - beforeSol <= afterSol - targetSol ? beforeSol : afterSol
      candidateResponse = candidateSol === beforeSol ? before : after
    } else if (beforeSol != null) {
      candidateSol = beforeSol
      candidateResponse = before
    } else if (afterSol != null) {
      candidateSol = afterSol
      candidateResponse = after
    }
  } else if (prefer === 'gte') {
    const after = await load({ gte: targetSol, order: 'asc', page: 0 })
    if (after.photos.length) {
      candidateSol = probeSol(after)
      candidateResponse = after
    } else {
      const before = await load({ lte: targetSol, order: 'desc', page: 0 })
      candidateSol = probeSol(before)
      candidateResponse = before
    }
  } else {
    const before = await load({ lte: targetSol, order: 'desc', page: 0 })
    if (before.photos.length) {
      candidateSol = probeSol(before)
      candidateResponse = before
    } else {
      const after = await load({ gte: targetSol, order: 'asc', page: 0 })
      candidateSol = probeSol(after)
      candidateResponse = after
    }
  }

  if (candidateSol == null) {
    return { requestedSol: targetSol, sol: null, photos: [], hasMore: false, nextPage: 0, total: 0 }
  }

  const page = await load({ gte: candidateSol, lte: candidateSol, order: 'desc', page: 0 })
  const photos = page.photos.filter((photo) => photo.sol === candidateSol)
  if (photos.length) return makeResult(targetSol, candidateSol, photos, page)

  const fallback = (candidateResponse?.photos || []).filter((photo) => photo.sol === candidateSol)
  return makeResult(targetSol, candidateSol, fallback, candidateResponse)
}
