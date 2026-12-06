// src/worker.ts's activate(orca) over a fake Orca host and a fake Sales API behind fetch.
// Invented data only.
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import activate, { deactivate, isView, refreshNow, useAutoRefresh } from '../src/worker.ts'

useAutoRefresh(false)

const PASSWORD = 'pw-secret-123'
let calls
let sales

function fakeSales() {
  calls = []
  sales = { role: 'ADMIN', password: PASSWORD, expiresIn: 3600, tokens: 0, reject: new Set(), status: {} }
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(String(url))
    const headers = init.headers ?? {}
    calls.push({ method: init.method ?? 'GET', path: u.pathname, query: Object.fromEntries(u.searchParams), auth: headers.Authorization ?? null, market: headers['X-Market'] ?? null, body: init.body ?? null })
    const json = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'Content-Type': 'application/json' } })
    if (u.pathname === '/api/auth/login') {
      // A test holds the next login back until it lets it go.
      if (sales.hold) {
        const hold = sales.hold
        sales.hold = null
        await hold
      }
      const body = JSON.parse(init.body)
      if (body.password !== sales.password) return json({ error: 'Invalid email or password' }, 401)
      sales.tokens++
      return json({ token: 'tok' + sales.tokens, expiresIn: sales.expiresIn, user: { role: sales.role, email: body.email } })
    }
    const token = (headers.Authorization ?? '').replace('Bearer ', '')
    if (!token || sales.reject.has(token)) return json({ error: 'Unauthorized' }, 401)
    if (sales.status[u.pathname]) return json({ error: 'boom' }, sales.status[u.pathname])
    if (u.pathname === '/api/admin/kpi/calendar')
      return json({
        from: u.searchParams.get('from'),
        to: u.searchParams.get('to'),
        calendars: [],
        events: [
          { id: 'e1', type: 'DISCOVERY', startTime: '2026-12-06T09:00:00+01:00', endTime: '2026-12-06T09:30:00+01:00', leadName: 'Robin Vale', contactId: 'k1', dealId: 11, noShow: false },
          { id: 'e2', type: 'DEMO', startTime: '2026-12-06T15:00:00+01:00', endTime: '2026-12-06T16:00:00+01:00', leadName: 'Pat Smith', contactId: 'k2', dealId: 12, noShow: false },
          { id: 'e3', type: 'INTERNAL', startTime: '2026-12-06T11:00:00+01:00', endTime: '2026-12-06T12:00:00+01:00', leadName: 'Team call' }
        ]
      })
    if (u.pathname === '/api/admin/kpi/monthly-goals') return json({ month: u.searchParams.get('month'), members: [{ userId: 1, name: 'Sam Lee', salesRole: 'SETTER', goal: { apptsSet: 40 }, actual: { apptsSet: 9 } }] })
    if (u.pathname === '/api/admin/kpi/team') return json({ totals: { won: 2, apptsSetTotal: 20 }, targets: { closes: 20, apptsSet: 140 }, members: [{ userId: 1, name: 'Sam Lee', salesRole: 'SETTER', email: 'sam@example.com', calls: 40, apptsSet: 9 }] })
    if (u.pathname === '/api/admin/fathom/meetings')
      return json([
        { id: 1, dealId: 5, userId: 1, score: 70, scheduledStartTime: u.searchParams.get('from') + 'T12:00:00', title: 'Call with Robin Vale', sintesi: 'secret summary' },
        { id: 2, dealId: null, userId: 1, score: 10, scheduledStartTime: u.searchParams.get('from') + 'T12:00:00' },
        // The recording of call e1 (deal 11, 09:00 in Italy = 08:00 UTC), on the day asked for.
        { id: 3, dealId: 11, userId: 1, score: 84, interesse: 'caldo', scheduledStartTime: '2026-12-06T08:03:00', title: 'Call with Robin Vale', sintesi: 'secret summary' }
      ])
    if (u.pathname === '/api/admin/users') return json([{ id: 1, email: 'sam@example.com', name: 'Sam Lee', role: 'SALES' }])
    if (u.pathname === '/api/admin/kpi/statistiche') return json({ funnel: { renewalList: [{ cliente: 'Acme' }] }, cashFlow: { months: [{ month: '2026-11', collected: 100, scheduled: 10, adsSpend: 20, commissions: 5, software: 3 }] } })
    if (u.pathname === '/api/admin/kpi/contabilita') return json({ mese: u.searchParams.get('month'), firmato: 1000, firmati: [{ cliente: 'Acme', importo: 1000, rinnovo: false }], netto: 400, costi: { quoteSoci: 100 }, cassa: { residuoOggi: 300, residuoAPagamentiFatti: 200 } })
    if (u.pathname.startsWith('/api/admin/kpi/calendar/lead/')) return json({ deal: { id: 11, leadName: 'Robin Vale', leadPhone: '+39 000', contractSent: true, transcript: 'secret transcript' }, appointments: [], ghlNotes: [] })
    if (u.pathname === '/api/admin/fathom/meetings/deal/11') return json([{ id: 1, title: 'Discovery', score: 85, interesse: 'CALDO', shareUrl: 'https://fathom.example.com/x' }])
    return json({ error: 'no route ' + u.pathname }, 404)
  }
}

