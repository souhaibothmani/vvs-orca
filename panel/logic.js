// The panel's pure logic: call states and the rows shown around now, the team's pace against its
// monthly goals, month navigation and which money tiles show. No DOM here: test/logic.test.mjs
// runs it in Node.

export const ZONE = 'Europe/Rome'

// ---------- calls ----------

export const TYPES = ['DISCOVERY', 'DEMO', 'ONBOARDING', 'RENEWAL']
export const TAG = { DISCOVERY: 'DISCO', DEMO: 'DEMO', ONBOARDING: 'ONB', RENEWAL: 'RINN' }
export const TYPE_NAME = { DISCOVERY: 'Discovery', DEMO: 'Demo', ONBOARDING: 'Onboarding', RENEWAL: 'Rinnovo' }
const TYPE_PLURAL = { DISCOVERY: 'Discovery', DEMO: 'Demo', ONBOARDING: 'Onboarding', RENEWAL: 'Rinnovi' }
export const STATE_NAME = { ok: 'Finita', no: 'Buca', live: 'Adesso', next: 'Da fare' }

/** The rows shown before "Mostra le altre". */
export const ROWS = 4

/**
 * The state dot of a call: `no` (no-show), `live` (between its start and its end), `ok` (over),
 * `next` (still to come). Sales marks a no-show 2 hours after the start, so a call that just
 * ended is `ok` until then.
 */
export function callState(call, now) {
  if (call.noShow) return 'no'
  if (now >= call.start && now < call.end) return 'live'
  if (now >= call.end) return 'ok'
  return 'next'
}

/**
 * The rows around now: the last call that is over, then the one happening and the next ones,
 * `size` in all. When every call is over, the last ones. `hidden` = how many more there are.
 */
export function windowRows(calls, now, size = ROWS) {
  if (calls.length <= size) return { rows: calls, start: 0, hidden: 0 }
  let next = calls.findIndex((c) => c.end > now)
  if (next === -1) next = calls.length
  const start = Math.max(0, Math.min(next - 1, calls.length - size))
  return { rows: calls.slice(start, start + size), start, hidden: calls.length - size }
}

/** Counter chips: one per type with at least one call, in a fixed order. */
export function counters(counts) {
  return TYPES.filter((t) => (counts?.[t] ?? 0) > 0).map((t) => ({ type: t, n: counts[t], label: counts[t] === 1 ? TYPE_NAME[t] : TYPE_PLURAL[t] }))
}

/** "7 call · 2 finite · 1 buca" */
export function todaySummary(calls, now) {
  const n = calls.length
  if (!n) return 'nessuna call'
  let over = 0
  let missed = 0
  for (const c of calls) {
    const s = callState(c, now)
    if (s === 'ok') over++
    if (s === 'no') missed++
  }
  const out = [n === 1 ? '1 call' : `${n} call`]
  if (over) out.push(over === 1 ? '1 finita' : `${over} finite`)
  if (missed) out.push(missed === 1 ? '1 buca' : `${missed} buche`)
  return out.join(' · ')
}

/** "voto medio 71 su 6 call" over the day's calls with a Fathom score; null with none. */
export function dayScore(calls) {
  const scored = calls.filter((c) => c.evaluation && Number.isFinite(c.evaluation.score))
  if (!scored.length) return null
  const avg = Math.round(scored.reduce((s, c) => s + c.evaluation.score, 0) / scored.length)
  return { avg, n: scored.length, text: `voto medio ${avg} su ${scored.length} call` }
}

/** The temperature as Sales writes it, when it is one of the three. */
export function tempLabel(t) {
  const v = String(t || '').toUpperCase()
  return v === 'CALDO' || v === 'TIEPIDO' || v === 'FREDDO' ? v : null
}

// ---------- dates in Italian ----------

const MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre']
const MONTHS_SHORT = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic']
const WEEKDAYS = ['Domenica', 'Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato']

const PARTS = new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

