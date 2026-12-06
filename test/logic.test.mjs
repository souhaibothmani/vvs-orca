// panel/logic.js: call states, the rows around now, the team's pace, months and money tiles.
// orca plugin test .   (or: node --test test/)
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  FLAGS,
  THRESHOLDS,
  addDays,
  avgScore,
  callState,
  cashWindow,
  chartGeometry,
  chartScale,
  chosenDay,
  closeRate,
  counters,
  dayLabel,
  dayTitle,
  euro,
  flagOf,
  levelOf,
  monthLabel,
  monthTick,
  moneyTiles,
  paceOf,
  periodLabel,
  periodOf,
  periodPace,
  previousLine,
  scoreClass,
  shiftMonth,
  shiftPeriod,
  shortEuro,
  showUpOf,
  squadRow,
  teamScoreClass,
  squadNumbers,
  cellText,
  dayScore,
  tempLabel,
  TEAM_COLUMNS,
  teamView,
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

test('days: labels and the chosen day, reset on a new calendar day', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01')
  assert.equal(addDays('2026-03-01', -1), '2026-02-28')
  assert.equal(dayLabel('2026-12-06', '2026-12-06'), 'Oggi')
  assert.equal(dayLabel('2026-12-05', '2026-12-06'), 'Ieri')
  assert.equal(dayLabel('2026-12-07', '2026-12-06'), 'Domani')
  assert.equal(dayLabel('2026-12-08', '2026-12-06'), 'mar 8 dic')
  assert.equal(dayLabel('2027-01-04', '2026-12-06'), 'lun 4 gen 2027')
  assert.equal(chosenDay({ day: '2026-12-08', on: '2026-12-06' }, '2026-12-06'), '2026-12-08')
  assert.equal(chosenDay({ day: '2026-12-08', on: '2026-12-05' }, '2026-12-06'), '2026-12-06')
  assert.equal(chosenDay(undefined, '2026-12-06'), '2026-12-06')
})

test('periods: Monday to Sunday weeks, months, moving and labels', () => {
  assert.deepEqual(periodOf('week', '2026-12-06'), { kind: 'week', from: '2026-11-30', to: '2026-12-06' })
  assert.deepEqual(periodOf('week', '2026-11-30'), { kind: 'week', from: '2026-11-30', to: '2026-12-06' })
  assert.deepEqual(periodOf('month', '2028-02-10'), { kind: 'month', from: '2028-02-01', to: '2028-02-29' })
  assert.deepEqual(shiftPeriod(periodOf('week', '2026-12-06'), 1), { kind: 'week', from: '2026-12-07', to: '2026-12-13' })
  assert.deepEqual(shiftPeriod(periodOf('month', '2026-12-06'), 1), { kind: 'month', from: '2027-01-01', to: '2027-01-31' })
  assert.equal(periodLabel(periodOf('week', '2026-12-09')), 'dal 7 al 13 dic')
  assert.equal(periodLabel(periodOf('week', '2026-12-31')), 'dal 28 dic al 3 gen')
  assert.equal(periodLabel(periodOf('month', '2026-12-31')), 'dicembre 2026')
  assert.deepEqual(periodPace(periodOf('week', '2026-12-03'), '2026-12-03'), { day: 4, days: 7, pace: 4 / 7 })
  assert.equal(periodPace(periodOf('week', '2026-11-20'), '2026-12-03').pace, 1)
  assert.equal(paceOf('2026-12', '2026-12-06').pace, 6 / 31)
})

const stats = (x) => ({ calls: 0, apptsSet: 0, demosHeld: 0, demoNoShows: 0, discosHeld: 0, discoNoShows: 0, closes: 0, demosWon: 0, scored: 0, scoreSum: 0, ...x })
const person = (userId, name, role, x, more = {}) => ({ userId, name, role, goal: null, actual: null, ...stats(x), ...more })
const teamOf = (members, kind = 'week', x = {}) => {
  const totals = stats({})
  for (const m of members) for (const k of Object.keys(totals)) totals[k] += m[k]
  return { period: periodOf(kind, '2026-12-06'), members, totals, targets: null, loadedAt: 0, ...x }
}

