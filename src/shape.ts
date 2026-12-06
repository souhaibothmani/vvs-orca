// From what the Sales API answers to what the panel shows: only the fields it draws, so the
// worker never hands the panel (or its storage) more personal data than the screen needs.
// Pure functions, tested in test/shape.test.mjs.
import type { Appointment, Call, CallType, Counts, Evaluation, Lead, Member, Money, Note, PrevCall, Team, Today } from './protocol'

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
      previousCall: prevCall(e.previousCall)
    })
  }
  return out.sort((a, b) => a.start - b.start)
}

export function countCalls(calls: Call[]): Counts {
  const counts: Counts = { DISCOVERY: 0, DEMO: 0, ONBOARDING: 0, RENEWAL: 0 }
  for (const c of calls) counts[c.type]++
  return counts
}

export function toToday(raw: unknown, day: string, now: number): Today {
  const calls = toCalls(raw)
  return { day, calls, counts: countCalls(calls), total: calls.length, loadedAt: now }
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

// ---------- the team ----------

const GOAL_KEYS = ['calls', 'apptsSet', 'apptsShown', 'discos', 'demos', 'closes', 'revenue']

/**
 * GET /api/admin/kpi/monthly-goals (goal and actual per person) and GET /api/admin/kpi/team (the
 * show-up numbers, the team's totals and the monthly targets). Names only, no e-mail addresses.
 */
export function toTeam(goals: unknown, team: unknown, month: string, now: number): Team {
  const byId = new Map<number, Record<string, unknown>>()
  for (const m of arr(obj(team).members)) {
    const id = num(obj(m).userId)
    if (id !== null) byId.set(id, obj(m))
  }
  const members: Member[] = []
  for (const raw of arr(obj(goals).members)) {
    const m = obj(raw)
    const userId = num(m.userId)
    if (userId === null) continue
    const t = byId.get(userId) ?? {}
    const goal: Record<string, number | null> = {}
    const actual: Record<string, number> = {}
    for (const k of GOAL_KEYS) {
      const g = num(obj(m.goal)[k])
      goal[k] = g !== null && g > 0 ? g : null
      actual[k] = num(obj(m.actual)[k]) ?? 0
    }
    members.push({
      userId,
      name: str(m.name) ?? str(t.name) ?? `#${userId}`,
      role: str(m.salesRole) ?? str(t.salesRole) ?? '',
      goal,
      actual,
      demosHeld: int(t.demosHeld),
      demoNoShows: int(t.demoNoShows),
      discosHeld: int(t.discosHeld),
      discoNoShows: int(t.discoNoShows)
    })
  }
  const totals = obj(obj(team).totals)
  const targets = obj(obj(team).targets)
  const hasTotals = Object.keys(totals).length > 0
  return {
    month,
    members,
    totals: hasTotals ? { closes: int(totals.won), apptsSet: num(totals.apptsSetTotal) ?? int(totals.apptsSet) } : null,
    targets: Object.keys(targets).length ? { closes: num(targets.closes), apptsSet: num(targets.apptsSet) } : null,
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
  const cassa = obj(c.cassa)
  const costi = obj(c.costi)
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
    netto: num(c.netto),
    quoteSoci: num(costi.quoteSoci),
    cassa: Object.keys(cassa).length ? { residuoOggi: num(cassa.residuoOggi), residuoAPagamentiFatti: num(cassa.residuoAPagamentiFatti) } : null,
    loadedAt: now
  }
}

const round2 = (n: number) => Math.round(n * 100) / 100