function fakeOrca({ keyring = true } = {}) {
  const handlers = {}
  const storage = new Map()
  const secrets = new Map()
  const posts = []
  const logs = []
  const bar = []
  const orca = {
    host: {
      call: async (name, params) => {
        if (name === 'secrets.protection') return { status: keyring ? 'os-keyring' : 'unavailable' }
        if (name === 'statusBar.update') return void bar.push(params)
        return null
      }
    },
    panels: { handle: (name, fn) => ((handlers[name] = fn), { dispose() {} }), post: (event, payload) => posts.push({ event, payload }) },
    storage: { get: async (k) => storage.get(k) ?? null, set: async (k, v) => void storage.set(k, v), delete: async (k) => void storage.delete(k) },
    secrets: {
      get: async (k) => secrets.get(k) ?? null,
      set: async (k, v) => {
        if (!keyring) throw new Error('no keyring')
        secrets.set(k, v)
      },
      delete: async (k) => void secrets.delete(k)
    },
    log: (m) => logs.push(m)
  }
  activate(orca)
  const ask = (name, input) => handlers[name](input ?? {}, { panel: { id: 'p' }, signal: new AbortController().signal })
  return { ask, storage, secrets, posts, logs, bar }
}

async function loggedIn(options) {
  const o = fakeOrca(options)
  await o.ask('auth.login', { email: ' Admin@Example.com ', password: PASSWORD })
  // Login starts reading today in the background (for the status bar): let it end.
  await new Promise((r) => setTimeout(r, 20))
  calls.length = 0
  return o
}

beforeEach(async () => {
  await deactivate()
  fakeSales()
})

test('login: wrong password and non-admin refused; the account goes to Orca secrets only', async () => {
  const o = fakeOrca()
  await assert.rejects(o.ask('auth.login', { email: 'a@example.com', password: 'nope' }), (e) => e.code === 'not_permitted' && /sbagliate/.test(e.message))
  sales.role = 'SALES'
  await assert.rejects(o.ask('auth.login', { email: 'a@example.com', password: PASSWORD }), (e) => /admin/.test(e.message))
  assert.equal(o.secrets.size, 0)
  sales.role = 'ADMIN'
  const status = await o.ask('auth.login', { email: ' Admin@Example.com ', password: PASSWORD })
  assert.deepEqual(status, { loggedIn: true, email: 'admin@example.com', canStore: true })
  assert.equal(o.secrets.get('vvs.password'), PASSWORD)
  assert.equal(o.storage.size, 0)
  assert.deepEqual(o.posts.at(-1), { event: 'auth.changed', payload: status })
  await assert.rejects(o.ask('auth.login', { email: '', password: '' }), (e) => e.code === 'invalid_params')
})

test('no keychain: login refused before anything is sent', async () => {
  const o = fakeOrca({ keyring: false })
  await assert.rejects(o.ask('auth.login', { email: 'a@example.com', password: PASSWORD }), (e) => /portachiavi/.test(e.message))
  assert.equal(calls.length, 0)
  assert.equal((await o.ask('auth.status')).canStore, false)
})