test('numbers per person: average score, close rate, show-up by role', () => {
  assert.equal(avgScore(stats({ scored: 3, scoreSum: 200 })), 67)
  assert.equal(avgScore(stats({})), null)
  assert.equal(closeRate(stats({ demosHeld: 4, demosWon: 1 })), 0.25)
  assert.equal(closeRate(stats({})), null)
  assert.equal(showUpOf(person(1, 'A', 'SETTER', { discosHeld: 3, discoNoShows: 1, demosHeld: 9 })), 75)
  assert.equal(showUpOf(person(1, 'A', 'CLOSER', { demosHeld: 1, demoNoShows: 1 })), 50)
  assert.equal(showUpOf(person(1, 'A', 'FULL_STACK', {})), null)
  assert.deepEqual([teamScoreClass(59), teamScoreClass(60), teamScoreClass(75)], ['low', 'mid', 'good'])
})

test('flags against the team: low score red, no closes red, under the team orange; none with few calls', () => {
  const pat = person(1, 'Pat Smith', 'CLOSER', { demosHeld: 5, demosWon: 0, scored: 4, scoreSum: 4 * 52 })
  const robin = person(2, 'Robin Vale', 'CLOSER', { demosHeld: 10, demosWon: 5, scored: 12, scoreSum: 12 * 95 })
  const kim = person(3, 'Kim Park', 'FULL_STACK', { demosHeld: 6, demosWon: 1, scored: 5, scoreSum: 5 * 64 })
  const sam = person(4, 'Sam Lee', 'CLOSER', { demosHeld: 2, demosWon: 0, scored: 2, scoreSum: 2 * 30 })
  const team = teamOf([pat, robin, kim, sam])
  // Team: 23 demos, 6 won (26%); 23 scored calls, average 75.
  assert.deepEqual(flagOf(pat, team, '2026-12-06'), { level: 'bad', text: 'Voto basso: 52/100' })
  assert.equal(flagOf(robin, team, '2026-12-06'), null)
  assert.equal(flagOf(kim, team, '2026-12-06').level, 'warn')
  assert.match(flagOf(kim, team, '2026-12-06').text, /^Voto sotto la squadra: 64 contro 75$/)
  // 2 demos, 2 scored calls: too few to say anything.
  assert.equal(flagOf(sam, team, '2026-12-06'), null)
  const closer = person(5, 'Alex Ford', 'CLOSER', { demosHeld: 8, demosWon: 1 })
  assert.deepEqual(flagOf(closer, teamOf([closer, robin]), '2026-12-06'), { level: 'warn', text: 'Chiude poco: 13% contro 33%' })
  assert.equal(FLAGS.MIN_SCORED, 3)
  // No demo won: orange while the week runs, red once it is over.
  const none = person(6, 'Jo Ray', 'CLOSER', { demosHeld: 5, demosWon: 0, closes: 1 })
  const t2 = teamOf([none, robin])
  assert.deepEqual(flagOf(none, t2, '2026-12-03'), { level: 'warn', text: 'Nessuna demo vinta su 5' })
  assert.equal(flagOf(none, t2, '2026-12-07').level, 'bad')
})

test('month view: the pace against a goal, when there is one', () => {
  const m = person(1, 'Pat Smith', 'CLOSER', { demosHeld: 1, demosWon: 1, closes: 0 }, { goal: { closes: 10, demos: null }, actual: { closes: 0, demos: 1 } })
  const team = teamOf([m], 'month')
  assert.deepEqual(flagOf(m, team, '2026-12-20'), { level: 'bad', text: 'Sotto ritmo: 0 su 10 chiusure' })
  // The week view never judges against a monthly goal.
  assert.equal(flagOf(m, teamOf([m]), '2026-12-20'), null)
  const ahead = { ...m, actual: { closes: 9 } }
  assert.equal(flagOf(ahead, teamOf([ahead], 'month'), '2026-12-10').level, 'good')
  assert.equal(levelOf(0, 0.8).level, 'warn')
  assert.equal(levelOf(10 * THRESHOLDS.SLOW, 10).level, 'ok')
})

