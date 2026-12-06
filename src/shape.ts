// From what the Sales API answers to what the panel shows: only the fields it draws, so the
// worker never hands the panel (or its storage) more personal data than the screen needs.
// Pure functions, tested in test/shape.test.mjs.
import type { Appointment, Call, Cash, CashMonth, CallType, Counts, Evaluation, Lead, Member, Money, Note, Period, PrevCall, Stats, Team, Today } from './protocol'

/** Sales works in Italian time: "today", the call times and the dates without an offset. */
export const ZONE = 'Europe/Rome'

const TYPES: CallType[] = ['DISCOVERY', 'DEMO', 'ONBOARDING', 'RENEWAL']

// ---------- time in Italy ----------

const PARTS = new Intl.DateTimeFormat('en-GB', {
  timeZone: ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23'
})

function parts(ms: number): Record<string, number> {
  const out: Record<string, number> = {}
  for (const p of PARTS.formatToParts(new Date(ms))) if (p.type !== 'literal') out[p.type] = Number(p.value)
  return out
}

const pad = (n: number) => String(n).padStart(2, '0')

/** YYYY-MM-DD of an instant, in Italy. */
export function romeDay(ms: number): string {
  const p = parts(ms)
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`
}

/** HH:MM of an instant, in Italy. */
export function romeTime(ms: number): string {
  const p = parts(ms)
  return `${pad(p.hour)}:${pad(p.minute)}`
}

/** Italy's offset from UTC at an instant, in ms (+1 h in winter, +2 h in summer). */
function offsetAt(ms: number): number {
  const p = parts(ms)
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000
}

/**
 * An instant from a date-time as Sales sends it: with an offset or a Z it is exact; without one
 * (a Java LocalDateTime such as "2026-12-06T09:00:00") it is Italian time. Null when unreadable.
 */
export function toMs(value: unknown): number | null {
  if (typeof value !== 'string' || !value) return null
  const m = /^(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d):(\d\d)(?::(\d\d)(?:\.\d+)?)?)?(Z|[+-]\d\d:?\d\d)?$/.exec(value.trim())
  if (!m) return null
  if (m[7]) {
    const ms = Date.parse(value.trim().replace(' ', 'T'))
    return Number.isNaN(ms) ? null : ms
  }
  const local = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0))
  // Two rounds: the first guess can sit on the other side of a clock change.
  let ms = local - offsetAt(local)
  ms = local - offsetAt(ms)
  return ms
}

/** An instant from a date-time stored in UTC without its offset (Fathom's meeting times). */
export function toMsUtc(value: unknown): number | null {
  if (typeof value !== 'string' || !value) return null
  const v = value.trim()
  return toMs(/(Z|[+-]\d\d:?\d\d)$/.test(v) || !v.includes('T') ? v : v + 'Z')
}

// ---------- small readers ----------

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() && Number.isFinite(Number(v)) ? Number(v) : null)
const int = (v: unknown): number => num(v) ?? 0
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])

/** Only Discovery, Demo, Onboarding and Renewal: INTERNAL (and anything unknown) is not a sales call. */
export function callType(v: unknown): CallType | null {
  const t = typeof v === 'string' ? v.toUpperCase() : ''
  return (TYPES as string[]).includes(t) ? (t as CallType) : null
}

// ---------- today ----------

function prevCall(v: unknown): PrevCall | null {
  const p = obj(v)
  const at = toMs(p.startAt)
  return at === null ? null : { at, type: str(p.type) ?? '', noShow: p.noShow === true }
}

/** GET /api/admin/kpi/calendar -> the sales calls, by start time. */
export function toCalls(raw: unknown): Call[] {
  const out: Call[] = []
  for (const item of arr(obj(raw).events)) {
    const e = obj(item)
    const type = callType(e.type)
    const start = toMs(e.startTime)
    if (!type || start === null) continue
    const end = toMs(e.endTime) ?? start + 30 * 60_000
    out.push({
      id: str(e.id) ?? `${start}-${out.length}`,
      type,
      start,
      end: Math.max(end, start),
      time: romeTime(start),
      leadName: str(e.leadName) ?? str(e.title) ?? 'Senza nome',
      closerName: str(e.closerName),
      setterName: str(e.setterName),
      calendarName: str(e.calendarName),
      meetingUrl: httpUrl(e.meetingUrl),
      contactId: str(e.contactId),
      dealId: num(e.dealId),
      source: str(e.source),
      noShow: e.noShow === true || String(e.status ?? '').toLowerCase() === 'noshow',
      previousCall: prevCall(e.previousCall),
      evaluation: null
    })
  }
  return out.sort((a, b) => a.start - b.start)
}

export function countCalls(calls: Call[]): Counts {
  const counts: Counts = { DISCOVERY: 0, DEMO: 0, ONBOARDING: 0, RENEWAL: 0 }
  for (const c of calls) counts[c.type]++
  return counts
}

export function toToday(raw: unknown, day: string, now: number, meetings: unknown = [], evaluationsError: string | null = null): Today {
  const calls = matchEvaluations(toCalls(raw), meetings)
  return { day, calls, counts: countCalls(calls), total: calls.length, evaluationsError, loadedAt: now }
}

/** A meeting link without its query, fragment, trailing slash and case: the same room compares equal. */
export function roomOf(url: unknown): string | null {
  const s = str(url)
  if (!s) return null
  return s.toLowerCase().replace(/[?#].*$/, '').replace(/\/+$/, '').replace(/^https?:\/\//, '')
}

/** How far a recording may start from its appointment and still be that call. */
export const MATCH_WINDOW_MS = 90 * 60_000

/**
 * The Fathom evaluation of each call, from the meetings of the day (one list for the whole day).
 * A scored meeting belongs to a call when it starts within 90 minutes of the call and has the
 * call's meeting link (the room) or is linked to the call's deal (a no-show: the deal only).
 * Pairs where both agree go first, then the nearest in time: each call takes the best meeting
 * left, so a lead with two recordings gets the one of this call, and a meeting goes to one call
 * only. A call with no recording, or only unscored ones, gets nothing.
 */
export function matchEvaluations(calls: Call[], meetings: unknown): Call[] {
  type M = { score: number; interesse: string | null; at: number; room: string | null; dealId: number | null }
  const list: M[] = []
  for (const raw of arr(meetings)) {
    const m = obj(raw)
    const score = num(m.score)
    const at = toMsUtc(m.scheduledStartTime)
    if (score === null || at === null) continue
    list.push({ score: Math.round(score), interesse: str(m.interesse)?.toUpperCase() ?? null, at, room: roomOf(m.meetingUrl), dealId: num(m.dealId) })
  }
  // Every (call, meeting) pair that fits, closest first: each takes the best one left.
  const pairs: { c: number; m: number; d: number; hits: number }[] = []
  calls.forEach((call, c) => {
    // A no-show was not held: only its own deal can claim a recording, never a shared room.
    const room = call.noShow ? null : roomOf(call.meetingUrl)
    list.forEach((m, i) => {
      const d = Math.abs(m.at - call.start)
      // A closer often uses one room for every call: the time has to be near either way.
      if (d > MATCH_WINDOW_MS) return
      const hits = Number(!!room && room === m.room) + Number(call.dealId !== null && call.dealId === m.dealId)
      if (hits) pairs.push({ c, m: i, d, hits })
    })
  })
  // Link and deal both beat one of them; then the nearest in time.
  pairs.sort((a, b) => b.hits - a.hits || a.d - b.d)
  const out = calls.map((c) => ({ ...c, evaluation: null as Call['evaluation'] }))
  const usedMeeting = new Set<number>()
  for (const p of pairs) {
    if (out[p.c].evaluation || usedMeeting.has(p.m)) continue
    usedMeeting.add(p.m)
    out[p.c].evaluation = { score: list[p.m].score, interesse: list[p.m].interesse }
  }
  return out
}

const TYPE_NAMES: Record<CallType, [string, string]> = {
  DISCOVERY: ['Discovery', 'Discovery'],
  DEMO: ['Demo', 'Demo'],
  ONBOARDING: ['Onboarding', 'Onboarding'],
  RENEWAL: ['Rinnovo', 'Rinnovi']
}

/** The status bar item: "7 call oggi", with the counts per type on hover. */
export function statusItem(today: Today | null): { id: string; text?: string; tooltip?: string; icon?: 'calendar'; visible: boolean } {
  if (!today) return { id: 'today', visible: false }
  const parts = TYPES.filter((t) => today.counts[t] > 0).map((t) => `${today.counts[t]} ${TYPE_NAMES[t][today.counts[t] === 1 ? 0 : 1]}`)
  const text = today.total === 0 ? 'Nessuna call oggi' : today.total === 1 ? '1 call oggi' : `${today.total} call oggi`
  return {
    id: 'today',
    text,
    icon: 'calendar',
    tooltip: parts.length ? `VVS oggi: ${parts.join(', ')}` : 'VVS: nessuna call di vendita oggi',
    visible: true
  }
}

// ---------- the lead ----------

/** Only http(s) links reach the panel (it opens them in the browser). */
export function httpUrl(v: unknown): string | null {
  const s = str(v)
  return s && /^https?:\/\/[^\s]+$/i.test(s) ? s : null
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'", nbsp: ' ' }

/** CRM notes come as HTML: the panel shows plain text. */
export function htmlToText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h\d)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#?\w+);/g, (m, name: string) => {
      if (ENTITIES[name]) return ENTITIES[name]
      if (!name.startsWith('#')) return m
      const code = name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : Number(name.slice(1))
      return Number.isInteger(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m
    })
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** Long notes are cut: the panel is a glance, the whole text is in Sales. */
const MAX_NOTE = 1500

const SETTER_FIELDS: [string, string][] = [
  ['ruolo', 'Ruolo in azienda'],
  ['situazione', 'Come lavora oggi'],
  ['fatturato', 'Fatturato'],
  ['team', 'Team'],
  ['clienti', 'Clienti'],
  ['altriKpi', 'Altri KPI'],
  ['dolore', 'Punto di dolore'],
  ['obiettivo', 'Obiettivo'],
  ['tentate', 'Soluzioni tentate'],
  ['consapevolezza', 'Consapevolezza (1-10)'],
  ['noteCloser', 'Note per il closer']
]

/** The setter's notes: a small form saved as JSON (v: 1), or older free text. */
export function setterNotesText(raw: string): string {
  try {
    const p = JSON.parse(raw) as Record<string, unknown>
    if (p && typeof p === 'object' && p.v === 1) {
      const lines: string[] = []
      if (p.decisionMaker === 'SI') lines.push('Decide lui: sì')
      else if (p.decisionMaker === 'NO') lines.push(str(p.chiDecide) ? `Decide lui: no, decide ${str(p.chiDecide)}` : 'Decide lui: no')
      for (const [k, label] of SETTER_FIELDS) if (p[k] !== undefined && p[k] !== null && String(p[k]).trim()) lines.push(`${label}: ${String(p[k]).trim()}`)
      return lines.join('\n')
    }
  } catch {}
  return raw.trim()
}

const cut = (s: string) => (s.length > MAX_NOTE ? s.slice(0, MAX_NOTE).trimEnd() + '…' : s)

function toEvaluation(v: unknown): Evaluation {
  const m = obj(v)
  const score = num(m.score)
  return {
    title: str(m.title),
    at: toMsUtc(m.scheduledStartTime),
    interesse: str(m.interesse)?.toUpperCase() ?? null,
    score: score === null ? null : Math.round(score),
    sintesi: str(m.sintesi) ? cut(str(m.sintesi) as string) : null,
    prossimoPasso: str(m.prossimoPasso),
    shareUrl: httpUrl(m.shareUrl)
  }
}

/**
 * GET /api/admin/kpi/calendar/lead/{contactId} (+ the Fathom meetings of its deal) -> the lead
 * sheet. The call transcript is never passed on: it is long, and the sheet does not show it.
 */
export function toLead(detail: unknown, meetings: unknown, input: { contactId: string | null; dealId: number | null }, now: number, evaluationsError: string | null = null): Lead {
  const d = obj(obj(detail).deal)
  const hasDeal = Object.keys(d).length > 0
  const notes: Note[] = []
  if (str(d.setterNotes)) notes.push({ kind: 'setter', author: str(d.setterName), at: null, text: cut(setterNotesText(d.setterNotes as string)) })
  if (str(d.transcriptNotes)) notes.push({ kind: 'call', author: null, at: null, text: cut(str(d.transcriptNotes) as string) })
  if (str(d.notes)) notes.push({ kind: 'note', author: null, at: null, text: cut(str(d.notes) as string) })
  for (const n of arr(obj(detail).ghlNotes).slice(0, 20)) {
    const m = obj(n)
    const text = str(m.body) ? htmlToText(m.body as string) : ''
    if (text) notes.push({ kind: 'crm', author: str(m.authorName), at: toMs(m.createdAt), text: cut(text) })
  }
  const appointments: Appointment[] = arr(obj(detail).appointments)
    .slice(0, 12)
    .map((a) => {
      const m = obj(a)
      return {
        type: str(m.type) ?? '',
        at: toMs(m.startAt),
        calendarName: str(m.calendarName),
        cancelled: m.cancelled === true,
        noShow: m.noShow === true,
        active: m.active === true
      }
    })
  const evaluations = arr(meetings).map(toEvaluation).sort((a, b) => (b.at ?? 0) - (a.at ?? 0))
  return {
    contactId: input.contactId,
    dealId: num(d.id) ?? input.dealId,
    name: str(d.leadName),
    phone: str(d.leadPhone),
    email: str(d.leadEmail),
    stage: str(d.stageName),
    source: str(d.source),
    setterName: str(d.setterName),
    closerName: str(d.closerName),
    apptAt: toMs(d.apptAt) ?? toMs(d.apptDate),
    demoAt: toMs(d.demoAt) ?? toMs(d.demoDate),
    contractSent: hasDeal ? d.contractSent === true : null,
    incubationDays: num(d.incubationDays),
    totalValue: num(d.totalValue),
    cashCollected: num(d.cashCollected),
    appointments,
    evaluations,
    evaluationsError,
    notes,
    loadedAt: now
  }
}

// ---------- periods ----------

const DAY_MS = 86_400_000
const dayNum = (day: string) => Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)) / DAY_MS
const numDay = (n: number) => new Date(n * DAY_MS).toISOString().slice(0, 10)

export function isDay(v: unknown): v is string {
  return typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && numDay(dayNum(v)) === v
}

export const addDays = (day: string, n: number) => numDay(dayNum(day) + n)

/** The week (Monday to Sunday) or the month that holds a day. */
export function periodOf(kind: 'week' | 'month', day: string): Period {
  if (kind === 'month') {
    const [y, m] = day.split('-').map(Number)
    return { kind, from: `${day.slice(0, 7)}-01`, to: numDay(Date.UTC(y, m, 0) / DAY_MS) }
  }
  const monday = dayNum(day) - ((new Date(dayNum(day) * DAY_MS).getUTCDay() + 6) % 7)
  return { kind, from: numDay(monday), to: numDay(monday + 6) }
}

// ---------- the team ----------

/** The monthly goals that have a column in the table (the others are not shown or judged). */
const GOAL_KEYS = ['calls', 'apptsSet', 'discos', 'demos', 'closes']


/**
 * A sales call held: started 5 hours ago or more and not a no-show. Sales marks a no-show 4 hours
 * after the start, in a job that runs every 30 minutes: before that, a missed call looks held.
 */
export const HELD_AFTER_MS = 5 * 60 * 60_000

/**
 * Discoveries and demos each person ran in the period and that took place, from the calendar of
 * the period (GET /api/admin/kpi/calendar?from&to): by the user assigned to the appointment.
 */
export function heldBy(calendar: unknown, period: Period, now: number): Map<number, { discos: number; demos: number }> {
  const out = new Map<number, { discos: number; demos: number }>()
  for (const raw of arr(obj(calendar).events)) {
    const e = obj(raw)
    const type = callType(e.type)
    const start = toMs(e.startTime)
    const who = num(e.closerId)
    if ((type !== 'DISCOVERY' && type !== 'DEMO') || start === null || who === null) continue
    const status = String(e.status ?? '').toLowerCase()
    if (start > now - HELD_AFTER_MS || e.noShow === true || status === 'noshow' || status === 'invalid' || status === 'cancelled') continue
    const day = romeDay(start)
    if (day < period.from || day > period.to) continue
    const h = out.get(who) ?? { discos: 0, demos: 0 }
    if (type === 'DISCOVERY') h.discos++
    else h.demos++
    out.set(who, h)
  }
  return out
}

/**
 * The Fathom scores of the period, per person who recorded the call. Only calls linked to a deal
 * count (sales calls): the others are mostly ad-hoc meetings. Sales stores the start in UTC.
 */
export function scoresOf(meetings: unknown, period: Period): { byUser: Map<number, { scored: number; scoreSum: number }>; scored: number; scoreSum: number } {
  const byUser = new Map<number, { scored: number; scoreSum: number }>()
  let scored = 0
  let scoreSum = 0
  for (const raw of arr(meetings)) {
    const m = obj(raw)
    const score = num(m.score)
    const at = toMsUtc(m.scheduledStartTime)
    if (score === null || at === null || num(m.dealId) === null) continue
    const day = romeDay(at)
    if (day < period.from || day > period.to) continue
    scored++
    scoreSum += score
    const user = num(m.userId)
    if (user === null) continue
    const u = byUser.get(user) ?? { scored: 0, scoreSum: 0 }
    u.scored++
    u.scoreSum += score
    byUser.set(user, u)
  }
  return { byUser, scored, scoreSum }
}

/**
 * The team table. Per person:
 *   calls     <- GET /api/admin/kpi/team members[].calls (setting calls)
 *   apptsSet  <- members[].apptsSet (discoveries booked by the person)
 *   discosRun, demosRun <- the calendar of the period (heldBy); null if it could not be read
 * Only active sellers: profile ACTIVE or TRIAL, and a SALES user when GET /api/admin/users came in.
 *   closes    <- members[].won
 *   scored, scoreSum <- the Fathom meetings of the period (scoresOf)
 * In the month view, GET /api/admin/kpi/monthly-goals gives each goal. The Squadra row is the sum
 * of the rows. Names only, no e-mail addresses.
 */
export function toTeam(
  team: unknown,
  meetings: unknown,
  goals: unknown | null,
  period: Period,
  now: number,
  scoresError: string | null = null,
  calendar: unknown = null,
  calendarError: string | null = null,
  sales: unknown = null
): Team {
  const scores = scoresOf(meetings, period)
  const held = heldBy(calendar, period, now)
  // Only people of the sales team: SALES users (GET /api/admin/users) when that list came in.
  // An empty list is no answer: it would hide everybody.
  const salesIds = Array.isArray(sales) && sales.length ? new Set(sales.map((u) => num(obj(u).id)).filter((id): id is number => id !== null)) : null
  const goalsById = new Map<number, Record<string, unknown>>()
  for (const g of arr(obj(goals).members)) {
    const id = num(obj(g).userId)
    if (id !== null) goalsById.set(id, obj(g))
  }
  const members: Member[] = []
  for (const raw of arr(obj(team).members)) {
    const t = obj(raw)
    const userId = num(t.userId)
    if (userId === null) continue
    // Active sellers only: a profile still pending (contract not signed) or closed is not shown.
    const status = str(t.status)?.toUpperCase()
    if (status && status !== 'ACTIVE' && status !== 'TRIAL') continue
    if (salesIds && !salesIds.has(userId)) continue
    const g = goalsById.get(userId)
    let goal: Member['goal'] = null
    if (g) {
      goal = {}
      for (const k of GOAL_KEYS) {
        const v = num(obj(g.goal)[k])
        goal[k] = v !== null && v > 0 ? v : null
      }
    }
    const s = scores.byUser.get(userId)
    const h = held.get(userId)
    members.push({
      userId,
      name: str(t.name) ?? str(g?.name) ?? `#${userId}`,
      role: str(t.salesRole) ?? str(g?.salesRole) ?? '',
      calls: int(t.calls),
      apptsSet: int(t.apptsSet),
      discosRun: calendarError ? null : h?.discos ?? 0,
      demosRun: calendarError ? null : h?.demos ?? 0,
      closes: int(t.won),
      scored: s?.scored ?? 0,
      scoreSum: s?.scoreSum ?? 0,
      goal,
      closesNew: Math.max(0, int(t.won) - int(t.renewals))
    })
  }
  const totalsRaw = obj(obj(team).totals)
  const targets = obj(obj(team).targets)
  const sum = (k: keyof Stats) => members.reduce((n, m) => n + (m[k] ?? 0), 0)
  const totals: Stats = {
    calls: sum('calls'),
    apptsSet: sum('apptsSet'),
    discosRun: calendarError ? null : sum('discosRun'),
    demosRun: calendarError ? null : sum('demosRun'),
    closes: sum('closes'),
    scored: sum('scored'),
    scoreSum: sum('scoreSum')
  }
  return {
    period,
    members,
    totals: Object.keys(totalsRaw).length || members.length ? totals : null,
    autoBooked: int(totalsRaw.apptsSetAuto),
    targets: period.kind === 'month' && Object.keys(targets).length ? { closes: num(targets.closes), apptsSet: num(targets.apptsSet) } : null,
    scoresError,
    calendarError,
    loadedAt: now
  }
}

