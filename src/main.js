import './styles.css'
import { createStore } from './state.js'
import { ROVERS, fetchBounded, fetchLatestMeta, messageFor } from './api/feeds.js'
import {
  cameraChoices,
  fetchGallery,
  mergePhotos,
  shouldLoadMore,
  visiblePhotos,
} from './lib/day.js'
import {
  acceptDate,
  dateToSol,
  formatIsoDay,
  formatUtcMs,
  nearestDayNote,
  representativeDay,
  solToUtcDate,
  utcDay,
} from './lib/sol.js'

const byId = (id) => document.getElementById(id)
const els = {
  loadline: byId('loadline'),
  date: byId('date'),
  camera: byId('camera'),
  prevDay: byId('prev-day'),
  nextDay: byId('next-day'),
  latestDay: byId('latest-day'),
  stage: byId('stage'),
  stageMessage: byId('stage-message'),
  stageText: byId('stage-text'),
  retry: byId('retry'),
  prevPhoto: byId('prev-photo'),
  nextPhoto: byId('next-photo'),
  captionMain: byId('caption-main'),
  captionMeta: byId('caption-meta'),
  status: byId('status'),
  thumbs: byId('thumbs'),
  photoA: byId('photo-a'),
  photoB: byId('photo-b'),
}

const layers = [els.photoA, els.photoB]
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

const store = createStore({
  rover: 'curiosity',
  photos: [],
  sol: null,
  selectedId: null,
  camera: 'all',
  dateValue: '',
  latestSol: null,
  latestDate: '',
  loading: true,
  error: '',
  notice: '',
  empty: false,
  imageError: false,
  hasMore: false,
  nextPage: 0,
})

let viewController = null
let viewToken = 0
let pageLoading = false
let pageError = false
let retryAction = () => loadLatest(store.get().rover)
let activeLayer = 0
let photoToken = 0
let lastShownId = null
let lastThumbsKey = ''
let lastActiveThumbId = null
let lastCameraKey = ''
const preloaded = new Map()

function isAbort(err) {
  return err?.name === 'AbortError'
}

function currentRover(s = store.get()) {
  return ROVERS[s.rover]
}

function visibleList(s = store.get()) {
  return visiblePhotos(s.photos, s.camera)
}

function currentIndex(list, s = store.get()) {
  const index = list.findIndex((photo) => photo.id === s.selectedId)
  return index < 0 ? 0 : index
}

function maxDay(photos) {
  let max = ''
  for (const photo of photos) {
    const day = utcDay(photo.takenMs)
    if (day && day > max) max = day
  }
  return max
}

function photoDate(photo) {
  const rover = ROVERS[photo.rover]
  return (
    formatUtcMs(photo.takenMs) ||
    formatIsoDay(solToUtcDate(photo.sol, rover?.landingIso || ROVERS.curiosity.landingIso))
  )
}

function dayLabelForSol(sol, photos, rover) {
  const day = representativeDay(photos) || solToUtcDate(sol, rover.landingIso)
  return `${formatIsoDay(day)} (Sol ${sol})`
}

function altFor(photo, rover) {
  return `Снимок ${rover.name}, Sol ${photo.sol}, камера ${photo.cameraLabel}, ${photoDate(photo)}`
}

function beginView() {
  viewController?.abort()
  viewController = new AbortController()
  const token = ++viewToken
  pageLoading = false
  pageError = false
  store.set({ loading: true, error: '', notice: '', empty: false, imageError: false })
  return { signal: viewController.signal, token }
}

function setError(err, token) {
  if (isAbort(err) || token !== viewToken) return
  pageLoading = false
  store.set({ loading: false, error: messageFor(err), empty: false })
  els.date.value = store.get().dateValue
}