test('team view: flagged first, then by score; no activity folded', () => {
  const team = teamOf([
    person(1, 'Robin Vale', 'CLOSER', { demosHeld: 10, demosWon: 5, scored: 8, scoreSum: 8 * 85 }),
    person(2, 'Pat Smith', 'CLOSER', { demosHeld: 5, scored: 4, scoreSum: 4 * 52 }),
    person(3, 'Sam Lee', 'SETTER', { apptsSet: 9, discosHeld: 3, discoNoShows: 1 }),
    person(4, 'Kim Park', 'CLOSER', { demosHeld: 3, demosWon: 1, scored: 3, scoreSum: 3 * 78 }),
    person(5, 'Alex Ford', 'SETTER', {}),
    person(6, 'Jo Ray', 'FULL_STACK', {})
  ])
  const v = teamView(team, '2026-12-06')
  assert.deepEqual(
    v.rows.map((r) => r.name),
    ['Pat Smith', 'Kim Park', 'Robin Vale', 'Sam Lee']
  )
  assert.deepEqual(
    v.idle.map((r) => r.name),
    ['Alex Ford', 'Jo Ray']
  )
  assert.equal(v.rows[3].show, 75)
  assert.deepEqual(v.squad, { apptsSet: 9, demosHeld: 18, closes: 0, show: 100, rate: 1 / 3, avg: 75, note: 'su 15 call valutate' })
  assert.equal(squadNumbers(stats({ apptsSet: 1 })).note, 'nessuna call valutata')
  assert.equal(squadNumbers(stats({ scored: 1, scoreSum: 70 })).note, 'su 1 call valutata')
})

test('table cells: percentages, empty values as null (a dash), short headers', () => {
  const row = { apptsSet: 0, demosHeld: 4, closes: 1, show: 75, rate: 0.25, avg: null }
  assert.deepEqual(
    TEAM_COLUMNS.map((c) => cellText(c.key, row)),
    ['0', '4', '1', '75%', '25%', null]
  )
  assert.deepEqual(
    TEAM_COLUMNS.map((c) => c.head),
    ['Fiss', 'Demo', 'Chiu', 'Show', '%Chiu', 'Voto']
  )
  assert.ok(TEAM_COLUMNS.every((c) => c.title.length > c.head.length))
})

test('the day score: over the calls with an evaluation only', () => {
  const calls = [{ evaluation: { score: 82, interesse: 'CALDO' } }, { evaluation: null }, { evaluation: { score: 59, interesse: null } }]
  assert.deepEqual(dayScore(calls), { avg: 71, n: 2, text: 'voto medio 71 su 2 call' })
  assert.equal(dayScore([{ evaluation: null }]), null)
  assert.deepEqual([tempLabel('caldo'), tempLabel('Freddo'), tempLabel('boh'), tempLabel(null)], ['CALDO', 'FREDDO', null, null])
})

test('a setter who only calls is active; a goal with nothing done stays in the month table', () => {
  const caller = person(1, 'Sam Lee', 'SETTER', { calls: 80 })
  assert.deepEqual(
    teamView(teamOf([caller]), '2026-12-06').rows.map((r) => r.name),
    ['Sam Lee']
  )
  const idle = person(2, 'Pat Smith', 'CLOSER', {}, { goal: { closes: 6 }, actual: { closes: 0 } })
  const month = teamView(teamOf([idle], 'month'), '2026-12-20')
  assert.deepEqual(month.rows.map((r) => [r.name, r.flag.text]), [['Pat Smith', 'Sotto ritmo: 0 su 6 chiusure']])
  // A goal on a key that does not count for the role: folded, not an empty row.
  const setter = person(3, 'Kim Park', 'SETTER', {}, { goal: { closes: 6 }, actual: {} })
  assert.deepEqual(teamView(teamOf([setter], 'month'), '2026-12-20').idle.map((r) => r.name), ['Kim Park'])
  // In the week view a monthly goal does not count: folded.
  assert.deepEqual(teamView(teamOf([idle]), '2026-12-20').idle.map((r) => r.name), ['Pat Smith'])
})

test('the team row: totals against the targets set in Sales, month view only', () => {
  const team = { ...teamOf([], 'month'), totals: stats({ closes: 3, apptsSet: 41 }), targets: { closes: 20, apptsSet: 140 } }
  const r = squadRow(team, '2026-12-06')
  assert.equal(r.text, 'Obiettivo del mese: 3 su 20 chiusure · 41 su 140 fissati')
  assert.equal(r.pill, 'Lenta')
  assert.equal(squadRow({ ...team, period: periodOf('week', '2026-12-06') }, '2026-12-06'), null)
})

