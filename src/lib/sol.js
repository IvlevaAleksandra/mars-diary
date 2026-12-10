export const SOL_SECONDS = 88775.244

export const OUT_OF_RANGE_MESSAGE =
  'Эта дата вне диапазона: от посадки марсохода до последнего снимка. Оставлена прежняя.'

const dayFormat = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
})

export function parseUtc(iso) {
  if (!iso) return NaN
  let value = String(iso).trim()
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?$/.test(value)) value += 'Z'
  return Date.parse(value)
}

export function solAt(ms, landingIso) {
  const landing = parseUtc(landingIso)
  if (!Number.isFinite(ms) || !Number.isFinite(landing)) return NaN
  return Math.floor((ms - landing) / (SOL_SECONDS * 1000))
}

export function instantToSol(iso, landingIso) {
  return solAt(parseUtc(iso), landingIso)
}

export function dateToSol(isoDate, landingIso) {
  const landing = parseUtc(landingIso)
  const noon = parseUtc(`${isoDate}T12:00:00Z`)
  if (!Number.isFinite(landing) || !Number.isFinite(noon)) return 0
  const sols = (noon - landing) / (SOL_SECONDS * 1000)
  return Math.max(0, Math.round(sols))
}

export function solToUtcDate(sol, landingIso) {
  const landing = parseUtc(landingIso)
  const ms = landing + sol * SOL_SECONDS * 1000
  return new Date(ms).toISOString().slice(0, 10)
}

export function utcDay(ms) {
  if (!Number.isFinite(ms)) return ''
  return new Date(ms).toISOString().slice(0, 10)
}

export function formatUtcMs(ms) {
  if (!Number.isFinite(ms)) return ''
  return dayFormat.format(new Date(ms))
}

export function formatIsoDay(iso) {
  if (!iso) return ''
  return formatUtcMs(parseUtc(`${iso}T12:00:00Z`))
}

export function representativeDay(photos) {
  const counts = new Map()
  for (const photo of photos) {
    const day = utcDay(photo.takenMs)
    if (!day) continue
    counts.set(day, (counts.get(day) || 0) + 1)
  }
  let best = ''
  let bestCount = -1
  for (const [day, count] of counts) {
    if (count > bestCount || (count === bestCount && day < best)) {
      best = day
      bestCount = count
    }
  }
  return best
}

export function acceptDate(value, min, max, previous) {
  if (!value) return { ok: true, empty: true, value: '' }
  if (!min || !max || value < min || value > max) {
    return { ok: false, value: previous || '', message: OUT_OF_RANGE_MESSAGE }
  }
  return { ok: true, empty: false, value }
}

export function nearestDayNote(requestedLabel, actualLabel) {
  return `На ${requestedLabel} снимков нет. Показан ближайший день со снимками: ${actualLabel}.`
}