function applyGallery(gallery, { rover, targetSol, requestedLabel, latestSol, isLatest }) {
  const s = store.get()
  const actualSol = gallery.sol
  const photos = gallery.photos || []
  const dateValue =
    representativeDay(photos) ||
    (actualSol != null ? solToUtcDate(actualSol, ROVERS[rover].landingIso) : '')
  const nextLatestSol = isLatest
    ? actualSol ?? latestSol ?? s.latestSol
    : latestSol ?? s.latestSol ?? actualSol
  const nextLatestDate = isLatest ? maxDay(photos) || s.latestDate : s.latestDate
  const notice =
    actualSol != null && targetSol != null && actualSol !== targetSol
      ? nearestDayNote(
          requestedLabel || `Sol ${targetSol}`,
          dayLabelForSol(actualSol, photos, ROVERS[rover]),
        )
      : ''

  store.set({
    rover,
    photos,
    sol: actualSol,
    selectedId: photos[0]?.id ?? null,
    camera: 'all',
    dateValue,
    latestSol: nextLatestSol,
    latestDate: nextLatestDate,
    loading: false,
    error: '',
    notice,
    empty: photos.length === 0,
    hasMore: Boolean(gallery.hasMore),
    nextPage: gallery.nextPage || 0,
    imageError: false,
  })
  els.date.value = dateValue
  maybeLoadMore()
}

async function loadLatest(rover = store.get().rover) {
  const { signal, token } = beginView()
  retryAction = () => loadLatest(rover)
  try {
    const meta = await fetchLatestMeta(rover, signal)
    if (token !== viewToken) return

    let targetSol = meta.latestSol
    if (targetSol == null) {
      const first = await fetchBounded(rover, { order: 'desc', page: 0, signal })
      if (token !== viewToken) return
      targetSol = first.photos[0]?.sol ?? 0
    }

    const gallery = await fetchGallery({
      fetchBounded: (query) => fetchBounded(rover, { ...query, signal }),
      targetSol,
      prefer: 'exact',
      signal,
    })
    if (token !== viewToken) return

    applyGallery(gallery, {
      rover,
      targetSol,
      requestedLabel: `Sol ${targetSol}`,
      latestSol: meta.latestSol ?? targetSol,
      isLatest: true,
    })
  } catch (err) {
    setError(err, token)
  }
}

async function loadSol(targetSol, prefer = 'nearest', requestedLabel = `Sol ${targetSol}`) {
  const s = store.get()
  const rover = ROVERS[s.rover]
  const { signal, token } = beginView()
  retryAction = () => loadSol(targetSol, prefer, requestedLabel)
  try {
    const gallery = await fetchGallery({
      fetchBounded: (query) => fetchBounded(rover.id, { ...query, signal }),
      targetSol,
      prefer,
      signal,
    })
    if (token !== viewToken) return
    applyGallery(gallery, {
      rover: rover.id,
      targetSol,
      requestedLabel,
      latestSol: s.latestSol,
      isLatest: false,
    })
  } catch (err) {
    setError(err, token)
  }
}

function loadDate(value) {
  const s = store.get()
  const rover = ROVERS[s.rover]
  const max = s.latestDate || new Date().toISOString().slice(0, 10)
  const accepted = acceptDate(value, rover.landingDate, max, s.dateValue)

  if (!accepted.ok) {
    els.date.value = s.dateValue
    store.set({ notice: accepted.message })
    return
  }
  if (accepted.empty) {
    loadLatest(s.rover)
    return
  }

  const targetSol = dateToSol(value, rover.landingIso)
  loadSol(targetSol, 'nearest', formatIsoDay(value))
}

function loadAdjacent(delta) {
  const s = store.get()
  if (s.sol == null) return
  const limit = s.latestSol ?? s.sol
  const targetSol = Math.max(0, Math.min(limit, s.sol + delta))
  if (targetSol === s.sol) return
  loadSol(targetSol, delta > 0 ? 'gte' : 'lte', `Sol ${targetSol}`)
}

function switchRover(rover) {
  if (!ROVERS[rover]) return
  const s = store.get()
  if (s.rover === rover && !s.error) return

  store.set({
    rover,
    photos: [],
    sol: null,
    selectedId: null,
    camera: 'all',
    dateValue: '',
    latestSol: null,
    latestDate: '',
    loading: true,
    error: '',
    notice: '',
    empty: false,
    imageError: false,
    hasMore: false,
    nextPage: 0,
  })
  els.date.value = ''
  clearPhotoLayers()
  loadLatest(rover)
}

