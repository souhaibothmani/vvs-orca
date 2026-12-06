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

// ---------- the team ----------

/**
 * Where a person stands against their goal for the month, at today's date:
 *   expected = goal × pace (pace = day of the month / days in the month)
 *   ratio    = done / expected
 * ratio < BEHIND -> Sotto ritmo, < SLOW -> Lenta, <= AHEAD -> In linea, above -> Avanti.
 * While the expected number is still under 1 (the first days of a month) nobody is "Sotto
 * ritmo": at worst "Lenta", one call can still change it.
 */
export const THRESHOLDS = { BEHIND: 0.6, SLOW: 0.9, AHEAD: 1.15 }
export const LEVEL_NAME = { bad: 'Sotto ritmo', warn: 'Lenta', ok: 'In linea', ahead: 'Avanti' }
const LEVEL_ORDER = { bad: 0, warn: 1, ok: 2, ahead: 3 }

/** The pace of a month at a day: { day, days, pace }; a past month is 1, a future one 0. */
export function paceOf(ym, today) {
  const days = daysInMonth(ym)
  const now = monthOf(today)
  if (ym < now) return { day: days, days, pace: 1 }
  if (ym > now) return { day: 0, days, pace: 0 }
  const day = Number(today.slice(8, 10))
  return { day, days, pace: day / days }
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

/** Which goals count for a role, in the order they are told (the first is the main one). */
export function keysOf(role) {
  if (role === 'SETTER') return SETTER_KEYS
  if (role === 'CLOSER') return CLOSER_KEYS
  return [...CLOSER_KEYS, ...SETTER_KEYS]
}

const pct = (part, all) => (all > 0 ? Math.round((part / all) * 100) : null)

/** Show-up: of the demos (closers) or discoveries (setters) due, how many happened. */
export function showUp(member, key) {
  const closer = CLOSER_KEYS.includes(key)
  return closer ? pct(member.demosHeld, member.demosHeld + member.demoNoShows) : pct(member.discosHeld, member.discosHeld + member.discoNoShows)
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`
const NOUN = {
  closes: ['chiusura', 'chiusure'],
  demos: ['demo fatta', 'demo fatte'],
  discos: ['disco fatta', 'disco fatte'],
  apptsSet: ['appuntamento', 'appuntamenti'],
  apptsShown: ['presentato', 'presentati'],
  calls: ['chiamata', 'chiamate']
}

export function amount(key, n) {
  return key === 'revenue' ? euro(n) + ' firmati' : plural(n, ...NOUN[key])
}

/** The one line under a name: what was done, against what, and the show-up when it is known. */
export function whyLine(member, key, goal, expected) {
  const a = member.actual[key] ?? 0
  const parts = []
  const show = showUp(member, key)
  if (key === 'closes') {
    parts.push(`${plural(a, 'chiusura', 'chiusure')} su ${member.actual.demos ?? 0} demo`, `obiettivo ${goal}`)
  } else if (goal !== null) {
    parts.push(`${amount(key, a)} su ${key === 'revenue' ? euro(goal) : goal}`)
    const need = Math.ceil(expected)
    if (a < need) parts.push(`servono ${key === 'revenue' ? euro(need) : need} a questa data`)
    else if (a > need && key !== 'revenue') parts.push(`${a - need} in più del ritmo`)
  } else {
    parts.push(amount(key, a))
  }
  if (show !== null) parts.push(`show-up ${show}%`)
  return parts.join(' · ')
}

/**
 * One row per person with a goal: the goal they are furthest behind on decides the pill and the
 * line. Worst first. People with no goal for the month come after, without a pill.
 */
export function teamRows(team, today) {
  const pace = paceOf(team.month, today)
  const rows = []
  const noGoal = []
  for (const m of team.members) {
    const keys = keysOf(m.role)
    let worst = null
    for (const key of keys) {
      const goal = m.goal[key]
      if (!goal) continue
      const expected = goal * pace.pace
      const { ratio, level } = levelOf(m.actual[key] ?? 0, expected)
      if (!worst || ratio < worst.ratio) worst = { key, goal, expected, ratio, level }
    }
    if (!worst) {
      const key = m.role === 'SETTER' ? 'apptsSet' : 'closes'
      const other = m.role === 'FULL_STACK' ? ` · ${amount('apptsSet', m.actual.apptsSet ?? 0)}` : ''
      const why = key === 'closes' ? `${plural(m.actual.closes ?? 0, 'chiusura', 'chiusure')} su ${m.actual.demos ?? 0} demo${other}` : amount(key, m.actual[key] ?? 0)
      const show = showUp(m, key)
      noGoal.push({ userId: m.userId, name: m.name, role: m.role, why: show === null ? why : `${why} · show-up ${show}%`, activity: (m.actual.closes ?? 0) * 10 + (m.actual.demos ?? 0) + (m.actual.apptsSet ?? 0) })
      continue
    }
    const done = m.actual[worst.key] ?? 0
    rows.push({
      userId: m.userId,
      name: m.name,
      role: m.role,
      key: worst.key,
      level: worst.level,
      pill: LEVEL_NAME[worst.level],
      ratio: worst.ratio,
      why: whyLine(m, worst.key, worst.goal, worst.expected),
      fill: Math.min(1, done / worst.goal),
      marker: pace.pace
    })
  }
  rows.sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level] || a.ratio - b.ratio || a.name.localeCompare(b.name, 'it'))
  noGoal.sort((a, b) => a.activity - b.activity || a.name.localeCompare(b.name, 'it'))
  return { pace, rows, noGoal }
}

/** The whole team against the targets set in Sales: closes and appointments set. */
export function squadRow(team, today) {
  if (!team.totals || !team.targets) return null
  const pace = paceOf(team.month, today)
  const parts = []
  let worst = null
  for (const [key, done, goal] of [
    ['closes', team.totals.closes, team.targets.closes],
    ['apptsSet', team.totals.apptsSet, team.targets.apptsSet]
  ]) {
    if (!goal) continue
    const r = { key, done, goal, ...levelOf(done, goal * pace.pace) }
    parts.push(`${amount(key, done)} su ${goal}`)
    if (!worst || r.ratio < worst.ratio) worst = r
  }
  if (!worst) return null
  return { level: worst.level, pill: LEVEL_NAME[worst.level], why: parts.join(' · '), fill: Math.min(1, worst.done / worst.goal), marker: pace.pace }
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
 * The money tiles of a month or of all months, only for the numbers Sales sent:
 * { key, label, value, sub, big, tone }. `tone`: good (money in), bad (below zero), or none.
 */
export function moneyTiles(m) {
  if (!m) return []
  const total = m.view === 'totale'
  const tiles = []
  if (has(m.firmato))
    tiles.push({ key: 'firmato', label: 'Firmato', value: euro(m.firmato), sub: has(m.firmatiCount) ? plural(m.firmatiCount, 'contratto', 'contratti') : null })
  if (m.rinnovi) tiles.push({ key: 'rinnovi', label: 'Rinnovi', value: euro(m.rinnovi.value), sub: m.rinnovi.count ? `${plural(m.rinnovi.count, 'rinnovo firmato', 'rinnovi firmati')}` : 'nessun rinnovo firmato' })
  if (has(m.daIncassare))
    tiles.push({ key: 'daIncassare', label: 'Da incassare', value: euro(m.daIncassare), sub: has(m.fatturato) ? `${total ? 'rate di tutti i mesi' : 'rate del mese'} ${euro(m.fatturato)}` : null })
  if (!total && has(m.entratoNelMese))
    tiles.push({ key: 'entrato', label: 'Incassato nel mese', value: euro(m.entratoNelMese), sub: has(m.recuperato) && m.recuperato > 0 ? `di cui ${euro(m.recuperato)} dai mesi prima` : has(m.incassato) ? `rate del mese pagate ${euro(m.incassato)}` : null, big: true, tone: 'good' })
  else if (has(m.incassato)) tiles.push({ key: 'incassato', label: total ? 'Incassato' : 'Incassato nel mese', value: euro(m.incassato), sub: total ? 'tutte le rate pagate' : null, big: true, tone: 'good' })
  if (m.mrr) tiles.push({ key: 'mrr', label: 'MRR incassato', value: euro(m.mrr.incassato), sub: `da incassare ${euro(m.mrr.daIncassare)}` })
  if (has(m.netto)) {
    let sub = null
    if (has(m.quoteSoci)) {
      const margin = m.netto - m.quoteSoci
      const p = has(m.incassato) && m.incassato > 0 ? Math.round((margin / m.incassato) * 100) : null
      sub = `margine ${euro(margin)}${p === null ? '' : ` · ${p}%`}`
    }
    tiles.push({ key: 'netto', label: 'Netto', value: euro(m.netto), sub, tone: m.netto < 0 ? 'bad' : null })
  }
  if (m.cassa && has(m.cassa.residuoOggi))
    tiles.push({
      key: 'cassa',
      label: 'Residuo in cassa oggi',
      value: euro(m.cassa.residuoOggi),
      sub: has(m.cassa.residuoAPagamentiFatti) ? `a pagamenti fatti ${euro(m.cassa.residuoAPagamentiFatti)}` : null,
      big: true,
      tone: m.cassa.residuoOggi < 0 ? 'bad' : null
    })
  // Two small tiles per row (the grid fills holes): an odd one out takes the whole row.
  const all = tiles.map((t) => ({ sub: null, big: false, tone: null, ...t }))
  const small = all.filter((t) => !t.big)
  if (small.length % 2) small[small.length - 1].big = true
  return all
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
