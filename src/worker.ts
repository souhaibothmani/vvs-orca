// The plugin's worker: the only part that talks to VVS Sales (panel frames have no network).
// Read-only: it logs in (POST /api/auth/login) and then only reads (GET). It keeps the Sales
// e-mail and password in Orca's secrets, the session token in memory, and the data in memory.
import type { OrcaWorkerApi } from 'orca/worker'
import type { AuthStatus, Cash, Home, Lead, Money, Period, Team, Today } from './protocol'
import { addDays, isDay, periodOf, romeDay, statusItem, toCash, toLead, toMoney, toTeam, toToday } from './shape.ts'

export const API = 'https://sales-api.vvsgrowth.ai'
const EMAIL_KEY = 'vvs.email'
const PASSWORD_KEY = 'vvs.password'
/** How often the worker reads Sales again on its own, and how old a copy may be before a read. */
export const REFRESH_MS = 5 * 60_000
/** A token this close to its end is renewed before a call, not after a refusal. */
const TOKEN_MARGIN_MS = 60_000
/** Lead sheets kept in memory (the last ones opened). */
const MAX_LEADS = 30

type Fail = Error & { code?: string; status?: number }

function fail(code: string, message: string, status?: number): Fail {
  const error: Fail = new Error(message)
  error.code = code
  if (status !== undefined) error.status = status
  return error
}

/** Orca checks answers as strict JSON: no `undefined` anywhere. */
export function jsonOnly<T>(value: T): T {
  return value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T)
}

/** A month as YYYY-MM, or all months ('totale', as the Statistiche page asks for them). */
export function isView(v: unknown): v is string {
  return typeof v === 'string' && (/^\d{4}-(0[1-9]|1[0-2])$/.test(v) || v === 'totale')
}

/** Paths in the log without the ids of a contact or a deal. */
/** A network failure in Italian for the panel; Node's own words (English) go only to the log. */
function unreachable(orca: OrcaWorkerApi, error: unknown): Fail {
  const e = error as Error
  orca.log(`network: ${e?.name ?? 'Error'}: ${e?.message ?? ''}`)
  return fail('unavailable', e?.name === 'TimeoutError' ? 'Sales non risponde (tempo scaduto).' : 'Sales non risponde.')
}

const logPath = (path: string) => path.replace(/\/lead\/[^/?]+/, '/lead/…').replace(/\/deal\/\d+/, '/deal/…')

/** Node timers have unref(); the DOM typings do not know it. */
function unref(handle: unknown): void {
  ;(handle as { unref?: () => void } | null)?.unref?.()
}

let stopWorker: (() => void) | null = null
/** Orca awaits it before the worker stops. */
export async function deactivate(): Promise<void> {
  const stop = stopWorker
  stopWorker = null
  stop?.()
}

/** Tests: false turns off the worker's own timer. */
let autoRefresh = true
export function useAutoRefresh(auto: boolean): void {
  autoRefresh = auto
}
let tickNow: (() => Promise<void>) | null = null
/** Runs one timed refresh now (tests). */
export function refreshNow(): Promise<void> {
  return tickNow ? tickNow() : Promise.resolve()
}

