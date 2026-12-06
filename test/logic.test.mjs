// panel/logic.js: call states, the rows around now, the team's pace, months and money tiles.
// orca plugin test .   (or: node --test test/)
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  THRESHOLDS,
  callState,
  counters,
  dayTitle,
  euro,
  levelOf,
  monthLabel,
  moneyTiles,
  paceOf,
  previousLine,
  scoreClass,
  shiftMonth,
  squadRow,
  teamRows,
  tempClass,
  todaySummary,
  updatedLabel,
  windowRows
} from '../panel/logic.js'

const H = 3_600_000
const NOW = Date.UTC(2026, 11, 6, 13, 0) // 14:00 in Rome
const call = (h, x = {}) => ({ id: 'c' + h, start: NOW + h * H, end: NOW + h * H + 0.5 * H, noShow: false, ...x })

test('call states: no-show first, then live, over, to come', () => {
  assert.equal(callState(call(-0.25), NOW), 'live')
  assert.equal(callState(call(-2), NOW), 'ok')
  assert.equal(callState(call(-2, { noShow: true }), NOW), 'no')
  assert.equal(callState(call(1), NOW), 'next')
  // The end itself is over.
  assert.equal(callState({ start: NOW - H, end: NOW }, NOW), 'ok')
})

test('four rows around now: the last one over, the live one, the next ones', () => {
  const calls = [-5, -3, -2, -0.25, 1, 2, 4].map((h) => call(h))
  const w = windowRows(calls, NOW)
  assert.deepEqual(
    w.rows.map((c) => c.id),
    ['c-2', 'c-0.25', 'c1', 'c2']
  )
  assert.equal(w.hidden, 3)
  // Morning: the first four.
  assert.deepEqual(
    windowRows(calls, NOW - 10 * H).rows.map((c) => c.id),
    ['c-5', 'c-3', 'c-2', 'c-0.25']
  )
  // Evening, all over: the last four.
  assert.deepEqual(
    windowRows(calls, NOW + 10 * H).rows.map((c) => c.id),
    ['c-0.25', 'c1', 'c2', 'c4']
  )
  // Few calls: all of them, nothing hidden.
  assert.deepEqual(windowRows(calls.slice(0, 3), NOW), { rows: calls.slice(0, 3), start: 0, hidden: 0 })
})

test('counters skip empty types; the summary counts over and missed calls', () => {
  assert.deepEqual(counters({ DISCOVERY: 4, DEMO: 1, ONBOARDING: 0, RENEWAL: 2 }), [
    { type: 'DISCOVERY', n: 4, label: 'Discovery' },
    { type: 'DEMO', n: 1, label: 'Demo' },
    { type: 'RENEWAL', n: 2, label: 'Rinnovi' }
  ])
  assert.equal(todaySummary([call(-3), call(-2, { noShow: true }), call(-0.25), call(1)], NOW), '4 call · 1 finita · 1 buca')
  assert.equal(todaySummary([], NOW), 'nessuna call')
})

test('Italian dates and the "updated" line', () => {
  assert.equal(dayTitle('2026-12-06'), 'Domenica 6 dicembre')
  assert.equal(dayTitle('2026-12-07'), 'Lunedì 7 dicembre')
  assert.equal(updatedLabel(NOW - 30_000, NOW), 'aggiornato adesso')
  assert.equal(updatedLabel(NOW - 4 * 60_000, NOW), 'aggiornato 4 min fa')
  assert.equal(updatedLabel(NOW - 2 * H, NOW), 'aggiornato alle 12:00')
})

test('months move across the year and the total has its own name', () => {
  assert.equal(shiftMonth('2026-12', 1), '2027-01')
  assert.equal(shiftMonth('2026-01', -1), '2025-12')
  assert.equal(shiftMonth('2026-06', -18), '2024-12')
  assert.equal(monthLabel('2026-12'), 'dicembre 2026')
  assert.equal(monthLabel('totale'), 'tutti i mesi')
})