test('euros: whole, Italian thousands, the sign before the symbol', () => {
  assert.equal(euro(8150), '€ 8.150')
  assert.equal(euro(1234567.6), '€ 1.234.568')
  assert.equal(euro(-1200), '-€ 1.200')
  assert.equal(euro(null), '€ 0')
})

const month = { view: '2026-12', firmato: 12400, firmatiCount: 7, rinnovi: { count: 1, value: 3600 }, fatturato: 12400, incassato: 8150, entratoNelMese: 9300, recuperato: 1150, daIncassare: 4250, mrr: { incassato: 3200, daIncassare: 1100 } }

test('money tiles of a month: six, in order', () => {
  const tiles = moneyTiles(month)
  assert.deepEqual(
    tiles.map((t) => t.key),
    ['entrato', 'mrr', 'firmato', 'rinnovi', 'daIncassare', 'fatturato']
  )
  const by = Object.fromEntries(tiles.map((t) => [t.key, t]))
  assert.equal(by.entrato.sub, 'di cui € 1.150 dai mesi prima')
  assert.equal(by.fatturato.label, 'Fatturato a fine mese')
  assert.equal(by.fatturato.sub, 'rate del mese: € 8.150 pagate più € 4.250 da pagare')
  assert.equal(by.firmato.sub, '7 contratti')
  // Big ones take a row: four small ones fit two by two; the last is the odd one out.
  assert.deepEqual(
    tiles.map((t) => t.big),
    [true, false, false, false, false, true]
  )
})

test('money tiles over all months: "Incassato", no month-only tile', () => {
  const keys = moneyTiles({ ...month, view: 'totale', entratoNelMese: null, recuperato: null }).map((t) => t.key)
  assert.deepEqual(keys, ['incassato', 'mrr', 'firmato', 'rinnovi', 'daIncassare'])
  assert.deepEqual(moneyTiles(null), [])
  assert.deepEqual(
    moneyTiles({ view: '2026-12', firmato: 10, firmatiCount: null, rinnovi: null, fatturato: null, incassato: null, entratoNelMese: null, recuperato: null, daIncassare: null, mrr: null }).map((t) => [t.key, t.sub]),
    [['firmato', null]]
  )
})

test('cash chart: six months ending at the chosen one, gaps as zero, a round scale', () => {
  const rows = cashWindow([{ month: '2026-11', collected: 5, scheduled: 0, acquisition: 1, software: 1, netto: 3 }], '2026-12')
  assert.deepEqual(
    rows.map((r) => r.month),
    ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']
  )
  assert.equal(rows[0].collected, 0)
  assert.equal(rows[4].collected, 5)
  const sc = chartScale([{ collected: 23400, scheduled: 4100, acquisition: 6000, software: 900, netto: -1200 }])
  assert.deepEqual([sc.bottom, sc.top], [-5000, 30000])
  assert.ok(sc.ticks.includes(0) && sc.ticks.length <= 8)
  assert.deepEqual(chartScale([{ collected: 0, scheduled: 0, acquisition: 0, software: 0, netto: 0 }]).ticks, [0, 1000])
  assert.deepEqual([shortEuro(0), shortEuro(500), shortEuro(1500), shortEuro(-2000), shortEuro(30000)], ['0', '500', '1,5k', '-2k', '30k'])
  assert.deepEqual([monthTick('2026-07', 0), monthTick('2026-08', 1), monthTick('2027-01', 5)], ['lug 26', 'ago', 'gen 27'])
})

test('chart layout at a real width: bars grow, the height a little, within limits', () => {
  const narrow = chartGeometry(332)
  const wide = chartGeometry(1200)
  assert.equal(narrow.H, 220)
  assert.equal(wide.H, 287)
  assert.equal(chartGeometry(3000).H, 300)
  assert.ok(wide.barW > narrow.barW && wide.groupW > narrow.groupW)
  assert.equal(chartGeometry(5000).barW, 36)
  for (const g of [narrow, wide]) {
    // Four bars and their gaps fit in a month's column, with room on the sides.
    assert.ok(g.barW * 4 + g.gap * 3 < g.groupW)
    assert.equal(g.plotBottom, g.H - 24)
  }
  // A narrow plot: the bars still fit in their column.
  const tight = chartGeometry(220)
  assert.ok(tight.barW * 4 + tight.gap * 3 <= tight.groupW)
  // Six columns from the axis to the right edge.
  assert.equal(narrow.left + narrow.groupW * 6 + narrow.right, 332)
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