export default function activate(orca: OrcaWorkerApi): void {
  const serve = ((name: string, fn: (input: never) => unknown) =>
    orca.panels.handle(name as never, (async (input: never) => jsonOnly(await fn((input ?? {}) as never))) as never)) as (name: string, fn: (input: Record<string, unknown>) => unknown) => void

  let token: { value: string; expiresAt: number } | null = null
  let loggingIn: Promise<string> | null = null
  /** Grows on login and logout: an answer for the old account is not kept. */
  let epoch = 0
  /** Days read, by YYYY-MM-DD (today's also drives the status bar). */
  const days = new Map<string, Today>()
  const teams = new Map<string, Team>()
  const money = new Map<string, Money>()
  let cash: Cash | null = null
  const leads = new Map<string, Lead>()
  /** The money view the panel last asked for: the timer keeps that one fresh. */
  let lastView: string | null = null
  /** The day and the team period the panel last asked for: the timer keeps them fresh too. */
  let lastDay: string | null = null
  let lastPeriod: Period | null = null
  const inFlight = new Map<string, Promise<unknown>>()

  // ---------- the account ----------

  async function canStore(): Promise<boolean> {
    try {
      const { status } = await orca.host.call('secrets.protection')
      return status === 'os-keyring'
    } catch {
      return false
    }
  }

  async function credentials(): Promise<{ email: string; password: string } | null> {
    try {
      const [email, password] = await Promise.all([orca.secrets.get(EMAIL_KEY), orca.secrets.get(PASSWORD_KEY)])
      return email && password ? { email, password } : null
    } catch {
      return null
    }
  }

  async function status(): Promise<AuthStatus> {
    const creds = await credentials()
    return { loggedIn: !!creds, email: creds?.email ?? null, canStore: await canStore() }
  }

  /** POST /api/auth/login: the token and how long it lasts. Refuses an account that is not admin. */
  async function login(email: string, password: string): Promise<{ value: string; expiresAt: number }> {
    let response: Response
    try {
      response = await fetch(API + '/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ email, password }),
        signal: AbortSignal.timeout(20_000)
      })
    } catch (error) {
      throw unreachable(orca, error)
    }
    if (response.status === 401 || response.status === 400) throw fail('not_permitted', 'Email o password sbagliate.', response.status)
    if (!response.ok) throw fail('unavailable', `Sales ha risposto ${response.status} al login.`, response.status)
    const body = (await response.json().catch(() => null)) as { token?: unknown; expiresIn?: unknown; user?: { role?: unknown } } | null
    if (!body || typeof body.token !== 'string') throw fail('action_failed', 'Sales non ha mandato il token di accesso.')
    if (body.user?.role !== 'ADMIN') throw fail('not_permitted', 'Questo account non è admin: il pannello legge le pagine admin di Sales.')
    const seconds = typeof body.expiresIn === 'number' && body.expiresIn > 0 ? body.expiresIn : 3600
    return { value: body.token, expiresAt: Date.now() + seconds * 1000 }
  }

  /** A valid token: the one in memory, or a new login with the stored account. */
  async function currentToken(): Promise<string> {
    if (token && token.expiresAt - TOKEN_MARGIN_MS > Date.now()) return token.value
    loggingIn ??= (async () => {
      const creds = await credentials()
      if (!creds) throw fail('not_permitted', 'Entra con il tuo account Sales.')
      const started = epoch
      try {
        const t = await login(creds.email, creds.password)
        if (started === epoch) token = t
        return t.value
      } catch (error) {
        // The password changed in Sales: the stored one is no good, the panel asks again.
        // Only for the account this login was for: a logout and a new login in between keep theirs.
        if (started === epoch && ((error as Fail).status === 401 || (error as Fail).status === 400)) {
          await forget()
          orca.panels.post('auth.changed', await status())
          throw fail('not_permitted', 'Sales non accetta più la password salvata: entra di nuovo.')
        }
        throw error
      }
    })().finally(() => (loggingIn = null))
    return loggingIn
  }

  /** GET on the Sales API with the token; one new login and one more try on a 401. */
  async function get<T>(path: string, query?: Record<string, string>): Promise<T> {
    const url = API + path + (query ? '?' + new URLSearchParams(query).toString() : '')
    for (let attempt = 0; ; attempt++) {
      const value = await currentToken()
      let response: Response
      try {
        // No X-Market header: an admin without it reads every workspace (Italia and Spagna).
        response = await fetch(url, { headers: { Authorization: `Bearer ${value}`, Accept: 'application/json' }, signal: AbortSignal.timeout(30_000) })
      } catch (error) {
        throw unreachable(orca, error)
      }
      if (response.status === 401 && attempt === 0) {
        if (token?.value === value) token = null
        continue
      }
      if (response.status === 401) throw fail('not_permitted', 'Sales ha rifiutato la sessione: entra di nuovo.', 401)
      if (response.status === 403) throw fail('not_permitted', 'Questo account non può aprire le pagine admin di Sales.', 403)
      if (!response.ok) {
        orca.log(`GET ${logPath(path)} -> ${response.status}`)
        throw fail('action_failed', `Sales ha risposto ${response.status}.`, response.status)
      }
      const text = await response.text()
      try {
        return (text ? JSON.parse(text) : null) as T
      } catch {
        throw fail('action_failed', 'Sales ha risposto con dati non leggibili.')
      }
    }
  }

  /** Two asks for the same thing share one read. */
  function once<T>(name: string, load: () => Promise<T>): Promise<T> {
    // The epoch in the key: after a logout or a new login, a read of the old session is not shared.
    const key = `${epoch}|${name}`
    const running = inFlight.get(key)
    if (running) return running as Promise<T>
    const p = load().finally(() => inFlight.delete(key))
    inFlight.set(key, p)
    return p
  }

  async function forget(): Promise<void> {
    epoch++
    token = null
    days.clear()
    teams.clear()
    money.clear()
    cash = null
    leads.clear()
    lastView = null
    lastDay = null
    lastPeriod = null
    try {
      await orca.secrets.delete(EMAIL_KEY)
      await orca.secrets.delete(PASSWORD_KEY)
    } catch {}
    await showStatus(null)
  }

  // ---------- the data ----------

  const fresh = (loadedAt: number | undefined, force: boolean) => !force && loadedAt !== undefined && Date.now() - loadedAt < REFRESH_MS

  /** Days kept in memory; team periods too. */
  const MAX_KEPT = 14
  function remember<T>(map: Map<string, T>, key: string, value: T): void {
    map.delete(key)
    map.set(key, value)
    while (map.size > MAX_KEPT) map.delete(map.keys().next().value as string)
  }

  /** The calls of one day; today's also updates the status bar. */
  function loadDay(day: string, force: boolean): Promise<Today> {
    const kept = days.get(day)
    if (kept && fresh(kept.loadedAt, force)) return Promise.resolve(kept)
    return once('day|' + day, async () => {
      const started = epoch
      // One Fathom list for the whole day (a day more on each side: Sales keeps its times in UTC).
      let evaluationsError: string | null = null
      const [raw, meetings] = await Promise.all([
        get('/api/admin/kpi/calendar', { from: day, to: day }),
        // A day still to come has no recordings yet.
        day > romeDay(Date.now())
          ? Promise.resolve([])
          : get('/api/admin/fathom/meetings', { from: addDays(day, -1), to: addDays(day, 1) }).catch((error) => {
              evaluationsError = why(error)
              return []
            })
      ])
      const t = toToday(raw, day, Date.now(), meetings, evaluationsError)
      if (started === epoch) {
        remember(days, day, t)
        if (day === romeDay(Date.now())) await showStatus(t)
      }
      return t
    })
  }

  const loadToday = (force: boolean) => loadDay(romeDay(Date.now()), force)

  function loadTeam(period: Period, force: boolean): Promise<Team> {
    const key = `${period.kind}|${period.from}`
    const kept = teams.get(key)
    if (kept && fresh(kept.loadedAt, force)) return Promise.resolve(kept)
    return once('team|' + key, async () => {
      const started = epoch
      const range: Record<string, string> = period.kind === 'month' ? { month: period.from.slice(0, 7) } : { from: period.from, to: period.to }
      // Fathom keeps the start in UTC: a day more on each side, then each call is put on its Italian day.
      // The scores are extra: without them the numbers still show.
      let scoresError: string | null = null
      let calendarError: string | null = null
      const [dashboard, meetings, goals, calendar, sales] = await Promise.all([
        get('/api/admin/kpi/team', range),
        get('/api/admin/fathom/meetings', { from: addDays(period.from, -1), to: addDays(period.to, 1) }).catch((error) => {
          scoresError = why(error)
          return []
        }),
        period.kind === 'month' ? get('/api/admin/kpi/monthly-goals', range) : Promise.resolve(null),
        // Who ran which discovery and demo: the calendar of the period. Extra too: without it Disco
        // and Demo are empty, the rest still shows.
        get('/api/admin/kpi/calendar', { from: period.from, to: period.to }).catch((error) => {
          calendarError = why(error)
          return null
        }),
        // Who is in the sales team (SALES users): without the list, the profile status alone decides.
        get('/api/admin/users').catch(() => null)
      ])
      const t = toTeam(dashboard, meetings, goals, period, Date.now(), scoresError, calendar, calendarError, sales)
      if (started === epoch) remember(teams, key, t)
      return t
    })
  }

  function loadMoney(view: string, force: boolean): Promise<Money> {
    const kept = money.get(view)
    if (kept && fresh(kept.loadedAt, force)) return Promise.resolve(kept)
    return once('money|' + view, async () => {
      const started = epoch
      const m = toMoney(await get('/api/admin/kpi/contabilita', { month: view }), view, Date.now())
      if (started === epoch) money.set(view, m)
      return m
    })
  }

  /** The cash chart: Sales sends every month whatever the range asked, so one read serves all. */
  function loadCash(force: boolean): Promise<Cash> {
    if (cash && fresh(cash.loadedAt, force)) return Promise.resolve(cash)
    return once('cash', async () => {
      const started = epoch
      const month = romeDay(Date.now()).slice(0, 7)
      const c = toCash(await get('/api/admin/kpi/statistiche', { from: `${month}-01`, to: `${month}-28` }), Date.now())
      if (started === epoch) cash = c
      return c
    })
  }

  function loadLead(contactId: string | null, dealId: number | null, force: boolean): Promise<Lead> {
    const key = contactId ? 'c:' + contactId : 'd:' + dealId
    const kept = leads.get(key)
    if (kept && fresh(kept.loadedAt, force)) return Promise.resolve(kept)
    return once('lead|' + key, async () => {
      const started = epoch
      const detail = contactId ? await get<unknown>(`/api/admin/kpi/calendar/lead/${encodeURIComponent(contactId)}`) : null
      const deal = (detail as { deal?: { id?: unknown } } | null)?.deal
      const id = typeof deal?.id === 'number' ? deal.id : dealId
      let meetings: unknown = []
      let evaluationsError: string | null = null
      if (id !== null) {
        try {
          meetings = await get(`/api/admin/fathom/meetings/deal/${id}`)
        } catch (error) {
          evaluationsError = (error as Error).message
        }
      }
      const lead = toLead(detail, meetings, { contactId, dealId: id }, Date.now(), evaluationsError)
      if (started === epoch) {
        leads.delete(key)
        leads.set(key, lead)
        while (leads.size > MAX_LEADS) leads.delete(leads.keys().next().value as string)
      }
      return lead
    })
  }

  const why = (error: unknown) => (error as Error)?.message || 'errore sconosciuto'

  async function home(force: boolean): Promise<Home> {
    const auth = await status()
    if (!auth.loggedIn) return { auth, today: null, error: null }
    let today: Today | null = null
    let error: string | null = null
    try {
      today = await loadToday(force)
    } catch (e) {
      error = why(e)
      today = days.get(romeDay(Date.now())) ?? null
    }
    // Logged out on the way (the stored password stopped working).
    const after = await status()
    if (!after.loggedIn) return { auth: after, today: null, error: null }
    return { auth, today, error }
  }

  // ---------- the status bar ----------

  let shown = ''
  async function showStatus(t: Today | null): Promise<void> {
    const item = statusItem(t)
    const text = JSON.stringify(item)
    if (text === shown) return
    try {
      await orca.host.call('statusBar.update', item)
      shown = text
    } catch (error) {
      orca.log(`status bar not updated: ${why(error)}`)
    }
  }

  // ---------- handlers ----------

  serve('auth.status', () => status())

  serve('auth.login', async (input) => {
    const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : ''
    const password = typeof input.password === 'string' ? input.password : ''
    if (!email || !password) throw fail('invalid_params', 'Scrivi email e password.')
    if (!(await canStore())) throw fail('not_permitted', 'Orca non può custodire la password su questo computer (manca il portachiavi del sistema).')
    const t = await login(email, password)
    await forget()
    await orca.secrets.set(EMAIL_KEY, email)
    await orca.secrets.set(PASSWORD_KEY, password)
    token = t
    orca.log('logged in')
    const result = await status()
    orca.panels.post('auth.changed', result)
    void loadToday(true).catch((error) => orca.log(`today: ${why(error)}`))
    return result
  })

  serve('auth.logout', async () => {
    await forget()
    orca.log('logged out')
    const result = await status()
    orca.panels.post('auth.changed', result)
    return result
  })

  serve('home.get', (input) => {
    // The panel is back on today: the timer stops reading the other day.
    lastDay = null
    return home(input.fresh === true)
  })

  serve('day.get', async (input) => {
    if (!isDay(input.day)) throw fail('invalid_params', 'Giorno non valido.')
    lastDay = input.day
    return loadDay(input.day, input.fresh === true)
  })

  serve('team.get', async (input) => {
    if ((input.kind !== 'week' && input.kind !== 'month') || !isDay(input.day)) throw fail('invalid_params', 'Periodo non valido.')
    lastPeriod = periodOf(input.kind, input.day)
    return loadTeam(lastPeriod, input.fresh === true)
  })

  serve('cash.get', (input) => loadCash(input.fresh === true))

  serve('money.get', async (input) => {
    if (!isView(input.view)) throw fail('invalid_params', 'Mese non valido.')
    lastView = input.view
    return loadMoney(input.view, input.fresh === true)
  })

  serve('lead.get', async (input) => {
    const contactId = typeof input.contactId === 'string' && input.contactId ? input.contactId : null
    const dealId = typeof input.dealId === 'number' && Number.isInteger(input.dealId) ? input.dealId : null
    if (!contactId && dealId === null) throw fail('invalid_params', 'Questa call non ha un lead collegato.')
    return loadLead(contactId, dealId, input.fresh === true)
  })

  // ---------- every 5 minutes ----------

  let ticking = false
  async function tick(): Promise<void> {
    if (ticking) return
    ticking = true
    try {
      if (!(await credentials())) return await showStatus(null)
      const jobs: Promise<unknown>[] = [loadToday(true), loadTeam(lastPeriod ?? periodOf('week', romeDay(Date.now())), true)]
      if (lastDay && lastDay !== romeDay(Date.now())) jobs.push(loadDay(lastDay, true))
      if (lastView) jobs.push(loadMoney(lastView, true), loadCash(true))
      const results = await Promise.allSettled(jobs)
      // Past midnight with no new read: yesterday's count must not stay as "oggi".
      if (!days.has(romeDay(Date.now()))) await showStatus(null)
      for (const r of results) if (r.status === 'rejected') orca.log(`refresh: ${why(r.reason)}`)
      orca.panels.post('data.updated', { at: Date.now() })
    } finally {
      ticking = false
    }
  }
  tickNow = tick

  let timer: ReturnType<typeof setInterval> | null = null
  let first: ReturnType<typeof setTimeout> | null = null
  if (autoRefresh) {
    // Orca keeps the worker running while the plugin is enabled (it has a status bar item), so
    // the count in the status bar stays current with no panel open.
    timer = setInterval(() => void tick(), REFRESH_MS)
    first = setTimeout(() => void tick(), 2_000)
    unref(timer)
    unref(first)
  }
  stopWorker = () => {
    if (timer !== null) clearInterval(timer)
    if (first !== null) clearTimeout(first)
    timer = first = null
    if (tickNow === tick) tickNow = null
  }
}