test('pace: day of the month over its days; past months are over, future ones not started', () => {
  assert.deepEqual(paceOf('2026-12', '2026-12-06'), { day: 6, days: 31, pace: 6 / 31 })
  assert.equal(paceOf('2026-11', '2026-12-06').pace, 1)
  assert.equal(paceOf('2027-01', '2026-12-06').pace, 0)
  assert.equal(paceOf('2028-02', '2028-02-29').days, 29)
})

test('thresholds: the four levels, and no "Sotto ritmo" while under one is expected', () => {
  assert.equal(levelOf(0, 10).level, 'bad')
  assert.equal(levelOf(10 * THRESHOLDS.BEHIND, 10).level, 'warn')
  assert.equal(levelOf(10 * THRESHOLDS.SLOW, 10).level, 'ok')
  assert.equal(levelOf(10 * THRESHOLDS.AHEAD, 10).level, 'ok')
  assert.equal(levelOf(12, 10).level, 'ahead')
  assert.equal(levelOf(0, 0.8).level, 'warn')
  assert.equal(levelOf(0, 0).level, 'ok')
})

const goal = (x) => ({ calls: null, apptsSet: null, apptsShown: null, discos: null, demos: null, closes: null, revenue: null, ...x })
const actual = (x) => ({ calls: 0, apptsSet: 0, apptsShown: 0, discos: 0, demos: 0, closes: 0, revenue: 0, ...x })
const member = (userId, name, role, g, a, x = {}) => ({ userId, name, role, goal: goal(g), actual: actual(a), demosHeld: 0, demoNoShows: 0, discosHeld: 0, discoNoShows: 0, ...x })

test('team rows: worst first, one line saying why, people without a goal apart', () => {
  const team = {
    month: '2026-12',
    members: [
      member(1, 'Robin Vale', 'CLOSER', { closes: 6 }, { closes: 2, demos: 5 }, { demosHeld: 5, demoNoShows: 1 }),
      member(2, 'Pat Smith', 'CLOSER', { closes: 6 }, { closes: 0, demos: 4 }, { demosHeld: 2, demoNoShows: 2 }),
      member(3, 'Sam Lee', 'SETTER', { apptsSet: 40 }, { apptsSet: 5 }),
      member(4, 'Kim Park', 'SETTER', { apptsSet: 40 }, { apptsSet: 11 }),
      member(5, 'Alex Ford', 'FULL_STACK', {}, { closes: 1, demos: 2, apptsSet: 6 }, { demosHeld: 2 })
    ]
  }
  const { pace, rows, noGoal } = teamRows(team, '2026-12-06')
  assert.equal(pace.day, 6)
  assert.deepEqual(
    rows.map((r) => [r.name, r.pill]),
    [
      ['Pat Smith', 'Sotto ritmo'],
      ['Sam Lee', 'Lenta'],
      ['Kim Park', 'Avanti'],
      ['Robin Vale', 'Avanti']
    ]
  )
  assert.equal(rows[0].why, '0 chiusure su 4 demo · obiettivo 6 · show-up 50%')
  assert.equal(rows[1].why, '5 appuntamenti su 40 · servono 8 a questa data')
  assert.equal(rows[2].why, '11 appuntamenti su 40 · 3 in più del ritmo')
  assert.equal(rows[0].marker, 6 / 31)
  assert.equal(rows[2].fill, 11 / 40)
  assert.deepEqual(
    noGoal.map((r) => [r.name, r.why]),
    [['Alex Ford', '1 chiusura su 2 demo · 6 appuntamenti · show-up 100%']]
  )
})

test('a full-stack person is judged on the goal they are furthest behind on', () => {
  const team = { month: '2026-12', members: [member(1, 'Robin Vale', 'FULL_STACK', { closes: 2, apptsSet: 40 }, { closes: 2, apptsSet: 1 })] }
  const [row] = teamRows(team, '2026-12-15').rows
  assert.equal(row.key, 'apptsSet')
  assert.equal(row.pill, 'Sotto ritmo')
})

