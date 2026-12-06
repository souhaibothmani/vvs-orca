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
    ...x
  }
}
const calls = [
  call(-5, 'DISCOVERY', 'Paolo Vinci', 'Elena Russo'),
  call(-3.5, 'DEMO', 'Sara Galli', 'Marco Ferri', { noShow: true }),
  call(-2.25, 'DISCOVERY', 'Andrea Neri', 'Elena Russo'),
  call(-0.25, 'DEMO', 'Chiara Longo', 'Elena Russo', { previousCall: { at: now - 12 * 24 * HOUR, type: 'DISCOVERY', noShow: false } }),
  call(1.5, 'DISCOVERY', 'Davide Costa', 'Marco Ferri'),
  call(2.5, 'ONBOARDING', 'Fabio Greco', 'Elena Russo'),
  call(4, 'DISCOVERY', 'Irene Bassi', 'Marco Ferri', { meetingUrl: null })
]
const counts = { DISCOVERY: 0, DEMO: 0, ONBOARDING: 0, RENEWAL: 0 }
for (const c of calls) counts[c.type]++
const goal = (x) => ({ calls: null, apptsSet: null, apptsShown: null, discos: null, demos: null, closes: null, revenue: null, ...x })
const actual = (x) => ({ calls: 0, apptsSet: 0, apptsShown: 0, discos: 0, demos: 0, closes: 0, revenue: 0, ...x })
const team = {
  month: MONTH,
  members: [
    { userId: 1, name: 'Marco Ferri', role: 'CLOSER', goal: goal({ closes: 6, demos: 12 }), actual: actual({ closes: 0, demos: 4 }), demosHeld: 2, demoNoShows: 2, discosHeld: 0, discoNoShows: 0 },
    { userId: 2, name: 'Giulia Conti', role: 'SETTER', goal: goal({ apptsSet: 40 }), actual: actual({ apptsSet: 5 }), demosHeld: 0, demoNoShows: 0, discosHeld: 3, discoNoShows: 1 },
    { userId: 3, name: 'Elena Russo', role: 'CLOSER', goal: goal({ closes: 6 }), actual: actual({ closes: 2, demos: 5 }), demosHeld: 5, demoNoShows: 1, discosHeld: 0, discoNoShows: 0 },
    { userId: 4, name: 'Luca Moretti', role: 'SETTER', goal: goal({ apptsSet: 40 }), actual: actual({ apptsSet: 30 }), demosHeld: 0, demoNoShows: 0, discosHeld: 8, discoNoShows: 2 },
    { userId: 5, name: 'Nadia Ricci', role: 'FULL_STACK', goal: goal(), actual: actual({ closes: 1, demos: 2, apptsSet: 6 }), demosHeld: 2, demoNoShows: 0, discosHeld: 4, discoNoShows: 1 }
  ],
  totals: { closes: 3, apptsSet: 41 },
  targets: { closes: 20, apptsSet: 140 },
  loadedAt: now - 2 * 60_000
}
const money = (view) =>
  view === 'totale'
    ? { view, firmato: 412000, firmatiCount: 97, rinnovi: { count: 9, value: 38500 }, fatturato: 268300, incassato: 231900, entratoNelMese: null, recuperato: null, daIncassare: 36400, mrr: { incassato: 120400, daIncassare: 18900 }, netto: 98700, quoteSoci: 42000, cassa: { residuoOggi: 61200, residuoAPagamentiFatti: 54800 }, loadedAt: now }
    : { view, firmato: 12400, firmatiCount: 7, rinnovi: { count: 1, value: 3600 }, fatturato: 12400, incassato: 8150, entratoNelMese: 9300, recuperato: 1150, daIncassare: 4250, mrr: { incassato: 3200, daIncassare: 1100 }, netto: 5900, quoteSoci: 2000, cassa: { residuoOggi: 21300, residuoAPagamentiFatti: 14800 }, loadedAt: now }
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
  'home.get': () => (loggedIn ? { auth: auth(), today: { day: DAY, calls, counts, total: calls.length, loadedAt: now - 2 * 60_000 }, team, errors: {} } : { auth: auth(), today: null, team: null, errors: {} }),
  'money.get': ({ view }) => money(view),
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