function selectPhoto(id) {
  const s = store.get()
  if (s.loading) return
  const list = visibleList(s)
  if (!list.some((photo) => photo.id === id)) return
  if (id === s.selectedId) return
  store.set({ selectedId: id, imageError: false })
  maybeLoadMore()
}

async function step(delta) {
  const s = store.get()
  if (s.loading) return
  let list = visibleList(s)
  if (!list.length) return
  let index = currentIndex(list, s)
  let target = index + delta

  if (target >= list.length && s.hasMore) {
    await loadMore()
    const nextState = store.get()
    list = visibleList(nextState)
    index = currentIndex(list, nextState)
    target = index + delta
  }

  if (target < 0 || target >= list.length) return
  const photo = list[target]
  if (photo && photo.id !== store.get().selectedId) {
    store.set({ selectedId: photo.id, imageError: false })
    maybeLoadMore()
  }
}

function maybeLoadMore() {
  const s = store.get()
  if (!s.hasMore || s.loading || pageLoading || pageError || s.sol == null) return
  const list = visibleList(s)
  const index = currentIndex(list, s)
  if (shouldLoadMore(index, list.length, s.hasMore)) void loadMore()
}

async function loadMore() {
  if (pageLoading) return
  const s = store.get()
  if (!s.hasMore || s.sol == null) return
  const controller = viewController
  if (!controller || controller.signal.aborted) return

  const token = viewToken
  pageLoading = true
  pageError = false
  render()

  try {
    const page = await fetchBounded(s.rover, {
      gte: s.sol,
      lte: s.sol,
      order: 'desc',
      page: s.nextPage,
      signal: controller.signal,
    })
    if (token !== viewToken) return

    const photos = page.photos.filter((photo) => photo.sol === s.sol)
    const merged = mergePhotos(s.photos, photos)
    const added = merged.length > s.photos.length
    store.set({
      photos: merged,
      hasMore: Boolean(page.hasMore) && added,
      nextPage: added ? s.nextPage + 1 : s.nextPage,
    })
  } catch (err) {
    if (isAbort(err) || token !== viewToken) return
    pageError = true
    store.set({ notice: 'Не удалось догрузить снимки. Попробуйте ещё раз.' })
  } finally {
    if (token === viewToken) {
      pageLoading = false
      render()
      if (!pageError) maybeLoadMore()
    }
  }
}

function clearPhotoLayers() {
  photoToken += 1
  for (const layer of layers) {
    layer.classList.remove('is-active')
    layer.hidden = true
    layer.removeAttribute('src')
    layer.alt = ''
  }
  lastShownId = null
  activeLayer = 0
}

function loadImage(img, src, fallback) {
  return new Promise((resolve) => {
    let settled = false
    let usedFallback = false

    const finish = (ok) => {
      if (settled) return
      settled = true
      img.removeEventListener('load', onLoad)
      img.removeEventListener('error', onError)
      resolve(ok)
    }

    const onLoad = async () => {
      try {
        await img.decode()
      } catch {
      }
      finish(true)
    }

    const onError = () => {
      if (!usedFallback && fallback && fallback !== src) {
        usedFallback = true
        img.src = fallback
        return
      }
      finish(false)
    }

    img.addEventListener('load', onLoad)
    img.addEventListener('error', onError)
    img.src = src
    if (img.complete && img.naturalWidth > 0) void onLoad()
  })
}

async function showPhoto(photo, rover) {
  if (!photo) {
    clearPhotoLayers()
    return
  }
  if (photo.id === lastShownId) return

  lastShownId = photo.id
  const token = ++photoToken
  const nextLayerIndex = activeLayer === 0 ? 1 : 0
  const nextLayer = layers[nextLayerIndex]
  const oldLayer = layers[activeLayer]
  const src = photo.medium || photo.full

  nextLayer.classList.remove('is-active')
  nextLayer.hidden = false
  nextLayer.alt = altFor(photo, rover)

  const ok = await loadImage(nextLayer, src, photo.full)
  if (token !== photoToken) return

  if (!ok) {
    nextLayer.hidden = true
    nextLayer.removeAttribute('src')
    store.set({ imageError: true })
    return
  }

  nextLayer.classList.add('is-active')
  if (oldLayer && oldLayer !== nextLayer) oldLayer.classList.remove('is-active')
  activeLayer = nextLayerIndex
  if (store.get().imageError) store.set({ imageError: false })
  els.stageMessage.hidden = true
  preloadNext(photo)
}