// ---------- money ----------

/**
 * GET /api/admin/kpi/contabilita?month=YYYY-MM|totale -> sums only. The page's lists (who signed,
 * every installment, who gets paid) carry names and e-mails: they are summed here and dropped.
 */
export function toMoney(raw: unknown, view: string, now: number): Money {
  const c = obj(raw)
  const firmati = Array.isArray(c.firmati) ? c.firmati.map(obj) : null
  const rate = Array.isArray(c.rate) ? c.rate.map(obj) : null
  let rinnovi: Money['rinnovi'] = null
  if (firmati) {
    const r = firmati.filter((f) => f.rinnovo === true)
    rinnovi = { count: r.length, value: round2(r.reduce((s, f) => s + (num(f.importo) ?? 0), 0)) }
  }
  let mrr: Money['mrr'] = null
  if (rate) {
    mrr = { incassato: 0, daIncassare: 0 }
    // Monthly installments only: a down payment (ACCONTO) is not recurring revenue.
    for (const r of rate)
      if (r.tipo === 'RATE') {
        if (r.pagata === true) mrr.incassato += num(r.importo) ?? 0
        else mrr.daIncassare += num(r.importo) ?? 0
      }
    mrr = { incassato: round2(mrr.incassato), daIncassare: round2(mrr.daIncassare) }
  }
  const total = view === 'totale'
  return {
    view,
    firmato: num(c.firmato),
    firmatiCount: firmati ? firmati.length : null,
    rinnovi,
    fatturato: num(c.fatturato),
    incassato: num(c.incassato),
    // Over all months it would be the same as `incassato`: the page shows it only for one month.
    entratoNelMese: total ? null : num(c.entratoNelMese),
    recuperato: total ? null : num(c.recuperato),
    daIncassare: num(c.daIncassare),
    mrr,
    loadedAt: now
  }
}

/**
 * GET /api/admin/kpi/statistiche -> its month-by-month cash flow only (the same for any range).
 * As the Statistiche chart: acquisition = ads + commissions, netto = collected - acquisition -
 * software. The rest of the answer (funnel, renewals with client names) is dropped.
 */
export function toCash(raw: unknown, now: number): Cash {
  const months: CashMonth[] = []
  for (const item of arr(obj(obj(raw).cashFlow).months)) {
    const m = obj(item)
    const month = str(m.month)
    if (!month || !/^\d{4}-\d\d$/.test(month)) continue
    const collected = num(m.collected) ?? 0
    const acquisition = (num(m.adsSpend) ?? 0) + (num(m.commissions) ?? 0)
    const software = num(m.software) ?? 0
    months.push({
      month,
      collected: Math.round(collected),
      scheduled: Math.round(num(m.scheduled) ?? 0),
      acquisition: Math.round(acquisition),
      software: Math.round(software),
      netto: Math.round(collected - acquisition - software)
    })
  }
  return { months: months.sort((a, b) => a.month.localeCompare(b.month)), loadedAt: now }
}

const round2 = (n: number) => Math.round(n * 100) / 100