/** Year, month, day, hour and minute of an instant in Italy. */
export function romeParts(ms) {
  const out = {}
  for (const p of PARTS.formatToParts(new Date(ms))) if (p.type !== 'literal') out[p.type] = Number(p.value)
  return out
}

const pad = (n) => String(n).padStart(2, '0')

/** YYYY-MM-DD in Italy. */
export function romeDay(ms) {
  const p = romeParts(ms)
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`
}

/** "Sabato 6 dicembre" from YYYY-MM-DD. */
export function dayTitle(day) {
  const [y, m, d] = day.split('-').map(Number)
  return `${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${d} ${MONTHS[m - 1]}`
}

/** "14:05" in Italy. */
export function hhmm(ms) {
  const p = romeParts(ms)
  return `${pad(p.hour)}:${pad(p.minute)}`
}

/** "24 nov, 10:00", with the year when it is not this one. */
export function shortDateTime(ms, now = Date.now()) {
  const p = romeParts(ms)
  const year = p.year !== romeParts(now).year ? ` ${p.year}` : ''
  return `${p.day} ${MONTHS_SHORT[p.month - 1]}${year}, ${pad(p.hour)}:${pad(p.minute)}`
}

/** "oggi alle 14:00", "domani alle 9:30", "lun 8 dic alle 10:00" */
export function whenLabel(ms, now = Date.now()) {
  const day = romeDay(ms)
  const p = romeParts(ms)
  const time = `${pad(p.hour)}:${pad(p.minute)}`
  if (day === romeDay(now)) return `oggi alle ${time}`
  if (day === romeDay(now + 86_400_000)) return `domani alle ${time}`
  if (day === romeDay(now - 86_400_000)) return `ieri alle ${time}`
  return `${shortDateTime(ms, now).replace(/, /, ' alle ')}`
}

/** "aggiornato adesso", "aggiornato 3 min fa", "aggiornato alle 9:40" */
export function updatedLabel(loadedAt, now) {
  if (!loadedAt) return ''
  const min = Math.floor((now - loadedAt) / 60_000)
  if (min < 1) return 'aggiornato adesso'
  if (min < 60) return `aggiornato ${min} min fa`
  return `aggiornato alle ${hhmm(loadedAt)}`
}

// ---------- months ----------

/** YYYY-MM of the month that holds YYYY-MM-DD. */
export const monthOf = (day) => day.slice(0, 7)

export function shiftMonth(ym, by) {
  const [y, m] = ym.split('-').map(Number)
  const i = y * 12 + (m - 1) + by
  return `${Math.floor(i / 12)}-${pad((i % 12) + 1)}`
}

/** "dicembre 2026"; "tutti i mesi" for the total. */
export function monthLabel(view) {
  if (view === 'totale') return 'tutti i mesi'
  const [y, m] = view.split('-').map(Number)
  return `${MONTHS[m - 1]} ${y}`
}

export const monthName = (ym) => MONTHS[Number(ym.slice(5, 7)) - 1]

export function daysInMonth(ym) {
  const [y, m] = ym.split('-').map(Number)
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}

// ---------- days and periods ----------

const DAY_MS = 86_400_000
const dayNum = (day) => Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)) / DAY_MS
const numDay = (n) => new Date(n * DAY_MS).toISOString().slice(0, 10)
const WEEKDAYS_SHORT = ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab']

export const addDays = (day, n) => numDay(dayNum(day) + n)

/** The section title of a day: "Oggi", "Ieri", "Domani", else "lun 8 dic". */
export function dayLabel(day, today) {
  if (day === today) return 'Oggi'
  if (day === addDays(today, -1)) return 'Ieri'
  if (day === addDays(today, 1)) return 'Domani'
  const [y, m, d] = day.split('-').map(Number)
  const year = y !== Number(today.slice(0, 4)) ? ` ${y}` : ''
  return `${WEEKDAYS_SHORT[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${d} ${MONTHS_SHORT[m - 1]}${year}`
}

/**
 * The day chosen in "Oggi", kept with the calendar day it was chosen on: on a new day it is
 * today again.
 */
export function chosenDay(kept, today) {
  return kept && kept.on === today && typeof kept.day === 'string' ? kept.day : today
}

/** The week (Monday to Sunday) or the month that holds a day: { kind, from, to }. */
export function periodOf(kind, day) {
  if (kind === 'month') {
    const [y, m] = day.split('-').map(Number)
    return { kind, from: `${day.slice(0, 7)}-01`, to: numDay(Date.UTC(y, m, 0) / DAY_MS) }
  }
  const n = dayNum(day)
  const monday = n - ((new Date(n * DAY_MS).getUTCDay() + 6) % 7)
  return { kind, from: numDay(monday), to: numDay(monday + 6) }
}

/** The period before (-1) or after (+1). */
export function shiftPeriod(period, by) {
  if (period.kind === 'week') return periodOf('week', addDays(period.from, 7 * by))
  return periodOf('month', `${shiftMonth(period.from.slice(0, 7), by)}-01`)
}

/** "dicembre 2026", or "dal 1 al 7 dic", "dal 29 dic al 4 gen". */
export function periodLabel(period) {
  if (period.kind === 'month') return monthLabel(period.from.slice(0, 7))
  const [, fm, fd] = period.from.split('-').map(Number)
  const [, tm, td] = period.to.split('-').map(Number)
  return fm === tm ? `dal ${fd} al ${td} ${MONTHS_SHORT[tm - 1]}` : `dal ${fd} ${MONTHS_SHORT[fm - 1]} al ${td} ${MONTHS_SHORT[tm - 1]}`
}

/** How far into the period today is: { day, days, pace } (a past period is 1, a future one 0). */
export function periodPace(period, today) {
  const days = dayNum(period.to) - dayNum(period.from) + 1
  if (today > period.to) return { day: days, days, pace: 1 }
  if (today < period.from) return { day: 0, days, pace: 0 }
  const day = dayNum(today) - dayNum(period.from) + 1
  return { day, days, pace: day / days }
}

// ---------- the team ----------

/**
 * Pace against a monthly goal (month view, only for people with a goal set in Sales):
 *   expected = goal × pace (pace = day of the month / days in the month); ratio = done / expected.
 * ratio < BEHIND -> Sotto ritmo, < SLOW -> Lenta, <= AHEAD -> In linea, above -> Avanti.
 * While the expected number is still under 1, nobody is "Sotto ritmo": at worst "Lenta".
 */
export const THRESHOLDS = { BEHIND: 0.6, SLOW: 0.9, AHEAD: 1.15 }
export const LEVEL_NAME = { bad: 'Sotto ritmo', warn: 'Lenta', ok: 'In linea', ahead: 'Avanti' }

/**
 * Who is behind, against the team (no targets needed). One flag per person, the worst:
 *   - average call score under LOW_SCORE, with at least MIN_SCORED scored calls: red "Voto basso".
 *   - wins none of at least MIN_DEMOS demos held: "Nessuna demo vinta su N", red once the period
 *     is over, orange while it runs (a demo of this week may still be open).
 *   - close rate under CLOSE_SHARE of the team's, with at least MIN_DEMOS demos held: orange.
 *   - average score SCORE_GAP or more under the team's, with at least MIN_SCORED scored calls:
 *     orange.
 *   - month view with a goal: the pace pill above.
 * Fewer calls or demos than the minimum: no flag, the numbers say too little.
 */
export const FLAGS = { MIN_SCORED: 3, LOW_SCORE: 60, SCORE_GAP: 10, MIN_DEMOS: 4, CLOSE_SHARE: 0.5 }
const FLAG_ORDER = { bad: 0, warn: 1, good: 2 }

export function paceOf(ym, today) {
  return periodPace(periodOf('month', `${ym}-01`), today)
}

export function levelOf(actual, expected) {
  if (expected <= 0) return { ratio: 1, level: 'ok' }
  const ratio = actual / expected
  let level = ratio < THRESHOLDS.BEHIND ? 'bad' : ratio < THRESHOLDS.SLOW ? 'warn' : ratio <= THRESHOLDS.AHEAD ? 'ok' : 'ahead'
  if (level === 'bad' && expected < 1) level = 'warn'
  return { ratio, level }
}

const SETTER_KEYS = ['apptsSet', 'apptsShown', 'calls']
const CLOSER_KEYS = ['closes', 'demos', 'discos', 'revenue']

/** Which goals count for a role. */
export function keysOf(role) {
  if (role === 'SETTER') return SETTER_KEYS
  if (role === 'CLOSER') return CLOSER_KEYS
  return [...CLOSER_KEYS, ...SETTER_KEYS]
}

const pct = (part, all) => (all > 0 ? Math.round((part / all) * 100) : null)
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

/** Average Fathom score /100, or null with no scored call. */
export const avgScore = (s) => (s.scored > 0 ? Math.round(s.scoreSum / s.scored) : null)
/** Demos won / demos held, or null with no demo held. */
export const closeRate = (s) => (s.demosHeld > 0 ? s.demosWon / s.demosHeld : null)
/**
 * Show-up %: of the discoveries a setter booked, how many happened; for closers and full stack, of
 * their demos. Null with nothing due.
 */
export function showUpOf(m) {
  return m.role === 'SETTER' ? pct(m.discosHeld, m.discosHeld + m.discoNoShows) : pct(m.demosHeld, m.demosHeld + m.demoNoShows)
}

export function hasActivity(s) {
  return (s.calls ?? 0) + s.apptsSet + s.demosHeld + s.demoNoShows + s.discosHeld + s.discoNoShows + s.closes + s.scored > 0
}

/** A monthly goal set in Sales for this person, on a key that counts for their role (month view only). */
const hasGoal = (m) => !!m.goal && keysOf(m.role).some((k) => m.goal[k])

const GOAL_NOUN = { closes: 'chiusure', demos: 'demo', discos: 'disco', apptsSet: 'fissati', apptsShown: 'presentati', calls: 'chiamate', revenue: '€ firmati' }

/** The goal a person is furthest behind on, in the month view: { level, text } or null. */
function paceFlag(m, pace) {
  if (!m.goal || !m.actual) return null
  let worst = null
  for (const key of keysOf(m.role)) {
    const goal = m.goal[key]
    if (!goal) continue
    const r = { key, goal, ...levelOf(m.actual[key] ?? 0, goal * pace) }
    if (!worst || r.ratio < worst.ratio) worst = r
  }
  if (!worst || worst.level === 'ok') return null
  const text = `${LEVEL_NAME[worst.level]}: ${m.actual[worst.key] ?? 0} su ${worst.goal} ${GOAL_NOUN[worst.key]}`
  return { level: worst.level === 'ahead' ? 'good' : worst.level, text }
}

/** The one flag of a person (see FLAGS), or null. */
export function flagOf(m, team, today) {
  const flags = []
  const avg = avgScore(m)
  const teamAvg = team.totals ? avgScore(team.totals) : null
  const rate = closeRate(m)
  const teamRate = team.totals ? closeRate(team.totals) : null
  if (avg !== null && m.scored >= FLAGS.MIN_SCORED) {
    if (avg < FLAGS.LOW_SCORE) flags.push({ level: 'bad', text: `Voto basso: ${avg}/100` })
    else if (teamAvg !== null && avg <= teamAvg - FLAGS.SCORE_GAP) flags.push({ level: 'warn', text: `Voto sotto la squadra: ${avg} contro ${teamAvg}` })
  }
  if (rate !== null && m.demosHeld >= FLAGS.MIN_DEMOS) {
    if (m.demosWon === 0) flags.push({ level: today > team.period.to ? 'bad' : 'warn', text: `Nessuna demo vinta su ${m.demosHeld}` })
    else if (teamRate && rate < teamRate * FLAGS.CLOSE_SHARE) flags.push({ level: 'warn', text: `Chiude poco: ${Math.round(rate * 100)}% contro ${Math.round(teamRate * 100)}%` })
  }
  if (team.period.kind === 'month') {
    const p = paceFlag(m, periodPace(team.period, today).pace)
    if (p) flags.push(p)
  }
  flags.sort((a, b) => FLAG_ORDER[a.level] - FLAG_ORDER[b.level])
  return flags[0] ?? null
}

/**
 * The team view: people with activity in the period (flagged first, then by average score from
 * the lowest), and the ones without, folded.
 */
export function teamView(team, today) {
  const rows = []
  const idle = []
  for (const m of team.members) {
    // Someone with a goal and nothing done is the one most behind: never folded away.
    if (!hasActivity(m) && !(team.period.kind === 'month' && hasGoal(m))) {
      idle.push({ userId: m.userId, name: m.name, role: m.role })
      continue
    }
    rows.push({ ...m, avg: avgScore(m), rate: closeRate(m), show: showUpOf(m), flag: flagOf(m, team, today) })
  }
  const rank = (r) => (r.flag ? FLAG_ORDER[r.flag.level] : 1.5)
  rows.sort((a, b) => rank(a) - rank(b) || (a.avg ?? 101) - (b.avg ?? 101) || a.name.localeCompare(b.name, 'it'))
  idle.sort((a, b) => a.name.localeCompare(b.name, 'it'))
  return { rows, idle, squad: team.totals ? squadNumbers(team.totals) : null }
}

/**
 * The team's row of the table, the same columns as a person's: show-up is the demos' (the whole
 * team), and a note says how many calls the average score stands on.
 */
export function squadNumbers(t) {
  const avg = avgScore(t)
  return {
    apptsSet: t.apptsSet,
    demosHeld: t.demosHeld,
    closes: t.closes,
    show: pct(t.demosHeld, t.demosHeld + t.demoNoShows),
    rate: closeRate(t),
    avg,
    note: avg === null ? 'nessuna call valutata' : t.scored === 1 ? 'su 1 call valutata' : `su ${t.scored} call valutate`
  }
}

/** The table's columns: short header, what it means (the header's tooltip), and the cell text. */
export const TEAM_COLUMNS = [
  { key: 'apptsSet', head: 'Fiss', title: 'Appuntamenti fissati' },
  { key: 'demosHeld', head: 'Demo', title: 'Demo fatte' },
  { key: 'closes', head: 'Chiu', title: 'Chiusure, rinnovi compresi' },
  { key: 'show', head: 'Show', title: 'Show-up: discovery per i setter, demo per gli altri e per la squadra' },
  { key: 'rate', head: '%Chiu', title: 'Percentuale di chiusura: demo vinte su demo fatte' },
  { key: 'avg', head: 'Voto', title: 'Media della valutazione Fathom delle call di vendita, su 100' }
]

/** A cell as text: percentages with %, an empty value as null (the panel shows a muted dash). */
export function cellText(key, row) {
  const v = row[key]
  if (v === null || v === undefined) return null
  if (key === 'show') return `${v}%`
  if (key === 'rate') return `${Math.round(v * 100)}%`
  return String(v)
}

/** The team's totals against the monthly targets set in Sales (month view). */
export function squadRow(team, today) {
  if (team.period.kind !== 'month' || !team.totals || !team.targets) return null
  const pace = periodPace(team.period, today).pace
  let worst = null
  const parts = []
  for (const [key, done, goal] of [
    ['closes', team.totals.closes, team.targets.closes],
    ['apptsSet', team.totals.apptsSet, team.targets.apptsSet]
  ]) {
    if (!goal) continue
    parts.push(`${done} su ${goal} ${GOAL_NOUN[key]}`)
    const r = levelOf(done, goal * pace)
    if (!worst || r.ratio < worst.ratio) worst = r
  }
  if (!worst) return null
  return { level: worst.level, pill: LEVEL_NAME[worst.level], text: `Obiettivo del mese: ${parts.join(' · ')}` }
}

/** The colour of an average score in the team table: red under LOW_SCORE (the same line as the flag), orange under 70. */
export function teamScoreClass(avg) {
  return avg < FLAGS.LOW_SCORE ? 'low' : avg < 70 ? 'mid' : 'good'
}

export const ROLE_NAME = { SETTER: 'setter', CLOSER: 'closer', FULL_STACK: 'full stack' }

// ---------- money ----------

/** "€ 8.150", "-€ 1.200": whole euros, Italian thousands. */
export function euro(n) {
  if (n === null || n === undefined || !Number.isFinite(n)) return '€ 0'
  const whole = Math.round(Math.abs(n))
  const digits = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  // A no-break space: the sign and the number never land on two lines.
  return `${n < 0 && whole !== 0 ? '-' : ''}€\u00a0${digits}`
}

const has = (v) => typeof v === 'number' && Number.isFinite(v)

/**
 * The money tiles of a month or of all months, in this order, only for the numbers Sales sent:
 * Incassato nel mese, MRR incassato, Firmato, Rinnovi, Da incassare, Fatturato a fine mese.
 * Each: { key, label, value, sub, big, tone }. Over all months "Incassato nel mese" becomes
 * "Incassato" and "Fatturato a fine mese" is left out (it is a month's number).
 */
export function moneyTiles(m) {
  if (!m) return []
  const total = m.view === 'totale'
  const tiles = []
  if (!total && has(m.entratoNelMese))
    tiles.push({ key: 'entrato', label: 'Incassato nel mese', value: euro(m.entratoNelMese), sub: has(m.recuperato) && m.recuperato > 0 ? `di cui ${euro(m.recuperato)} dai mesi prima` : null, big: true, tone: 'good' })
  else if (has(m.incassato)) tiles.push({ key: 'incassato', label: total ? 'Incassato' : 'Incassato nel mese', value: euro(m.incassato), sub: total ? 'tutte le rate pagate' : null, big: true, tone: 'good' })
  if (m.mrr) tiles.push({ key: 'mrr', label: 'MRR incassato', value: euro(m.mrr.incassato), sub: `da incassare ${euro(m.mrr.daIncassare)}` })
  if (has(m.firmato))
    tiles.push({ key: 'firmato', label: 'Firmato', value: euro(m.firmato), sub: has(m.firmatiCount) ? plural(m.firmatiCount, 'contratto', 'contratti') : null })
  if (m.rinnovi) tiles.push({ key: 'rinnovi', label: 'Rinnovi', value: euro(m.rinnovi.value), sub: m.rinnovi.count ? `${plural(m.rinnovi.count, 'rinnovo firmato', 'rinnovi firmati')}` : 'nessun rinnovo firmato' })
  if (has(m.daIncassare)) tiles.push({ key: 'daIncassare', label: 'Da incassare', value: euro(m.daIncassare), sub: total ? 'rate di tutti i mesi non pagate' : 'rate del mese non pagate' })
  if (!total && has(m.fatturato))
    tiles.push({ key: 'fatturato', label: 'Fatturato a fine mese', value: euro(m.fatturato), sub: has(m.incassato) && has(m.daIncassare) ? `rate del mese: ${euro(m.incassato)} pagate più ${euro(m.daIncassare)} da pagare` : 'rate del mese, pagate o no' })
  // Two small tiles per row (the grid fills holes): an odd one out takes the whole row.
  const all = tiles.map((t) => ({ sub: null, big: false, tone: null, ...t }))
  const small = all.filter((t) => !t.big)
  if (small.length % 2) small[small.length - 1].big = true
  return all
}

// ---------- the cash chart ----------

export const CHART_MONTHS = 6
export const SERIES = [
  { key: 'collected', label: 'Totale incassato' },
  { key: 'scheduled', label: 'Da incassare' },
  { key: 'acquisition', label: 'Costo acquisizione' },
  { key: 'software', label: 'Software' },
  { key: 'netto', label: 'Netto' }
]

/** The months of the chart: the 6 ending at `end` (YYYY-MM); a month Sales did not send is all zero. */
export function cashWindow(months, end, n = CHART_MONTHS) {
  const by = new Map((months || []).map((m) => [m.month, m]))
  const out = []
  for (let i = n - 1; i >= 0; i--) {
    const month = shiftMonth(end, -i)
    out.push(by.get(month) ?? { month, collected: 0, scheduled: 0, acquisition: 0, software: 0, netto: 0 })
  }
  return out
}

/** The smallest round step (1, 2, 2,5 or 5 times a power of ten) that spans min..max in `lines` steps or fewer. */
export function niceStep(min, max, lines = 7) {
  const range = max - min
  if (!(range > 0)) return 1000
  let pow = 10 ** Math.floor(Math.log10(range / lines))
  for (;;) {
    for (const f of [1, 2, 2.5, 5]) {
      const step = f * pow
      if (Math.ceil(max / step) - Math.floor(min / step) <= lines) return step
    }
    pow *= 10
  }
}

/** The value axis: from the lowest (0, or a negative netto) to the tallest bar, on round steps. */
export function chartScale(rows) {
  let max = 0
  let min = 0
  for (const r of rows) {
    max = Math.max(max, r.collected + r.scheduled, r.acquisition, r.software, r.netto)
    min = Math.min(min, r.netto, r.acquisition, r.software)
  }
  const step = niceStep(min, max)
  const top = Math.max(step, Math.ceil(max / step) * step)
  const bottom = Math.floor(min / step) * step
  const ticks = []
  for (let v = bottom; v <= top + step / 2; v += step) ticks.push(Math.round(v))
  return { top, bottom, ticks }
}

/**
 * The chart's layout at a real width in pixels: the text keeps its size, the columns, bars and
 * gaps grow with the width, and the height grows a little with it (220 to 300).
 */
export function chartGeometry(W, n = CHART_MONTHS) {
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
  const left = 40
  const right = 6
  const H = Math.round(clamp(220 + (W - 360) * 0.08, 220, 300))
  const groupW = (W - left - right) / n
  const gap = clamp(groupW * 0.03, 1, 4)
  // At least 4px wide, but never wider than the column has room for.
  const barW = Math.min(clamp((groupW * 0.72 - 3 * gap) / 4, 4, 36), (groupW * 0.9 - 3 * gap) / 4)
  return { H, left, right, plotTop: 10, plotBottom: H - 24, groupW, barW, gap }
}

/** Axis labels: "0", "500", "12k", "1,5k", "-2k". */
export function shortEuro(v) {
  const a = Math.abs(v)
  const sign = v < 0 ? '-' : ''
  if (a < 1000) return sign + a
  const k = a / 1000
  return sign + (Number.isInteger(k) ? String(k) : k.toFixed(1).replace('.', ',')) + 'k'
}

/** "dic", or "dic 26" on a January or the first month, so the year can be told. */
export function monthTick(ym, i) {
  const [y, m] = ym.split('-').map(Number)
  return i === 0 || m === 1 ? `${MONTHS_SHORT[m - 1]} ${String(y).slice(2)}` : MONTHS_SHORT[m - 1]
}

// ---------- the lead ----------

/** "CALDO" -> pill colour; anything else is shown as it came. */
export function tempClass(t) {
  const v = String(t || '').toUpperCase()
  return v === 'CALDO' ? 'hot' : v === 'TIEPIDO' ? 'warm' : v === 'FREDDO' ? 'cold' : ''
}

/** Score pill colour, as Sales colours it: 70 and up good, 45 and up middling, below poor. */
export function scoreClass(score) {
  return score >= 70 ? 'good' : score >= 45 ? 'mid' : 'low'
}

/** "Discovery del 24 nov alle 10:00 · si è tenuta" */
export function previousLine(prev, now = Date.now()) {
  if (!prev) return null
  const type = TYPE_NAME[prev.type] ?? (prev.type ? prev.type.charAt(0) + prev.type.slice(1).toLowerCase() : 'Call')
  return `${type} del ${shortDateTime(prev.at, now).replace(', ', ' alle ')} · ${prev.noShow ? 'il lead non si è presentato' : 'si è tenuta'}`
}

export const NOTE_KIND = { setter: 'Note del setter', call: 'Note della call', note: 'Note', crm: 'Nota CRM' }