function preloadNext(photo) {
  const s = store.get()
  const list = visibleList(s)
  const index = currentIndex(list, s)
  const next = list[index + 1]
  if (!next) return
  const url = next.medium || next.full
  if (!url) return

  if (preloaded.has(url)) {
    const image = preloaded.get(url)
    preloaded.delete(url)
    preloaded.set(url, image)
    return
  }

  const image = new Image()
  image.decoding = 'async'
  preloaded.set(url, image)
  if (preloaded.size > 24) {
    const oldest = preloaded.keys().next().value
    preloaded.delete(oldest)
  }
  image.src = url
  if (typeof image.decode === 'function') image.decode().catch(() => {})
}

function syncCameraOptions(s) {
  const key = `${s.rover}|${s.photos.map((photo) => photo.camera).join(',')}`
  if (key === lastCameraKey) return
  lastCameraKey = key

  const choices = cameraChoices(s.photos)
  const selected = s.camera
  const fragment = document.createDocumentFragment()
  fragment.append(new Option('Все камеры', 'all'))
  for (const [value, label] of choices) fragment.append(new Option(label, value))
  els.camera.replaceChildren(fragment)
  els.camera.value =
    selected === 'all' || choices.some(([value]) => value === selected) ? selected : 'all'
}

function syncThumbs(s, list, index) {
  const key = `${s.rover}|${s.camera}|${list.map((photo) => photo.id).join('|')}`
  if (key !== lastThumbsKey) {
    lastThumbsKey = key
    const fragment = document.createDocumentFragment()

    list.forEach((photo, i) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'thumb'
      button.dataset.index = String(i)
      button.setAttribute(
        'aria-label',
        `Снимок ${i + 1}: ${photo.cameraLabel}, Sol ${photo.sol}`,
      )
      button.addEventListener('click', () => selectPhoto(photo.id))

      const image = document.createElement('img')
      image.loading = 'lazy'
      image.decoding = 'async'
      image.alt = ''
      image.src = photo.thumb || photo.medium || photo.full
      image.addEventListener('error', () => {
        if (image.dataset.fallback === '1') {
          image.remove()
          button.classList.add('is-broken')
          button.textContent = '—'
          return
        }
        image.dataset.fallback = '1'
        image.src = photo.medium || photo.full
      })
      button.append(image)
      fragment.append(button)
    })

    els.thumbs.replaceChildren(fragment)
    lastActiveThumbId = null
  }

  const buttons = els.thumbs.children
  for (let i = 0; i < buttons.length; i += 1) {
    buttons[i].setAttribute('aria-current', i === index ? 'true' : 'false')
  }

  const activeId = list[index]?.id || ''
  if (activeId !== lastActiveThumbId) {
    lastActiveThumbId = activeId
    const activeButton = buttons[index]
    if (activeButton) {
      const left =
        activeButton.offsetLeft -
        els.thumbs.clientWidth / 2 +
        activeButton.clientWidth / 2
      els.thumbs.scrollTo({
        left: Math.max(0, left),
        behavior: reduceMotion.matches ? 'auto' : 'smooth',
      })
    }
  }
}

