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
 * Who is behind, against the team (no targets needed), only from the table's columns. One flag per
 * person, the worst:
 *   - average call score under LOW_SCORE, with at least MIN_SCORED scored calls: red "Voto basso".
 *   - average score SCORE_GAP or more under the team's, with at least MIN_SCORED scored calls:
 *     orange.
 *   - no close with at least MIN_DEMOS demos held: "0 chiusure su N demo svolte", orange; red only
 *     for a month that is over (closes count on the day they are won: a demo of the last days of a
 *     week often closes the week after).
 *   - setters and full stack only (a closer's calls are callbacks): at least MIN_CALLS calls and
 *     no discovery booked: "Nessuna disco fissata su N call", red once the period is over, orange
 *     while it runs.
 *   - setters and full stack only: at least MIN_CALLS calls and booking under BOOK_SHARE of the
 *     team's rate (booked / calls, over the setters and full stack with at least MIN_CALLS calls):
 *     orange "Fissa poco".
 *   - month view with a goal on a column: the pace against it (THRESHOLDS).
 * Fewer calls, demos or scored calls than the minimum: no flag, the numbers say too little.
 */
export const FLAGS = { MIN_SCORED: 3, LOW_SCORE: 60, SCORE_GAP: 10, MIN_DEMOS: 4, MIN_CALLS: 30, BOOK_SHARE: 0.5 }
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

/** A monthly goal (as Sales names it) and the column that answers it. */
// A "chiusure" goal in Sales counts new deals only: renewals are left out of its pace.
const GOAL_COLUMN = { calls: 'calls', apptsSet: 'apptsSet', discos: 'discosRun', demos: 'demosRun', closes: 'closesNew' }
const SETTER_KEYS = ['apptsSet', 'calls']
const CLOSER_KEYS = ['closes', 'demos', 'discos']

/** Which goals count for a role. */
export function keysOf(role) {
  if (role === 'SETTER') return SETTER_KEYS
  if (role === 'CLOSER') return CLOSER_KEYS
  return [...CLOSER_KEYS, ...SETTER_KEYS]
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

/** Average Fathom score /100, or null with no scored call. */
export const avgScore = (s) => (s.scored > 0 ? Math.round(s.scoreSum / s.scored) : null)

const ZERO = { calls: 0, apptsSet: 0, discosRun: 0, demosRun: 0, closes: 0, scored: 0, scoreSum: 0 }

export function hasActivity(s) {
  return Object.keys(ZERO).some((k) => (s[k] ?? 0) > 0)
}

/** A monthly goal set in Sales for this person, on a key that counts for their role (month view only). */
const hasGoal = (m) => !!m.goal && keysOf(m.role).some((k) => m.goal[k])

const GOAL_NOUN = { closes: 'chiusure', demos: 'demo svolte', discos: 'disco svolte', apptsSet: 'disco fissate', calls: 'chiamate' }

/** The goal a person is furthest behind on, in the month view: { level, text } or null. */
function paceFlag(m, pace) {
  if (!m.goal) return null
  let worst = null
  for (const key of keysOf(m.role)) {
    const goal = m.goal[key]
    if (!goal) continue
    const done = m[GOAL_COLUMN[key]]
    // No calendar: discoveries and demos are unknown, not zero.
    if (done === null || done === undefined) continue
    const r = { key, goal, done, ...levelOf(done, goal * pace) }
    if (!worst || r.ratio < worst.ratio) worst = r
  }
  if (!worst || worst.level === 'ok') return null
  const text = `${LEVEL_NAME[worst.level]}: ${worst.done} su ${worst.goal} ${GOAL_NOUN[worst.key]}`
  return { level: worst.level === 'ahead' ? 'good' : worst.level, text }
}

/** The team's booking rate: discoveries booked per call, over the people who called enough. */
/** "7%", or "2,5%" under 10%. */
const pct1 = (v) => (v * 100 < 10 ? `${(Math.round(v * 1000) / 10).toString().replace('.', ',')}%` : `${Math.round(v * 100)}%`)

const SETS = (m) => m.role === 'SETTER' || m.role === 'FULL_STACK'

export function bookingRate(members) {
  let calls = 0
  let booked = 0
  for (const m of members)
    if (SETS(m) && m.calls >= FLAGS.MIN_CALLS) {
      calls += m.calls
      booked += m.apptsSet
    }
  return calls > 0 ? booked / calls : null
}

/** The one flag of a person (see FLAGS), or null. */
export function flagOf(m, team, today) {
  const flags = []
  const over = today > team.period.to
  const avg = avgScore(m)
  const teamAvg = team.totals ? avgScore(team.totals) : null
  if (avg !== null && m.scored >= FLAGS.MIN_SCORED) {
    if (avg < FLAGS.LOW_SCORE) flags.push({ level: 'bad', text: `Voto basso: ${avg}/100` })
    else if (teamAvg !== null && avg <= teamAvg - FLAGS.SCORE_GAP) flags.push({ level: 'warn', text: `Voto sotto la squadra: ${avg} contro ${teamAvg}` })
  }
  if (m.demosRun !== null && m.demosRun >= FLAGS.MIN_DEMOS && m.closes === 0)
    flags.push({ level: over && team.period.kind === 'month' ? 'bad' : 'warn', text: `0 chiusure su ${m.demosRun} demo svolte` })
  if (SETS(m) && m.calls >= FLAGS.MIN_CALLS) {
    const rate = bookingRate(team.members)
    if (m.apptsSet === 0) flags.push({ level: over ? 'bad' : 'warn', text: `Nessuna disco fissata su ${m.calls} call` })
    else if (rate && m.apptsSet / m.calls < rate * FLAGS.BOOK_SHARE)
      flags.push({ level: 'warn', text: `Fissa poco: ${pct1(m.apptsSet / m.calls)} delle call, squadra ${pct1(rate)}` })
  }
  if (team.period.kind === 'month') {
    const p = paceFlag(m, periodPace(team.period, today).pace)
    if (p) flags.push(p)
  }
  flags.sort((a, b) => FLAG_ORDER[a.level] - FLAG_ORDER[b.level])
  return flags[0] ?? null
}

/**
 * The team view: people with activity in the period, the most active first (the sum of the
 * columns, then the scored calls), and the ones without, folded. sortRows orders them otherwise.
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
    rows.push({ ...m, avg: avgScore(m), flag: flagOf(m, team, today) })
  }
  rows.sort(byActivity)
  idle.sort((a, b) => a.name.localeCompare(b.name, 'it'))
  return { rows, idle, squad: team.totals ? squadNumbers(team.totals, team.autoBooked ?? 0) : null }
}

/**
 * The Squadra row: the sum of the rows in the same columns, with how many calls the score stands
 * on, and the discoveries booked straight from the ads (in no row).
 */
export function squadNumbers(t, autoBooked = 0) {
  const avg = avgScore(t)
  const notes = [avg === null ? 'nessuna call valutata' : t.scored === 1 ? '1 call valutata' : `${t.scored} call valutate`]
  if (autoBooked > 0) notes.push(autoBooked === 1 ? '1 fissata dagli annunci' : `${autoBooked} fissate dagli annunci`)
  return { ...t, avg, note: notes.join(' · ') }
}

/** The table's columns: short header, full name and one sentence of what is counted and from where. */
export const TEAM_COLUMNS = [
  { key: 'calls', head: 'Call', title: 'Chiamate setting', help: 'Lead chiamati dalla piattaforma con Chiama (uno al giorno per lead), più le chiamate in uscita da GHL.' },
  { key: 'apptsSet', head: 'Fiss', title: 'Disco fissate', help: 'Discovery prenotate dalla persona, contate nel giorno in cui le ha prenotate.' },
  { key: 'discosRun', head: 'Disco', title: 'Disco svolte', help: 'Discovery che si sono tenute nel periodo (non buche), per chi le ha condotte, dal calendario di Sales.' },
  { key: 'demosRun', head: 'Demo', title: 'Demo svolte', help: 'Demo che si sono tenute nel periodo (non buche), per chi le ha condotte, dal calendario di Sales.' },
  { key: 'closes', head: 'Chiu', title: 'Chiusure', help: 'Trattative vinte nel periodo, contate nel giorno della firma, rinnovi compresi.' },
  { key: 'avg', head: 'Voto', title: 'Voto medio', help: 'Media delle valutazioni Fathom delle call di vendita registrate dalla persona, su 100.' }
]

/** The help of the name column (it sorts by name). */
export const NAME_HELP = { title: 'Nome', help: 'Venditori attivi del team. Senza attività nel periodo: in fondo, piegati.' }

/** "questa settimana", "questo mese", "nella settimana dal 23 al 29 nov", "a novembre 2026". */
export function periodPhrase(period, today) {
  const now = today >= period.from && today <= period.to
  if (period.kind === 'week') return now ? 'questa settimana' : `nella settimana ${periodLabel(period)}`
  const month = monthLabel(period.from.slice(0, 7))
  // "ad aprile", "a dicembre".
  return now ? 'questo mese' : `${/^[aeiou]/.test(month) ? 'ad' : 'a'} ${month}`
}

const CELL_NOUN = {
  calls: ['chiamata setting', 'chiamate setting'],
  apptsSet: ['disco fissata', 'disco fissate'],
  discosRun: ['disco svolta', 'disco svolte'],
  demosRun: ['demo svolta', 'demo svolte'],
  closes: ['chiusura', 'chiusure']
}

/** What a number cell says, in words: "Elena Russo · 5 demo svolte questa settimana". */
export function cellPhrase(key, row, phrase) {
  const who = row.name
  if (key === 'avg') return row.avg === null ? `${who} · nessuna call valutata ${phrase}` : `${who} · voto medio ${row.avg} su ${row.scored === 1 ? '1 call' : `${row.scored} call`} ${phrase}`
  const v = row[key]
  if (v === null || v === undefined) return `${who} · ${CELL_NOUN[key][1]}: dato non disponibile`
  return `${who} · ${plural(v, ...CELL_NOUN[key])} ${phrase}`
}

const activity = (r) => ['calls', 'apptsSet', 'discosRun', 'demosRun', 'closes'].reduce((n, k) => n + (r[k] ?? 0), 0)
const byActivity = (a, b) => activity(b) - activity(a) || b.scored - a.scored || a.name.localeCompare(b.name, 'it')

/**
 * The rows in a chosen order: { key, dir } with key 'name' or a column key, dir 'desc' or 'asc'.
 * An empty value (a dash) always goes last; ties keep the most active first. Null sort: activity.
 */
export function sortRows(rows, sort) {
  const out = [...rows]
  if (!sort || !sort.key) return out.sort(byActivity)
  const sign = sort.dir === 'asc' ? 1 : -1
  if (sort.key === 'name') return out.sort((a, b) => sign * a.name.localeCompare(b.name, 'it'))
  return out.sort((a, b) => {
    const x = a[sort.key]
    const y = b[sort.key]
    if (x === null || x === undefined) return y === null || y === undefined ? byActivity(a, b) : 1
    if (y === null || y === undefined) return -1
    return sign * (x - y) || byActivity(a, b)
  })
}

/** The next sort after a click on a header: numbers start high, names start at A; the same header turns it round. */
export function nextSort(sort, key) {
  const first = key === 'name' ? 'asc' : 'desc'
  if (!sort || sort.key !== key) return { key, dir: first }
  return { key, dir: sort.dir === 'desc' ? 'asc' : 'desc' }
}

/** A cell as text; an empty value as null (the panel shows a muted dash). */
export function cellText(key, row) {
  const v = row[key]
  return v === null || v === undefined ? null : String(v)
}

/** The team's totals against the monthly targets set in Sales (month view). */
export function squadRow(team, today) {
  if (team.period.kind !== 'month' || !team.totals || !team.targets) return null
  const pace = periodPace(team.period, today).pace
  let worst = null
  const parts = []
  for (const [key, done, goal] of [
    // As each person's goal: new deals only, renewals left out.
    ['closes', team.members.reduce((n, m) => n + (m.closesNew ?? m.closes), 0), team.targets.closes],
    ['apptsSet', team.totals.apptsSet + (team.autoBooked ?? 0), team.targets.apptsSet]
  ]) {
    if (!goal) continue
    parts.push(`${done} su ${goal} ${key === 'apptsSet' ? 'fissate' : GOAL_NOUN[key]}`)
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
