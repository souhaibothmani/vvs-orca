// Stand-in for Orca's frame shell and the plugin worker, for dev/check.mjs only (never shipped:
// the manifest's panel entry is panel/index.html). `#login` starts logged out.
// Every name, company, number and link here is invented.
const ROME = 'Europe/Rome'
const now = Date.now()
const parts = (ms) => Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: ROME, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms)).filter((p) => p.type !== 'literal').map((p) => [p.type, p.value]))
const p = parts(now)
const DAY = `${p.year}-${p.month}-${p.day}`
const MONTH = DAY.slice(0, 7)
const HOUR = 3_600_000
// Calls placed around now, so the rows show some over, one live and some to come.
const at = (hoursFromNow) => Math.round((now + hoursFromNow * HOUR) / 900_000) * 900_000
const hhmm = (ms) => {
  const x = parts(ms)
  return `${x.hour}:${x.minute}`
}
let n = 0
const call = (h, type, leadName, closerName, x = {}) => {
  const start = at(h)
  return {
    id: 'ev' + ++n,
    type,
    start,
    end: start + (type === 'DEMO' ? 60 : 30) * 60_000,
    time: hhmm(start),
    leadName,
    closerName,
    setterName: 'Luca Moretti',
    calendarName: type === 'DEMO' ? 'Demo strategica VVS' : type === 'ONBOARDING' ? 'Onboarding cliente' : 'Discovery call VVS',
    meetingUrl: 'https://meet.example.com/abc-defg-hij',
    contactId: 'c' + n,
    dealId: 100 + n,
    source: 'Audit LinkedIn Aziendale 2.0',
    noShow: false,
    previousCall: null,
    evaluation: null,
    ...x
  }
}
const calls = [
  call(-5, 'DISCOVERY', 'Paolo Vinci', 'Elena Russo', { evaluation: { score: 82, interesse: 'CALDO' } }),
  call(-3.5, 'DEMO', 'Sara Galli', 'Marco Ferri', { noShow: true }),
  call(-2.25, 'DISCOVERY', 'Andrea Neri', 'Elena Russo', { evaluation: { score: 58, interesse: 'TIEPIDO' } }),
  call(-0.25, 'DEMO', 'Chiara Longo', 'Elena Russo', { previousCall: { at: now - 12 * 24 * HOUR, type: 'DISCOVERY', noShow: false } }),
  call(1.5, 'DISCOVERY', 'Davide Costa', 'Marco Ferri'),
  call(2.5, 'ONBOARDING', 'Fabio Greco', 'Elena Russo'),
  call(4, 'DISCOVERY', 'Irene Bassi', 'Marco Ferri', { meetingUrl: null })
]
const counts = { DISCOVERY: 0, DEMO: 0, ONBOARDING: 0, RENEWAL: 0 }
for (const c of calls) counts[c.type]++
const DAY_MS = 86_400_000
const addDays = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * DAY_MS).toISOString().slice(0, 10)
const stats = (x) => ({ calls: 0, apptsSet: 0, demosHeld: 0, demoNoShows: 0, discosHeld: 0, discoNoShows: 0, closes: 0, demosWon: 0, scored: 0, scoreSum: 0, ...x })
const person = (userId, name, role, x) => ({ userId, name, role, goal: null, actual: null, ...stats(x) })
const team = ({ kind, day }) => {
  const from = kind === 'month' ? day.slice(0, 8) + '01' : day
  const to = kind === 'month' ? new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7), 0)).toISOString().slice(0, 10) : addDays(day, 6)
  const k = kind === 'month' ? 4 : 1
  const members = [
    person(1, 'Marco Ferri', 'CLOSER', { demosHeld: 4 * k, demoNoShows: 2, closes: 0, demosWon: 0, scored: 4 * k, scoreSum: 4 * k * 52 }),
    person(2, 'Elena Russo', 'CLOSER', { demosHeld: 5 * k, demoNoShows: 1, closes: 2 * k, demosWon: 2 * k, scored: 6 * k, scoreSum: 6 * k * 81 }),
    person(3, 'Giulia Conti', 'SETTER', { apptsSet: 9 * k, discosHeld: 6 * k, discoNoShows: 3 }),
    person(4, 'Luca Moretti', 'SETTER', { apptsSet: 14 * k, discosHeld: 11 * k, discoNoShows: 2 }),
    person(5, 'Nadia Ricci', 'FULL_STACK', { apptsSet: 3 * k, demosHeld: 2 * k, closes: 1 * k, demosWon: 1 * k, scored: 2 * k, scoreSum: 2 * k * 70 }),
    person(6, 'Paolo Sala', 'FULL_STACK', { demosHeld: 4 * k, closes: 1, demosWon: 1, scored: 5 * k, scoreSum: 5 * k * 66 }),
    person(7, 'Rita Bianchi', 'SETTER', {}),
    person(8, 'Tommaso Villa', 'FULL_STACK', {}),
    person(9, 'Sofia Marino', 'FULL_STACK', {})
  ]
  const totals = stats({})
  for (const m of members) for (const key of Object.keys(totals)) totals[key] += m[key]
  return { period: { kind, from, to }, members, totals, targets: kind === 'month' ? { closes: 20, apptsSet: 140 } : null, scoresError: null, loadedAt: now - 2 * 60_000 }
}
const money = (view) =>
  view === 'totale'
    ? { view, firmato: 412000, firmatiCount: 97, rinnovi: { count: 9, value: 38500 }, fatturato: 268300, incassato: 231900, entratoNelMese: null, recuperato: null, daIncassare: 36400, mrr: { incassato: 120400, daIncassare: 18900 }, loadedAt: now }
    : { view, firmato: 12400, firmatiCount: 7, rinnovi: { count: 1, value: 3600 }, fatturato: 12400, incassato: 8150, entratoNelMese: 9300, recuperato: 1150, daIncassare: 4250, mrr: { incassato: 3200, daIncassare: 1100 }, loadedAt: now }
