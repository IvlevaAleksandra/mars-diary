import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ROVERS } from '../api/feeds.js'
import {
  SOL_SECONDS,
  acceptDate,
  dateToSol,
  nearestDayNote,
  parseUtc,
  representativeDay,
  solAt,
  solToUtcDate,
} from './sol.js'

const readSample = (name) =>
  JSON.parse(readFileSync(new URL(`../../docs/samples/${name}`, import.meta.url), 'utf8'))

const curiosity = readSample('curiosity-list.json').items.find((item) => !item.is_thumbnail)
const perseverance = readSample('perseverance-list.json').images[0]

describe('сол и дата', () => {
  it('использует марсианские сутки из ТЗ', () => {
    expect(SOL_SECONDS).toBe(88775.244)
  })

  it('переводит дату Curiosity в реальный сол образца', () => {
    const date = curiosity.date_taken.slice(0, 10)
    const sol = dateToSol(date, ROVERS.curiosity.landingIso)
    expect(Math.abs(sol - curiosity.sol)).toBeLessThanOrEqual(1)
    expect(sol).toBe(5097)
    expect(solToUtcDate(curiosity.sol, ROVERS.curiosity.landingIso)).toBe(date)
  })

  it('переводит дату Perseverance в реальный сол образца', () => {
    const date = perseverance.date_taken_utc.slice(0, 10)
    const sol = dateToSol(date, ROVERS.perseverance.landingIso)
    expect(Math.abs(sol - perseverance.sol)).toBeLessThanOrEqual(1)
    expect(sol).toBe(2060)
    expect(solToUtcDate(perseverance.sol, ROVERS.perseverance.landingIso)).toBe(date)
  })

  it('момент съёмки отличается от номера NASA не больше чем на сол', () => {
    const c = solAt(parseUtc(curiosity.date_taken), ROVERS.curiosity.landingIso)
    const p = solAt(parseUtc(perseverance.date_taken_utc), ROVERS.perseverance.landingIso)
    expect(Math.abs(c - curiosity.sol)).toBeLessThanOrEqual(1)
    expect(Math.abs(p - perseverance.sol)).toBeLessThanOrEqual(1)
  })

  it('на дате посадки даёт сол 0 и не уходит ниже', () => {
    expect(dateToSol('2012-08-06', ROVERS.curiosity.landingIso)).toBe(0)
    expect(dateToSol('2021-02-18', ROVERS.perseverance.landingIso)).toBe(0)
    expect(dateToSol('2012-08-05', ROVERS.curiosity.landingIso)).toBe(0)
  })

  it('понимает время без часового пояса', () => {
    expect(parseUtc('2026-12-06T10:30:41.451')).toBe(
      Date.parse('2026-12-06T10:30:41.451Z'),
    )
  })
})

describe('границы даты', () => {
  it('принимает дату в диапазоне', () => {
    expect(acceptDate('2026-12-08', '2012-08-06', '2026-12-08', '')).toEqual({
      ok: true,
      empty: false,
      value: '2026-12-08',
    })
  })

  it('отклоняет дату вне диапазона и возвращает прежнюю', () => {
    const result = acceptDate('2026-12-09', '2012-08-06', '2026-12-08', '2026-12-07')
    expect(result.ok).toBe(false)
    expect(result.value).toBe('2026-12-07')
    expect(result.message).toContain('вне диапазона')
  })

  it('считает пустую дату допустимой', () => {
    expect(acceptDate('', '2012-08-06', '2026-12-08', '2026-12-07')).toEqual({
      ok: true,
      empty: true,
      value: '',
    })
  })
})

describe('ближайший день', () => {
  it('выбирает самый частый день, при равенстве — более ранний', () => {
    const photos = [
      { takenMs: Date.parse('2026-12-08T05:00:00Z') },
      { takenMs: Date.parse('2026-12-08T06:00:00Z') },
      { takenMs: Date.parse('2026-12-07T05:00:00Z') },
      { takenMs: Date.parse('2026-12-07T06:00:00Z') },
      { takenMs: Date.parse('2026-12-06T05:00:00Z') },
    ]
    expect(representativeDay(photos)).toBe('2026-12-07')
  })

  it('формулирует сообщение о ближайшем дне', () => {
    const text = nearestDayNote('8 декабря 2026 г.', '7 декабря 2026 г. (Sol 5096)')
    expect(text).toContain('8 декабря 2026 г.')
    expect(text).toContain('7 декабря 2026 г.')
    expect(text).toContain('Sol 5096')
  })
})