test('home: today without INTERNAL and the status bar; only GETs, a bearer, no workspace header', async () => {
  const o = await loggedIn()
  assert.equal(o.bar.at(-1).text, '2 call oggi')
  const home = await o.ask('home.get', { fresh: true })
  assert.deepEqual(
    home.today.calls.map((c) => c.id),
    ['e1', 'e2']
  )
  assert.deepEqual(home.today.counts, { DISCOVERY: 1, DEMO: 1, ONBOARDING: 0, RENEWAL: 0 })
  assert.equal(home.error, null)
  assert.ok(calls.every((c) => c.method === 'GET' && c.auth === 'Bearer tok1' && c.market === null))
  const cal = calls.find((c) => c.path === '/api/admin/kpi/calendar')
  assert.equal(cal.query.from, cal.query.to)
  assert.equal(o.bar.at(-1).tooltip, 'VVS oggi: 1 Discovery, 1 Demo')
  // A second ask within 5 minutes reads nothing; `fresh` reads again.
  calls.length = 0
  await o.ask('home.get', {})
  assert.equal(calls.length, 0)
  await o.ask('home.get', { fresh: true })
  // The calendar and the day's Fathom list.
  assert.deepEqual(calls.map((c) => c.path).sort(), ['/api/admin/fathom/meetings', '/api/admin/kpi/calendar'])
})

test('another day: its own calls; the status bar stays on today', async () => {
  const o = await loggedIn()
  const bars = o.bar.length
  // The day of the fake calendar's calls: e1 gets its evaluation, and nothing else of Fathom.
  const dec6 = await o.ask('day.get', { day: '2026-12-06' })
  assert.deepEqual(dec6.calls.map((c) => c.evaluation), [{ score: 84, interesse: 'CALDO' }, null])
  assert.ok(!JSON.stringify(dec6).includes('secret summary') && !JSON.stringify(dec6).includes('Call with Robin Vale'))
  // Fathom down: the calls still come, and say why the scores are missing.
  sales.status['/api/admin/fathom/meetings'] = 503
  const down = await o.ask('day.get', { day: '2026-12-05' })
  assert.equal(down.calls.length, 2)
  assert.match(down.evaluationsError, /503/)
  delete sales.status['/api/admin/fathom/meetings']
  calls.length = 0
  const day = await o.ask('day.get', { day: '2026-01-15' })
  assert.equal(day.day, '2026-01-15')
  // One calendar read and one Fathom list for the whole day (a day more on each side), no more.
  assert.deepEqual(calls.filter((c) => c.path === '/api/admin/kpi/calendar').map((c) => c.query), [{ from: '2026-01-15', to: '2026-01-15' }])
  assert.deepEqual(calls.filter((c) => c.path.startsWith('/api/admin/fathom')).map((c) => [c.path, c.query]), [['/api/admin/fathom/meetings', { from: '2026-01-14', to: '2026-01-16' }]])
  assert.equal(day.evaluationsError, null)
  assert.equal(o.bar.length, bars)
  await assert.rejects(o.ask('day.get', { day: '2026-02-30' }), (e) => e.code === 'invalid_params')
  // A day still to come: no Fathom read.
  calls.length = 0
  await o.ask('day.get', { day: '2099-01-01' })
  assert.ok(!calls.some((c) => c.path.startsWith('/api/admin/fathom')))
})

test('team: a week by from/to, a month with its goals; scores of sales calls only', async () => {
  const o = await loggedIn()
  const week = await o.ask('team.get', { kind: 'week', day: '2026-12-03' })
  assert.deepEqual(week.period, { kind: 'week', from: '2026-11-30', to: '2026-12-06' })
  assert.deepEqual(calls.find((c) => c.path === '/api/admin/kpi/team').query, { from: '2026-11-30', to: '2026-12-06' })
  // Fathom keeps UTC: a day more on each side.
  assert.deepEqual(calls.find((c) => c.path === '/api/admin/fathom/meetings').query, { from: '2026-11-29', to: '2026-12-07' })
  assert.ok(!calls.some((c) => c.path === '/api/admin/kpi/monthly-goals'))
  // Who ran which call: the calendar of the same week, one read; and who is in the sales team.
  assert.deepEqual(calls.filter((c) => c.path === '/api/admin/kpi/calendar').map((c) => c.query), [{ from: '2026-11-30', to: '2026-12-06' }])
  assert.equal(calls.filter((c) => c.path === '/api/admin/users').length, 1)
  assert.equal(week.members[0].apptsSet, 9)
  assert.equal(week.members[0].goal, null)
  assert.equal(week.targets, null)
  assert.ok(!JSON.stringify(week).includes('@') && !JSON.stringify(week).includes('secret'))
  calls.length = 0
  const month = await o.ask('team.get', { kind: 'month', day: '2026-12-03' })
  assert.deepEqual(calls.find((c) => c.path === '/api/admin/kpi/team').query, { month: '2026-12' })
  assert.deepEqual(calls.find((c) => c.path === '/api/admin/kpi/monthly-goals').query, { month: '2026-12' })
  assert.equal(month.members[0].goal.apptsSet, 40)
  assert.deepEqual(month.targets, { closes: 20, apptsSet: 140 })
  await assert.rejects(o.ask('team.get', { kind: 'year', day: '2026-12-03' }), (e) => e.code === 'invalid_params')
  // Fathom down: the numbers still come, without scores, and say why.
  sales.status['/api/admin/fathom/meetings'] = 503
  const noScores = await o.ask('team.get', { kind: 'week', day: '2026-12-10', fresh: true })
  assert.equal(noScores.members[0].apptsSet, 9)
  assert.match(noScores.scoresError, /503/)
  delete sales.status['/api/admin/fathom/meetings']
  // Calendar down: the table still comes, without discoveries and demos held.
  sales.status['/api/admin/kpi/calendar'] = 500
  const noCal = await o.ask('team.get', { kind: 'week', day: '2026-12-17' })
  assert.equal(noCal.members[0].apptsSet, 9)
  assert.equal(noCal.members[0].discosRun, null)
  assert.match(noCal.calendarError, /500/)
})