function render() {
  const s = store.get()
  const rover = currentRover(s)
  const list = visibleList(s)
  const index = currentIndex(list, s)
  const current = list[index] || null

  for (const button of document.querySelectorAll('[data-rover]')) {
    button.setAttribute('aria-pressed', String(button.dataset.rover === s.rover))
  }

  els.date.min = rover.landingDate
  els.date.max = s.latestDate || new Date().toISOString().slice(0, 10)
  if (
    !s.loading &&
    document.activeElement !== els.date &&
    els.date.value !== s.dateValue
  ) {
    els.date.value = s.dateValue
  }

  syncCameraOptions(s)
  els.camera.disabled = s.loading || s.photos.length === 0
  syncThumbs(s, list, index)

  if (current) {
    els.captionMain.textContent = `${rover.name} · Sol ${current.sol} · ${current.cameraLabel}`
    els.captionMeta.textContent = `${photoDate(current)} · ${index + 1} / ${list.length}`
  } else {
    els.captionMain.textContent = ''
    els.captionMeta.textContent = ''
  }

  const showMessage = s.loading || s.error || s.empty || !current || s.imageError
  els.stageMessage.hidden = !showMessage
  if (showMessage) {
    els.stageText.textContent = s.loading
      ? 'Загрузка снимков…'
      : s.error
        ? s.error
        : s.empty
          ? 'На этот день снимков нет.'
          : s.imageError
            ? 'Не удалось показать это изображение. Выберите другое фото.'
            : 'Снимков нет.'
    els.retry.hidden = !s.error
  }

  els.stage.setAttribute('aria-busy', String(s.loading || pageLoading))
  els.loadline.hidden = !(s.loading || pageLoading)
  els.status.textContent = s.notice || ''

  const atStart = index <= 0
  const atEnd = index >= list.length - 1
  els.prevPhoto.disabled = s.loading || !current || atStart
  els.nextPhoto.disabled = s.loading || !current || (atEnd && !s.hasMore)
  els.prevDay.disabled = s.loading || s.sol == null || s.sol <= 0
  els.nextDay.disabled =
    s.loading || s.sol == null || (s.latestSol != null && s.sol >= s.latestSol)
  els.latestDay.disabled =
    s.loading ||
    s.sol == null ||
    (s.latestSol != null && s.sol >= s.latestSol && !s.error)

  if (current) void showPhoto(current, rover)
  else clearPhotoLayers()
}

document.querySelectorAll('[data-rover]').forEach((button) => {
  button.addEventListener('click', () => switchRover(button.dataset.rover))
})

els.date.addEventListener('change', () => loadDate(els.date.value))

els.camera.addEventListener('change', () => {
  const s = store.get()
  const camera = els.camera.value
  const list = visiblePhotos(s.photos, camera)
  const selectedId = list.some((photo) => photo.id === s.selectedId)
    ? s.selectedId
    : list[0]?.id ?? null
  store.set({ camera, selectedId, imageError: false })
  maybeLoadMore()
})

els.prevDay.addEventListener('click', () => loadAdjacent(-1))
els.nextDay.addEventListener('click', () => loadAdjacent(1))
els.latestDay.addEventListener('click', () => loadLatest(store.get().rover))
els.prevPhoto.addEventListener('click', () => void step(-1))
els.nextPhoto.addEventListener('click', () => void step(1))
els.retry.addEventListener('click', () => retryAction())

document.addEventListener('keydown', (event) => {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return
  const target = event.target
  if (
    target instanceof Element &&
    target.closest('input, select, textarea, [contenteditable="true"]')
  ) {
    return
  }
  if (event.key === 'ArrowLeft') {
    event.preventDefault()
    void step(-1)
  } else if (event.key === 'ArrowRight') {
    event.preventDefault()
    void step(1)
  }
})

let swipeStart = null
els.stage.addEventListener('pointerdown', (event) => {
  if (event.pointerType === 'mouse' && event.button !== 0) return
  if (event.target.closest('button')) return
  swipeStart = { x: event.clientX, y: event.clientY }
})
els.stage.addEventListener('pointerup', (event) => {
  if (!swipeStart) return
  const dx = event.clientX - swipeStart.x
  const dy = event.clientY - swipeStart.y
  swipeStart = null
  if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.4) {
    void step(dx < 0 ? 1 : -1)
  }
})
els.stage.addEventListener('pointercancel', () => {
  swipeStart = null
})
els.stage.addEventListener('pointerleave', () => {
  swipeStart = null
})
els.stage.addEventListener('dragstart', (event) => event.preventDefault())

store.subscribe(render)
render()
loadLatest('curiosity')