test('the team row: totals against the targets set in Sales', () => {
  const team = { month: '2026-12', members: [], totals: { closes: 3, apptsSet: 41 }, targets: { closes: 20, apptsSet: 140 } }
  const r = squadRow(team, '2026-12-06')
  assert.equal(r.why, '3 chiusure su 20 · 41 appuntamenti su 140')
  assert.equal(r.pill, 'Lenta')
  assert.equal(squadRow({ ...team, targets: null }, '2026-12-06'), null)
})

test('euros: whole, Italian thousands, the sign before the symbol', () => {
  assert.equal(euro(8150), '€ 8.150')
  assert.equal(euro(1234567.6), '€ 1.234.568')
  assert.equal(euro(-1200), '-€ 1.200')
  assert.equal(euro(0), '€ 0')
  assert.equal(euro(null), '€ 0')
})

const month = { view: '2026-12', firmato: 12400, firmatiCount: 7, rinnovi: { count: 1, value: 3600 }, fatturato: 12400, incassato: 8150, entratoNelMese: 9300, recuperato: 1150, daIncassare: 4250, mrr: { incassato: 3200, daIncassare: 1100 }, netto: 5900, quoteSoci: 2000, cassa: { residuoOggi: 21300, residuoAPagamentiFatti: 14800 } }

test('money tiles of a month, in order, with what is under each number', () => {
  const tiles = moneyTiles(month)
  assert.deepEqual(
    tiles.map((t) => t.key),
    ['firmato', 'rinnovi', 'daIncassare', 'entrato', 'mrr', 'netto', 'cassa']
  )
  const by = Object.fromEntries(tiles.map((t) => [t.key, t]))
  assert.equal(by.firmato.sub, '7 contratti')
  assert.equal(by.rinnovi.sub, '1 rinnovo firmato')
  assert.equal(by.daIncassare.sub, 'rate del mese € 12.400')
  assert.equal(by.entrato.sub, 'di cui € 1.150 dai mesi prima')
  assert.equal(by.netto.sub, 'margine € 3.900 · 48%')
  assert.equal(by.cassa.sub, 'a pagamenti fatti € 14.800')
  // Five small tiles: the last one takes a whole row.
  assert.equal(by.netto.big, true)
})

test('money tiles over all months: "Incassato", no month-only tile', () => {
  const tiles = moneyTiles({ ...month, view: 'totale', entratoNelMese: null, recuperato: null })
  const keys = tiles.map((t) => t.key)
  assert.ok(keys.includes('incassato') && !keys.includes('entrato'))
  assert.equal(tiles.find((t) => t.key === 'incassato').label, 'Incassato')
  assert.equal(tiles.find((t) => t.key === 'daIncassare').sub, 'rate di tutti i mesi € 12.400')
})

test('only the tiles Sales sent numbers for', () => {
  const tiles = moneyTiles({ view: '2026-12', firmato: 1000, firmatiCount: null, rinnovi: null, fatturato: null, incassato: null, entratoNelMese: null, recuperato: null, daIncassare: null, mrr: null, netto: -50, quoteSoci: null, cassa: null })
  assert.deepEqual(
    tiles.map((t) => [t.key, t.sub, t.tone]),
    [
      ['firmato', null, null],
      ['netto', null, 'bad']
    ]
  )
  assert.deepEqual(moneyTiles(null), [])
})

test('lead sheet pills and the previous call line', () => {
  assert.equal(tempClass('caldo'), 'hot')
  assert.equal(tempClass('TIEPIDO'), 'warm')
  assert.equal(tempClass('FREDDO'), 'cold')
  assert.equal(tempClass('altro'), '')
  assert.deepEqual([scoreClass(85), scoreClass(50), scoreClass(20)], ['good', 'mid', 'low'])
  assert.equal(previousLine({ at: Date.UTC(2026, 10, 24, 9, 0), type: 'DISCOVERY', noShow: false }, NOW), 'Discovery del 24 nov alle 10:00 · si è tenuta')
  assert.equal(previousLine({ at: Date.UTC(2026, 10, 24, 9, 0), type: 'DEMO', noShow: true }, NOW), 'Demo del 24 nov alle 10:00 · il lead non si è presentato')
  assert.equal(previousLine(null), null)
})