// Six months of invented cash, ending this month; one with a negative netto.
const cash = () => {
  const out = []
  const [y, m] = MONTH.split('-').map(Number)
  const rows = [
    [14200, 0, 5200, 700],
    [18900, 0, 6100, 750],
    [11800, 0, 12400, 820],
    [21500, 600, 7300, 900],
    [24800, 1900, 8200, 900],
    [9300, 4250, 3900, 950]
  ]
  rows.forEach(([collected, scheduled, acquisition, software], i) => {
    const d = new Date(Date.UTC(y, m - 1 - (rows.length - 1 - i), 1))
    out.push({ month: d.toISOString().slice(0, 7), collected, scheduled, acquisition, software, netto: collected - acquisition - software })
  })
  return { months: out, loadedAt: now }
}
const lead = ({ contactId, dealId }) => {
  const c = calls.find((x) => x.contactId === contactId) ?? calls[3]
  const demo = c.type === 'DEMO'
  return {
    contactId,
    dealId,
    name: c.leadName,
    phone: '+39 333 000 0000',
    email: c.leadName.split(' ')[0].toLowerCase() + '@esempio.it',
    stage: demo ? 'Demo prenotata' : 'Discovery prenotata',
    source: c.source,
    setterName: 'Luca Moretti',
    closerName: c.closerName,
    apptAt: now - 12 * 24 * HOUR,
    demoAt: demo ? c.start : null,
    contractSent: false,
    incubationDays: demo ? 12 : null,
    totalValue: 0,
    cashCollected: 0,
    appointments: demo
      ? [
          { type: 'DEMO', at: c.start, calendarName: 'Demo strategica VVS', cancelled: false, noShow: false, active: true },
          { type: 'DISCOVERY', at: now - 12 * 24 * HOUR, calendarName: 'Discovery call VVS', cancelled: false, noShow: false, active: false }
        ]
      : [],
    evaluations: demo
      ? [
          { title: 'Discovery', at: now - 12 * 24 * HOUR, interesse: 'CALDO', score: 82, sintesi: 'Azienda di automazione con vendite lunghe e basate sulla fiducia. Bisogni chiari, KPI definiti, accordo per una proposta su misura.', prossimoPasso: 'Demo della proposta oggi.', shareUrl: 'https://fathom.example.com/share/abc' },
          { title: 'Primo contatto', at: now - 18 * 24 * HOUR, interesse: 'TIEPIDO', score: 61, sintesi: 'Interesse alto, budget non ancora deciso. Chiede casi simili nel suo settore.', prossimoPasso: null, shareUrl: null }
        ]
      : [],
    evaluationsError: null,
    notes: demo ? [{ kind: 'setter', author: 'Luca Moretti', at: null, text: 'Ruolo in azienda: titolare\nPunto di dolore: pochi contatti in entrata' }] : [],
    loadedAt: now
  }
}
let loggedIn = !location.hash.includes('login')
const auth = () => ({ loggedIn, email: loggedIn ? 'admin@esempio.it' : null, canStore: true })
const fail = (code, message) => Object.assign(new Error(message), { code })
const answers = {
  'auth.status': () => auth(),
  'auth.login': ({ email, password }) => {
    if (password !== 'giusta') throw fail('not_permitted', 'Email o password sbagliate.')
    loggedIn = true
    return auth()
  },
  'auth.logout': () => ((loggedIn = false), auth()),
  'home.get': () => (loggedIn ? { auth: auth(), today: { day: DAY, calls, counts, total: calls.length, evaluationsError: null, loadedAt: now - 2 * 60_000 }, error: null } : { auth: auth(), today: null, error: null }),
  // Another day: the same calls moved to it, a few less.
  'day.get': ({ day }) => {
    const shift = (Date.parse(day + 'T12:00:00Z') - Date.parse(DAY + 'T12:00:00Z'))
    const moved = calls.slice(0, 5).map((c) => ({ ...c, id: c.id + day, start: c.start + shift, end: c.end + shift, noShow: shift < 0 && c.noShow }))
    const n = { DISCOVERY: 0, DEMO: 0, ONBOARDING: 0, RENEWAL: 0 }
    for (const c of moved) n[c.type]++
    return { day, calls: moved, counts: n, total: moved.length, evaluationsError: null, loadedAt: now }
  },
  'team.get': (x) => team(x),
  'money.get': ({ view }) => money(view),
  'cash.get': () => cash(),
  'lead.get': (x) => lead(x)
}
const handlers = {}
window.__calls = []
window.orca = {
  plugin: {
    request: async (name, input) => {
      window.__calls.push({ name, input: structuredClone(input ?? null) })
      await new Promise((r) => setTimeout(r, 20))
      if (!answers[name]) throw fail('unknown_method', name)
      return structuredClone(await answers[name](input ?? {}))
    },
    on: (e, fn) => ((handlers[e] ||= []).push(fn), { dispose() {} })
  },
  storage: {
    get: async (k) => JSON.parse(sessionStorage.getItem('orca.' + k) ?? 'null'),
    set: async (k, v) => sessionStorage.setItem('orca.' + k, JSON.stringify(v)),
    delete: async (k) => sessionStorage.removeItem('orca.' + k)
  },
  shell: { openExternal: async (url) => ((window.__opened = (window.__opened || []).concat([url])), { opened: true }) }
}
window.__emit = (e, payload) => (handlers[e] || []).forEach((fn) => fn(payload))