test('back on today: the timer stops reading the other day', async () => {
  const o = await loggedIn()
  await o.ask('day.get', { day: '2026-01-15' })
  await o.ask('home.get', {})
  calls.length = 0
  await refreshNow()
  assert.ok(!calls.some((c) => c.query.from === '2026-01-15'))
})

test('a part that fails is told, the rest still shows', async () => {
  const o = await loggedIn()
  sales.status['/api/admin/kpi/team'] = 500
  await assert.rejects(o.ask('team.get', { kind: 'week', day: '2026-12-03' }), /500/)
  const home = await o.ask('home.get', { fresh: true })
  assert.equal(home.today.calls.length, 2)
})

test('cash chart: the months only, from Statistiche', async () => {
  const o = await loggedIn()
  const c = await o.ask('cash.get', {})
  assert.deepEqual(c.months, [{ month: '2026-11', collected: 100, scheduled: 10, acquisition: 25, software: 3, netto: 72 }])
  assert.ok(!JSON.stringify(c).includes('Acme'))
  calls.length = 0
  await o.ask('cash.get', {})
  assert.equal(calls.length, 0)
})

test('a refused token: one new login and the call again', async () => {
  const o = await loggedIn()
  sales.reject.add('tok1')
  const home = await o.ask('home.get', { fresh: true })
  assert.equal(home.today.calls.length, 2)
  assert.equal(calls.filter((c) => c.path === '/api/auth/login').length, 1)
  assert.ok(calls.filter((c) => c.method === 'GET').at(-1).auth === 'Bearer tok2')
})

test('a token about to end is renewed before the call', async () => {
  sales.expiresIn = 30
  const o = fakeOrca()
  await o.ask('auth.login', { email: 'admin@example.com', password: PASSWORD })
  await o.ask('money.get', { view: '2026-12' })
  const get = calls.find((c) => c.path === '/api/admin/kpi/contabilita')
  assert.ok(sales.tokens >= 2)
  assert.notEqual(get.auth, 'Bearer tok1')
  assert.ok(calls.filter((c) => c.method === 'GET').every((c) => c.auth !== 'Bearer tok1'))
})

test('the stored password stops working: logged out, the panel told', async () => {
  const o = await loggedIn()
  sales.reject.add('tok1')
  sales.password = 'changed'
  const home = await o.ask('home.get', { fresh: true })
  assert.equal(home.auth.loggedIn, false)
  assert.equal(o.secrets.size, 0)
  assert.deepEqual(o.posts.at(-1), { event: 'auth.changed', payload: { loggedIn: false, email: null, canStore: true } })
  assert.equal(o.bar.at(-1).visible, false)
})

test('money: a month or all months, sums only, the view checked', async () => {
  const o = await loggedIn()
  const m = await o.ask('money.get', { view: '2026-12' })
  assert.equal(calls[0].query.month, '2026-12')
  assert.ok(!JSON.stringify(m).includes('Acme'))
  assert.deepEqual(m.rinnovi, { count: 0, value: 0 })
  await o.ask('money.get', { view: 'totale' })
  assert.equal(calls.at(-1).query.month, 'totale')
  await assert.rejects(o.ask('money.get', { view: '2026-13' }), (e) => e.code === 'invalid_params')
  assert.ok(isView('2026-01') && isView('totale') && !isView('12-2026') && !isView(null))
})

test('lead sheet: the lead and its Fathom evaluations, no transcript, no contact id in the log', async () => {
  const o = await loggedIn()
  const lead = await o.ask('lead.get', { contactId: 'k/1', dealId: null })
  assert.equal(calls[0].path, '/api/admin/kpi/calendar/lead/k%2F1')
  assert.equal(calls[1].path, '/api/admin/fathom/meetings/deal/11')
  assert.equal(lead.evaluations[0].interesse, 'CALDO')
  assert.ok(!JSON.stringify(lead).includes('secret transcript'))
  await assert.rejects(o.ask('lead.get', {}), (e) => e.code === 'invalid_params')
  // Fathom down: the sheet still opens, and says why the evaluations are missing.
  sales.status['/api/admin/fathom/meetings/deal/11'] = 503
  const again = await o.ask('lead.get', { contactId: 'k/1', dealId: null, fresh: true })
  assert.equal(again.evaluations.length, 0)
  assert.match(again.evaluationsError, /503/)
  assert.ok(o.logs.every((l) => !l.includes('k/1') && !l.includes('k%2F1')))
})

test('every 5 minutes: today, the day, the team period and the money last asked; the panel told', async () => {
  const o = await loggedIn()
  await o.ask('money.get', { view: '2026-11' })
  await o.ask('day.get', { day: '2026-01-15' })
  await o.ask('team.get', { kind: 'month', day: '2026-10-01' })
  calls.length = 0
  await refreshNow()
  const paths = calls.map((c) => c.path + '?' + new URLSearchParams(c.query))
  assert.ok(paths.some((p) => p.startsWith('/api/admin/kpi/calendar?') && !p.includes('2026-01-15')))
  assert.ok(paths.includes('/api/admin/kpi/calendar?from=2026-01-15&to=2026-01-15'))
  assert.ok(paths.includes('/api/admin/kpi/team?month=2026-10'))
  assert.ok(paths.includes('/api/admin/kpi/contabilita?month=2026-11'))
  assert.ok(paths.some((p) => p.startsWith('/api/admin/kpi/statistiche?')))
  assert.equal(o.posts.at(-1).event, 'data.updated')
})

test('logout forgets the account and hides the status bar; nothing secret in the log', async () => {
  const o = await loggedIn()
  await o.ask('home.get', {})
  const status = await o.ask('auth.logout')
  assert.deepEqual(status, { loggedIn: false, email: null, canStore: true })
  assert.equal(o.secrets.size, 0)
  assert.equal(o.bar.at(-1).visible, false)
  const home = await o.ask('home.get', {})
  assert.equal(home.today, null)
  const log = o.logs.join('\n')
  assert.ok(!log.includes(PASSWORD) && !log.includes('tok1') && !log.includes('Robin'))
})

test('an old login refused after a logout and a new login does not forget the new account', async () => {
  const o = await loggedIn()
  sales.reject.add('tok1')
  let release
  sales.hold = new Promise((r) => (release = r))
  const old = o.ask('home.get', { fresh: true })
  await new Promise((r) => setTimeout(r, 10))
  await o.ask('auth.logout')
  sales.password = 'new-pw-456'
  await o.ask('auth.login', { email: 'admin@example.com', password: 'new-pw-456' })
  release()
  await old.catch(() => null)
  assert.equal(o.secrets.get('vvs.password'), 'new-pw-456')
  assert.equal((await o.ask('auth.status')).loggedIn, true)
  // The new session reads on its own, not through a read of the old one.
  const home = await o.ask('home.get', {})
  assert.equal(home.today.calls.length, 2)
})

test('Sales unreachable: an Italian message for the panel, the detail only in the log', async () => {
  const o = await loggedIn()
  globalThis.fetch = async () => {
    throw Object.assign(new Error('fetch failed'), { name: 'TypeError' })
  }
  await assert.rejects(o.ask('money.get', { view: '2026-12', fresh: true }), (e) => e.message === 'Sales non risponde.' && e.code === 'unavailable')
  assert.ok(o.logs.some((l) => l.includes('fetch failed')))
})
