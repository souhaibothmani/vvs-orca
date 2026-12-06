// The VVS panel: plain DOM in Orca's sandboxed frame. It talks only to the plugin's own worker
// (`orca.plugin.request`), which is the part that reads VVS Sales. Read-only: nothing here
// changes anything in Sales.
// Screens: Login -> Home (Oggi, Team, Soldi), and the lead sheet that slides over it.
import { flushKeptNow, keep, kept, loadKept } from './keep.js'
import * as L from './logic.js'

const SALES = 'https://sales.vvsgrowth.ai'
const STATS_URL = SALES + '/admin/statistics'
const TARGETS_URL = SALES + '/admin/targets'
/** Sales has no page per lead: the sheet opens the admin calendar, where the lead is one click away. */
const LEAD_URL = SALES + '/admin/calendar'

// ---------- icons (Lucide paths) ----------

const ICONS = {
  refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
  back: '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
  external: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
  mail: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
  video: '<path d="m16 13 5.22 3.48a.5.5 0 0 0 .78-.42V7.87a.5.5 0 0 0-.76-.43L16 10.5"/><rect x="2" y="6" width="14" height="12" rx="2"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>'
}

function icon(name, size = 16) {
  const span = document.createElement('span')
  span.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`
  return span.firstChild
}

/** h('div', { class, onclick, ...attrs }, ...children) */
function h(tag, props, ...children) {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue
    if (k === 'class') el.className = v
    else if (k === 'style' && typeof v === 'object') for (const [name, value] of Object.entries(v)) el.style.setProperty(name, value)
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v)
    else if (k === 'value') el.value = v
    else if (k === 'disabled') el.disabled = true
    else el.setAttribute(k, v === true ? '' : v)
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue
    el.append(c instanceof Node ? c : document.createTextNode(String(c)))
  }
  return el
}

// ---------- state ----------

const request = (name, input) => orca.plugin.request(name, input === undefined ? {} : JSON.parse(JSON.stringify(input)))

const S = {
  auth: null,
  home: null,
  homeError: null,
  loadingHome: false,
  /** The calls of the chosen day when it is not today (today's come with home.get). */
  day: null,
  dayError: null,
  loadingDay: false,
  team: null,
  teamError: null,
  cash: null,
  cashError: null,
  loadingTeam: false,
  showIdle: false,
  money: null,
  moneyError: null,
  loadingMoney: false,
  lead: null,
  leadError: null,
  loadingLead: false,
  login: { email: '', error: null, busy: false },
  confirmLogout: false
}

/** What a panel switch keeps (keep.js): the screen, the open call (ids only), the month. */
const view = () => (kept('totale') ? 'totale' : kept('month') || L.monthOf(L.romeDay(Date.now())))
const openCall = () => kept('open') || null
const todayDay = () => L.romeDay(Date.now())
/** The day shown in the first section: today, unless another one was chosen today. */
const currentDay = () => L.chosenDay(kept('day'), todayDay())
/** The team period: the week or month kept, else this week. */
function period() {
  const k = kept('period')
  if (k && (k.kind === 'week' || k.kind === 'month') && /^\d{4}-\d\d-\d\d$/.test(k.from || '')) return L.periodOf(k.kind, k.from)
  return L.periodOf('week', todayDay())
}
/** The calls of the shown day, when they are in. */
function shownDay() {
  const d = currentDay()
  if (d === todayDay()) return S.home?.today?.day === d ? S.home.today : null
  return S.day?.day === d ? S.day : null
}

function toast(text) {
  const t = h('div', { class: 'toast', role: 'status' }, text)
  document.body.append(t)
  setTimeout(() => t.remove(), 3500)
}

function openUrl(url) {
  if (!/^https?:\/\//i.test(url || '')) return
  Promise.resolve(orca.shell?.openExternal(url))
    .then((r) => {
      if (r && r.opened === false && r.reason !== 'cancelled') toast('Il link non si è aperto: clicca di nuovo.')
    })
    .catch(() => toast('Il link non si è aperto: clicca di nuovo.'))
}

const why = (e) => e?.message || 'errore sconosciuto'

// ---------- loading ----------

async function loadAuth() {
  try {
    S.auth = await request('auth.status')
  } catch (e) {
    S.auth = { loggedIn: false, email: null, canStore: true }
    S.login.error = why(e)
  }
}

async function loadHome(fresh = false) {
  if (!S.auth?.loggedIn) return
  S.loadingHome = true
  render()
  try {
    const home = await request('home.get', { fresh })
    S.auth = home.auth
    S.home = home
    S.homeError = null
  } catch (e) {
    S.homeError = why(e)
  } finally {
    S.loadingHome = false
  }
  if (!S.auth?.loggedIn) return render()
  render()
}

let dayAsk = 0
async function loadDay(fresh = false) {
  if (!S.auth?.loggedIn) return
  const d = currentDay()
  if (d === todayDay()) return loadHome(fresh)
  const ask = ++dayAsk
  S.loadingDay = true
  render()
  try {
    const t = await request('day.get', { day: d, fresh })
    if (ask !== dayAsk) return
    S.day = t
    S.dayError = null
  } catch (e) {
    if (ask !== dayAsk) return
    S.dayError = why(e)
  } finally {
    if (ask === dayAsk) S.loadingDay = false
  }
  render()
}

function setDay(d) {
  const today = todayDay()
  keep('day', d === today ? undefined : { day: d, on: today })
  keep('all', undefined)
  S.dayError = null
  render()
  void loadDay()
}

let teamAsk = 0
async function loadTeam(fresh = false) {
  if (!S.auth?.loggedIn) return
  const p = period()
  const ask = ++teamAsk
  S.loadingTeam = true
  render()
  try {
    const t = await request('team.get', { kind: p.kind, day: p.from, fresh })
    if (ask !== teamAsk) return
    S.team = t
    S.teamError = null
  } catch (e) {
    if (ask !== teamAsk) return
    S.teamError = why(e)
  } finally {
    if (ask === teamAsk) S.loadingTeam = false
  }
  render()
}

function setPeriod(p) {
  keep('period', { kind: p.kind, from: p.from })
  S.teamError = null
  render()
  void loadTeam()
}

async function loadCash(fresh = false) {
  if (!S.auth?.loggedIn) return
  try {
    S.cash = await request('cash.get', { fresh })
    S.cashError = null
  } catch (e) {
    S.cashError = why(e)
  }
  render()
}

let moneyAsk = 0
async function loadMoney(fresh = false) {
  if (!S.auth?.loggedIn) return
  const v = view()
  const ask = ++moneyAsk
  S.loadingMoney = true
  if (S.money?.view !== v) S.money = null
  render()
  try {
    const m = await request('money.get', { view: v, fresh })
    if (ask !== moneyAsk) return
    S.money = m
    S.moneyError = null
  } catch (e) {
    if (ask !== moneyAsk) return
    S.moneyError = why(e)
  } finally {
    if (ask === moneyAsk) S.loadingMoney = false
  }
  render()
}

let leadAsk = 0
async function loadLead(fresh = false) {
  const open = openCall()
  if (!open) return
  const ask = ++leadAsk
  if (!open.contactId && open.dealId == null) {
    S.lead = null
    S.leadError = 'Questa call non ha un lead collegato in Sales.'
    return render()
  }
  S.loadingLead = true
  if (S.lead && S.lead.contactId !== open.contactId) S.lead = null
  render()
  try {
    const lead = await request('lead.get', { contactId: open.contactId ?? null, dealId: open.dealId ?? null, fresh })
    if (ask !== leadAsk) return
    S.lead = lead
    S.leadError = null
  } catch (e) {
    if (ask !== leadAsk) return
    S.leadError = why(e)
  } finally {
    if (ask === leadAsk) S.loadingLead = false
  }
  render()
}

function refreshAll() {
  void loadHome(true)
  if (currentDay() !== todayDay()) void loadDay(true)
  void loadTeam(true)
  void loadMoney(true)
  void loadCash(true)
  if (openCall()) void loadLead(true)
}

// ---------- screens ----------

const root = document.getElementById('root')
/** The first screen after a start shows an open sheet in place, without the slide. */
let rendered = false

function render() {
  chartHover = null
  chart = null
  const homeScroll = root.querySelector('#home')?.scrollTop ?? kept('scroll') ?? 0
  const detailScroll = root.querySelector('#dbody')?.scrollTop ?? 0
  const sameLead = root.querySelector('.detail.on')?.dataset.id === openCall()?.id
  root.replaceChildren()
  if (!S.auth) {
    root.append(h('div', { class: 'device' }, h('div', { class: 'screen', id: 'home' }, h('p', { class: 'muted center' }, 'Carico…'))))
    return
  }
  if (!S.auth.loggedIn) {
    root.append(h('div', { class: 'device' }, loginScreen()))
    return
  }
  const open = openCall()
  const detail = h('div', { class: 'detail' + (open ? ' on' : ''), 'aria-hidden': open ? 'false' : 'true', 'data-id': open?.id ?? '' }, open ? detailScreen(open) : null)
  // A sheet opened now slides in; one already open stays where it is.
  if (open && !sameLead && rendered) detail.classList.add('enter')
  root.append(h('div', { class: 'device' }, homeScreen(), detail))
  // Before the scroll is put back: the chart's height is part of the page.
  watchChart()
  rendered = true
  const home = root.querySelector('#home')
  if (home) home.scrollTop = homeScroll
  const dbody = root.querySelector('#dbody')
  if (dbody && sameLead) dbody.scrollTop = detailScroll
  if (detail.classList.contains('enter')) requestAnimationFrame(() => requestAnimationFrame(() => detail.classList.remove('enter')))
}

function loginScreen() {
  const email = h('input', { type: 'email', id: 'email', autocomplete: 'username', 'aria-label': 'Email', placeholder: 'nome@vvsgrowth.com', value: S.login.email })
  const password = h('input', { type: 'password', id: 'password', autocomplete: 'current-password', 'aria-label': 'Password', placeholder: 'Password' })
  const submit = async (e) => {
    e.preventDefault()
    S.login.email = email.value
    S.login.busy = true
    S.login.error = null
    render()
    try {
      S.auth = await request('auth.login', { email: email.value, password: password.value })
      S.login = { email: '', error: null, busy: false }
      render()
      void loadHome()
      void loadTeam()
      void loadMoney()
      void loadCash()
    } catch (err) {
      S.login.busy = false
      S.login.error = why(err)
      render()
      document.getElementById('password')?.focus()
    }
  }
  const cannot = S.auth && S.auth.canStore === false
  const form = h(
    'form',
    { class: 'login', onsubmit: submit },
    h('span', { class: 'logo big' }, h('img', { src: 'logo.png', alt: 'VVS' })),
    h('h1', null, 'Entra in VVS Sales'),
    h('p', { class: 'muted' }, 'Usa il tuo account admin di Sales. Il pannello legge soltanto: non cambia niente in Sales.'),
    h('label', { for: 'email' }, 'Email'),
    email,
    h('label', { for: 'password' }, 'Password'),
    password,
    S.login.error ? h('p', { class: 'error', role: 'alert' }, S.login.error) : null,
    cannot ? h('p', { class: 'error' }, 'Orca non può custodire la password su questo computer: manca il portachiavi del sistema.') : null,
    h('button', { class: 'btn', type: 'submit', disabled: S.login.busy || cannot }, S.login.busy ? 'Entro…' : 'Entra'),
    h('p', { class: 'muted small' }, 'Email e password restano nei segreti di Orca, su questo computer.')
  )
  setTimeout(() => (S.login.email ? password : email).focus(), 0)
  return h('div', { class: 'screen', id: 'home' }, form)
}

function header() {
  const now = Date.now()
  const today = S.home?.today
  const day = today ? L.dayTitle(today.day) : L.dayTitle(L.romeDay(now))
  const updated = today ? L.updatedLabel(today.loadedAt, now) : ''
  const busy = S.loadingHome || S.loadingMoney
  return h(
    'div',
    { class: 'head' },
    h('span', { class: 'logo' }, h('img', { src: 'logo.png', alt: '' })),
    h('div', { class: 'grow' }, h('div', { class: 't' }, 'VVS', h('span', { class: 'd' }, day)), updated ? h('div', { class: 'd' }, updated) : null),
    h('button', { class: 'iconbtn' + (busy ? ' spin' : ''), 'aria-label': 'Aggiorna', title: 'Aggiorna', onclick: refreshAll }, icon('refresh')),
    S.confirmLogout
      ? h('button', { class: 'confirm', onclick: logout }, 'Esci?')
      : h(
          'button',
          {
            class: 'iconbtn',
            'aria-label': 'Esci',
            title: S.auth?.email ? `Esci da ${S.auth.email}` : 'Esci',
            onclick: () => {
              S.confirmLogout = true
              render()
              setTimeout(() => {
                S.confirmLogout = false
                render()
              }, 3000)
            }
          },
          icon('logout')
        )
  )
}

async function logout() {
  S.confirmLogout = false
  try {
    S.auth = await request('auth.logout')
  } catch (e) {
    toast(why(e))
  }
  S.home = S.money = S.lead = S.day = S.team = S.cash = null
  keep('open', undefined)
  render()
}

function homeScreen() {
  const screen = h('div', { class: 'screen', id: 'home', onscroll: (e) => keep('scroll', Math.round(e.target.scrollTop)) }, header())
  screen.append(todaySection(), teamSection(), moneySection())
  return screen
}

// ----- Oggi -----

function todaySection() {
  const now = Date.now()
  const today = todayDay()
  const d = currentDay()
  const data = shownDay()
  const err = d === today ? S.home?.error || (!S.home && S.homeError) : S.dayError
  const sec = h('section', { class: 'sec', 'aria-label': 'Call del giorno' })
  sec.append(
    h(
      'div',
      { class: 'sech day-h' },
      h('button', { class: 'iconbtn small', 'aria-label': 'Giorno prima', title: 'Giorno prima', onclick: () => setDay(L.addDays(d, -1)) }, icon('left', 14)),
      h('h3', null, h('button', { class: 'daytitle', title: d === today ? L.dayTitle(d) : 'Torna a oggi', onclick: () => setDay(today) }, L.dayLabel(d, today))),
      h('button', { class: 'iconbtn small', 'aria-label': 'Giorno dopo', title: 'Giorno dopo', onclick: () => setDay(L.addDays(d, 1)) }, icon('right', 14)),
      d !== today ? h('button', { class: 'toggle', onclick: () => setDay(today) }, 'Oggi') : null
    )
  )
  if (data) {
    const score = L.dayScore(data.calls)
    sec.append(
      h(
        'div',
        { class: 'day-sub' },
        h('span', null, L.todaySummary(data.calls, now)),
        score ? h('span', null, ' · voto medio ', h('span', { class: `vpill ${L.teamScoreClass(score.avg)}` }, score.avg), ` su ${score.n} call`) : null
      )
    )
    if (data.evaluationsError) sec.append(h('p', { class: 'error' }, `Valutazioni Fathom non lette: ${data.evaluationsError}`))
  }
  if (err) sec.append(h('p', { class: 'error' }, err))
  if (!data) {
    if (!err) sec.append(h('p', { class: 'muted' }, 'Carico le call…'))
    return sec
  }
  const chips = L.counters(data.counts)
  if (chips.length) sec.append(h('div', { class: 'counts' }, chips.map((c) => h('span', { class: 'count' }, h('b', null, c.n), ' ', c.label))))
  if (!data.calls.length) {
    sec.append(h('p', { class: 'muted' }, d === today ? 'Nessuna call di vendita oggi.' : 'Nessuna call di vendita in questo giorno.'))
    return sec
  }
  const all = !!kept('all')
  const win = all ? { rows: data.calls, hidden: 0 } : L.windowRows(data.calls, now)
  const list = h('div', { class: 'meetings' })
  for (const c of win.rows) list.append(callRow(c, now))
  sec.append(list)
  if (data.calls.length > L.ROWS)
    sec.append(
      h(
        'button',
        {
          class: 'more',
          onclick: () => {
            keep('all', all ? undefined : true)
            render()
          }
        },
        all ? 'Mostra meno ▴' : `Mostra ${win.hidden === 1 ? "l'altra" : `le altre ${win.hidden}`} ▾`
      )
    )
  return sec
}

function callRow(c, now) {
  const state = L.callState(c, now)
  const by = c.closerName || c.setterName
  return h(
    'button',
    {
      class: `meet${state === 'live' ? ' now' : ''}${state === 'ok' || state === 'no' ? ' past' : ''}`,
      'data-id': c.id,
      onclick: () => openSheet(c)
    },
    h('span', { class: 'h' }, c.time),
    h('span', { class: `tag ${c.type.toLowerCase()}` }, L.TAG[c.type]),
    h('span', { class: 'who' }, c.leadName, h('small', null, [by, c.calendarName && !by ? c.calendarName : null].filter(Boolean).join(' · ') || 'nessuno assegnato')),
    evalCell(c.evaluation),
    h('span', { class: `state ${state}`, title: L.STATE_NAME[state], 'aria-label': L.STATE_NAME[state] })
  )
}

/** The Fathom score and temperature of a call; an empty cell keeps the rows aligned. */
function evalCell(e) {
  if (!e) return h('span', { class: 'ev' })
  const temp = L.tempLabel(e.interesse)
  return h(
    'span',
    { class: 'ev', title: `Valutazione Fathom: ${e.score}/100${temp ? `, ${temp.toLowerCase()}` : ''}` },
    temp ? h('span', { class: `ttag ${L.tempClass(temp)}` }, temp) : null,
    // One call's score as Sales colours it (the lead sheet does the same); averages use the team rule.
    h('span', { class: `vpill ${L.scoreClass(e.score)}` }, e.score)
  )
}

function openSheet(c) {
  keep('open', { id: c.id, contactId: c.contactId, dealId: c.dealId })
  S.lead = null
  S.leadError = null
  render()
  void loadLead()
}

// ----- Team -----


function teamSection() {
  const today = todayDay()
  const p = period()
  const team = S.team && S.team.period.kind === p.kind && S.team.period.from === p.from ? S.team : null
  const sec = h('section', { class: 'sec', 'aria-label': 'Team' })
  const pace = L.periodPace(p, today)
  sec.append(
    h(
      'div',
      { class: 'sech money-h' },
      h('h3', null, 'Team'),
      h(
        'div',
        { class: 'seg', role: 'group', 'aria-label': 'Periodo' },
        ['week', 'month'].map((kind) =>
          h('button', { class: 'toggle' + (p.kind === kind ? ' on' : ''), 'aria-pressed': p.kind === kind ? 'true' : 'false', onclick: () => p.kind !== kind && setPeriod(L.periodOf(kind, today >= p.from && today <= p.to ? today : p.from)) }, kind === 'week' ? 'Settimana' : 'Mese')
        )
      )
    ),
    h(
      'div',
      { class: 'period-nav' },
      h('button', { class: 'iconbtn small', 'aria-label': 'Periodo prima', title: 'Periodo prima', onclick: () => setPeriod(L.shiftPeriod(p, -1)) }, icon('left', 14)),
      h('span', { class: 'month' }, L.periodLabel(p)),
      h('button', { class: 'iconbtn small', 'aria-label': 'Periodo dopo', title: 'Periodo dopo', onclick: () => setPeriod(L.shiftPeriod(p, 1)) }, icon('right', 14)),
      pace.pace > 0 && pace.pace < 1 ? h('span', { class: 'n' }, `giorno ${pace.day} di ${pace.days}`) : null
    )
  )
  if (S.teamError && !S.loadingTeam) sec.append(h('p', { class: 'error' }, S.teamError))
  if (!team) {
    if (!S.teamError || S.loadingTeam) sec.append(h('p', { class: 'muted' }, 'Carico il team…'))
    return sec
  }
  const v = L.teamView(team, today)
  if (team.scoresError) sec.append(h('p', { class: 'error' }, `Voti Fathom non letti: ${team.scoresError}`))
  const squad = L.squadRow(team, today)
  if (squad) sec.append(h('div', { class: 'squad' }, h('span', { class: `pill ${squad.level === 'ok' || squad.level === 'ahead' ? 'good' : squad.level}` }, squad.pill), ' ', squad.text))
  if (team.calendarError) sec.append(h('p', { class: 'error' }, `Calendario non letto, disco e demo svolte non disponibili: ${team.calendarError}`))
  if (v.squad || v.rows.length) sec.append(teamTable(v, team, today))
  if (!v.rows.length) sec.append(h('p', { class: 'muted' }, 'Nessuna attività in questo periodo.'))
  if (v.idle.length) {
    sec.append(
      h(
        'button',
        { class: 'more idle', 'aria-expanded': S.showIdle ? 'true' : 'false', onclick: () => ((S.showIdle = !S.showIdle), render()) },
        `Senza attività (${v.idle.length}) ${S.showIdle ? '▴' : '▾'}`
      )
    )
    if (S.showIdle) sec.append(h('div', { class: 'idle-list' }, v.idle.map((m) => `${m.name} (${L.ROLE_NAME[m.role] ?? m.role})`).join(' · ')))
  }
  return sec
}

/** The sort chosen by a click on a header (kept across panel switches); none = the most active first. */
const teamSort = () => {
  const k = kept('teamSort')
  return k && (k.key === 'name' || L.TEAM_COLUMNS.some((c) => c.key === k.key)) && (k.dir === 'asc' || k.dir === 'desc') ? k : null
}

/** The team as a table: the Squadra row first and always, then one row per person. */
function teamTable(v, team, today) {
  const sort = teamSort()
  const phrase = L.periodPhrase(team.period, today)
  const wrap = h('div', { class: 'kpi-wrap' })
  const tip = (el, text) => {
    el.addEventListener('mouseenter', () => showTableTip(wrap, el, text))
    el.addEventListener('mouseleave', () => hideTableTip(wrap))
    el.addEventListener('focus', () => showTableTip(wrap, el, text))
    el.addEventListener('blur', () => hideTableTip(wrap))
  }
  const headCell = (key, label, help, cls) => {
    const on = sort?.key === key
    const arrow = on ? (sort.dir === 'desc' ? ' ▾' : ' ▴') : ''
    const btn = h(
      'button',
      {
        class: 'sorter' + (on ? ' on' : ''),
        'aria-label': `${help.title}: ordina`,
        'data-key': key,
        onclick: () => {
          keep('teamSort', L.nextSort(sort, key))
          render()
          // The table was drawn again: the keyboard stays on the same header.
          root.querySelector(`.kpi-table .sorter[data-key="${key}"]`)?.focus({ preventScroll: true })
        }
      },
      label,
      arrow ? h('span', { class: 'arrow', 'aria-hidden': 'true' }, arrow) : null
    )
    tip(btn, [help.title, help.help])
    return h('th', { scope: 'col', class: cls, 'aria-sort': on ? (sort.dir === 'desc' ? 'descending' : 'ascending') : null }, btn)
  }
  const head = h('tr', null, headCell('name', 'Nome', L.NAME_HELP, 'who'), L.TEAM_COLUMNS.map((c) => headCell(c.key, c.head, c, 'num')))
  const body = h('tbody')
  const cells = (row) =>
    L.TEAM_COLUMNS.map((c) => {
      const td = numCell(c.key, row)
      tip(td, [L.cellPhrase(c.key, row, phrase)])
      return td
    })
  if (v.squad)
    body.append(
      h(
        'tr',
        { class: 'squad-row' },
        h('th', { scope: 'row', class: 'who' }, h('span', { class: 'nm' }, 'Squadra'), h('span', { class: 'role' }, v.squad.note)),
        cells({ ...v.squad, name: 'Squadra' })
      )
    )
  for (const r of L.sortRows(v.rows, sort))
    body.append(
      h(
        'tr',
        { class: r.flag ? `flag-${r.flag.level}` : null },
        h(
          'th',
          { scope: 'row', class: 'who' },
          h('span', { class: 'nm', title: r.name }, r.name),
          h('span', { class: 'role' }, L.ROLE_NAME[r.role] ?? r.role, r.flag ? h('span', { class: `flag ${r.flag.level}` }, ' · ', r.flag.text) : null)
        ),
        cells(r)
      )
    )
  wrap.append(
    h(
      'table',
      { class: 'kpi-table', 'aria-label': 'Numeri del team' },
      h('colgroup', null, h('col', { class: 'c-who' }), L.TEAM_COLUMNS.map(() => h('col', { class: 'c-num' }))),
      h('thead', null, head),
      body
    )
  )
  return wrap
}

function numCell(key, row) {
  const text = L.cellText(key, row)
  if (text === null) return h('td', { class: 'num empty', 'aria-label': 'nessun dato' }, '–')
  if (key === 'avg') return h('td', { class: 'num' }, h('span', { class: `vpill ${L.teamScoreClass(row.avg)}` }, text))
  return h('td', { class: 'num' }, text)
}

/** A tooltip of our own (the native one is slow and plain): under the cell, kept inside the table. */
function showTableTip(wrap, el, lines) {
  hideTableTip(wrap)
  const tip = h('div', { class: 'ttip', role: 'tooltip' }, h('b', null, lines[0]), lines[1] ? h('div', null, lines[1]) : null)
  wrap.append(tip)
  const box = wrap.getBoundingClientRect()
  const r = el.getBoundingClientRect()
  const w = tip.offsetWidth
  const left = Math.max(0, Math.min(box.width - w, r.left - box.left + r.width / 2 - w / 2))
  tip.style.left = `${left}px`
  tip.style.top = `${r.bottom - box.top + 4}px`
  // No room under it in the scrolling screen (the last rows): above.
  const view = wrap.closest('.screen')?.getBoundingClientRect() ?? { bottom: window.innerHeight }
  if (r.bottom + tip.offsetHeight + 8 > view.bottom) tip.style.top = `${r.top - box.top - tip.offsetHeight - 4}px`
}

function hideTableTip(wrap) {
  wrap.querySelectorAll('.ttip').forEach((t) => t.remove())
}

// ----- Soldi -----

function moneySection() {
  const v = view()
  const total = v === 'totale'
  const month = kept('month') || L.monthOf(L.romeDay(Date.now()))
  const move = (by) => {
    keep('month', L.shiftMonth(month, by))
    void loadMoney()
  }
  const sec = h('section', { class: 'sec', 'aria-label': 'Soldi' })
  sec.append(
    h(
      'div',
      { class: 'sech money-h' },
      h('h3', null, 'Soldi'),
      h(
        'div',
        { class: 'nav' },
        h('button', { class: 'iconbtn small', 'aria-label': 'Mese precedente', title: 'Mese precedente', disabled: total, onclick: () => move(-1) }, icon('left', 14)),
        h('span', { class: 'month' }, L.monthLabel(total ? 'totale' : month)),
        h('button', { class: 'iconbtn small', 'aria-label': 'Mese successivo', title: 'Mese successivo', disabled: total, onclick: () => move(1) }, icon('right', 14)),
        h(
          'button',
          {
            class: 'toggle' + (total ? ' on' : ''),
            'aria-pressed': total ? 'true' : 'false',
            title: 'Somma di tutti i mesi',
            onclick: () => {
              keep('totale', total ? undefined : true)
              void loadMoney()
            }
          },
          'Totale'
        )
      )
    )
  )
  if (S.moneyError && !S.loadingMoney) sec.append(h('p', { class: 'error' }, S.moneyError))
  const m = S.money?.view === v ? S.money : null
  if (!m) {
    if (!S.moneyError || S.loadingMoney) sec.append(h('p', { class: 'muted' }, `Carico ${L.monthLabel(v)}…`))
  } else {
    const tiles = L.moneyTiles(m)
    if (!tiles.length) sec.append(h('p', { class: 'muted' }, 'Sales non ha mandato numeri per questo periodo.'))
    else
      sec.append(
        h(
          'div',
          { class: 'tiles' },
          tiles.map((t) => h('div', { class: `tile${t.big ? ' big' : ''}${t.tone ? ' ' + t.tone : ''}`, 'data-k': t.key }, h('div', { class: 'l' }, t.label), h('div', { class: 'v' }, t.value), t.sub ? h('div', { class: 's' }, t.sub) : null))
        )
      )
  }
  sec.append(cashChart(total ? L.monthOf(todayDay()) : month, total))
  sec.append(h('button', { class: 'link', onclick: () => openUrl(STATS_URL) }, 'Apri Statistiche', icon('external', 13)))
  return sec
}

// ----- the cash chart -----

const SVG = 'http://www.w3.org/2000/svg'
function svgEl(tag, attrs, ...children) {
  const el = document.createElementNS(SVG, tag)
  for (const [k, v] of Object.entries(attrs || {})) if (v !== undefined && v !== null) el.setAttribute(k, String(v))
  for (const c of children) if (c) el.append(c instanceof Node ? c : document.createTextNode(String(c)))
  return el
}

/** Which month the pointer or the keyboard is on (a redraw drops it, with the tip). */
let chartHover = null

/**
 * "Andamento della cassa": the 6 months ending at `end`. Per month a green bar (collected, with
 * the part still due dotted on top), then acquisition cost, software and netto. Hover or focus a
 * month for its numbers; click it to choose that month above.
 */
function cashChart(end, total) {
  const box = h('div', { class: 'chart' }, h('div', { class: 'chart-h' }, 'Andamento della cassa', h('span', null, ' · ultimi 6 mesi')))
  if (S.cashError && !S.cash) {
    box.append(h('p', { class: 'error' }, S.cashError))
    return box
  }
  if (!S.cash) {
    box.append(h('p', { class: 'muted' }, 'Carico il grafico…'))
    return box
  }
  if (!S.cash.months.length) {
    box.append(h('p', { class: 'muted' }, 'Nessun dato di cassa da Sales.'))
    return box
  }
  const rows = L.cashWindow(S.cash.months, end)
  // Drawn after the screen is in place, at the width it really has (drawChart), and again on resize.
  const plot = h('div', { class: 'chart-plot' })
  chart = { plot, box, rows, end, total, drawn: 0 }
  box.append(plot)
  box.append(
    h(
      'div',
      { class: 'legend' },
      L.SERIES.map((x) => h('span', null, h('i', { class: `sw-${x.key}` }), x.label))
    )
  )
  return box
}

/** The chart on screen now: drawChart draws it at the plot's real width. */
let chart = null
let resizeTimer = null
const resizer = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
  // Debounced: a panel being dragged wider redraws once it stops.
  clearTimeout(resizeTimer)
  resizeTimer = setTimeout(() => drawChart(), 80)
}) : null

/** Watches the plot of the screen just drawn (a render makes a new one). */
function watchChart() {
  resizer?.disconnect()
  if (chart?.plot.isConnected) {
    drawChart()
    resizer?.observe(chart.plot)
  }
}

/**
 * The SVG at its real size in pixels (no viewBox scaling): the text keeps its size, the bars and
 * the gaps grow with the width.
 */
function drawChart() {
  if (!chart?.plot.isConnected) return
  const W = Math.floor(chart.plot.clientWidth)
  if (W < 210 || W === chart.drawn) return
  chart.drawn = W
  const { rows, end, total, box, plot } = chart
  const { top, bottom, ticks } = L.chartScale(rows)
  const { H, left, right, plotTop, plotBottom, groupW, barW, gap } = L.chartGeometry(W, rows.length)
  const y = (v) => plotTop + ((top - v) / (top - bottom)) * (plotBottom - plotTop)
  const svg = svgEl('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, class: 'chart-svg', role: 'group', 'aria-label': 'Andamento della cassa negli ultimi 6 mesi' })
  svg.append(
    svgEl('defs', null, svgEl('pattern', { id: 'due', width: 5, height: 5, patternUnits: 'userSpaceOnUse' }, svgEl('rect', { width: 5, height: 5, class: 'due-bg' }), svgEl('circle', { cx: 2.5, cy: 2.5, r: 1.1, class: 'due-dot' })))
  )
  for (const t of ticks) {
    svg.append(svgEl('line', { x1: left, x2: W - right, y1: y(t), y2: y(t), class: t === 0 ? 'axis zero' : 'axis' }))
    svg.append(svgEl('text', { x: left - 6, y: y(t) + 4, class: 'tick', 'text-anchor': 'end' }, L.shortEuro(t)))
  }
  const bar = (x, from, to, cls) => {
    const a = y(Math.max(from, to))
    const b = y(Math.min(from, to))
    return svgEl('rect', { x, y: a, width: barW, height: Math.max(b - a, to === from ? 0 : 1), class: cls, rx: Math.min(3, barW / 4) })
  }
  rows.forEach((r, i) => {
    const g0 = left + i * groupW
    const x0 = g0 + (groupW - barW * 4 - gap * 3) / 2
    const on = !total && r.month === end
    const grp = svgEl('g', { class: 'month' + (on ? ' on' : '') + (total ? ' all' : '') })
    grp.append(bar(x0, 0, r.collected, 'b-in'))
    if (r.scheduled > 0) grp.append(bar(x0, r.collected, r.collected + r.scheduled, 'b-due'))
    grp.append(bar(x0 + barW + gap, 0, r.acquisition, 'b-acq'))
    grp.append(bar(x0 + 2 * (barW + gap), 0, r.software, 'b-sw'))
    grp.append(bar(x0 + 3 * (barW + gap), 0, r.netto, 'b-net'))
    grp.append(svgEl('text', { x: g0 + groupW / 2, y: H - 7, class: 'tick' + (on ? ' on' : ''), 'text-anchor': 'middle' }, L.monthTick(r.month, i)))
    // The whole column answers the pointer and the keyboard.
    const hit = svgEl('rect', { x: g0, y: plotTop, width: groupW, height: H - plotTop, class: 'hit', tabindex: 0, role: 'button', 'aria-label': `${L.monthLabel(r.month)}: ${tipText(r)}` })
    const col = { from: g0, to: g0 + groupW, width: W }
    hit.addEventListener('mouseenter', () => showTip(box, r, col))
    hit.addEventListener('focus', () => showTip(box, r, col))
    hit.addEventListener('mouseleave', () => hideTip(box))
    hit.addEventListener('blur', () => hideTip(box))
    const choose = () => {
      chartHover = null
      keep('totale', undefined)
      keep('month', r.month)
      void loadMoney()
    }
    hit.addEventListener('click', choose)
    hit.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        choose()
      }
    })
    grp.append(hit)
    svg.append(grp)
  })
  // A tip open before the redraw would point at the old columns; a focused month keeps its focus.
  const focused = [...plot.querySelectorAll('.hit')].indexOf(document.activeElement)
  hideTip(box)
  plot.replaceChildren(svg)
  if (focused >= 0) svg.querySelectorAll('.hit')[focused]?.focus()
}

const tipText = (r) => L.SERIES.map((x) => `${x.label} ${L.euro(r[x.key])}`).join(', ')

/** Beside the month's column (left of it in the right half, right of it in the left half), so its bars stay in view. */
function showTip(box, r, col) {
  chartHover = { month: r.month, col }
  hideTip(box, true)
  const tip = h(
    'div',
    { class: 'tip', role: 'tooltip' },
    h('b', null, L.monthLabel(r.month)),
    L.SERIES.map((sr) => h('div', { class: 'tip-row' }, h('i', { class: `sw-${sr.key}` }), h('span', null, sr.label), h('span', { class: 'tip-v' }, L.euro(r[sr.key]))))
  )
  // In pixels of the drawing (drawn at its real width; a resize redraws and closes the tip).
  // On the side with more room; where neither has enough it may cover the column (it lets clicks through).
  const TIP = 170
  const x = col.from > col.width - col.to ? col.from - TIP - 2 : col.to + 2
  tip.style.left = `${Math.max(0, Math.min(col.width - TIP, x))}px`
  box.querySelector('.chart-plot')?.append(tip)
}

function hideTip(box, keepHover) {
  if (!keepHover) chartHover = null
  box.querySelectorAll('.tip').forEach((t) => t.remove())
}

// ----- the lead sheet -----

function closeSheet() {
  keep('open', undefined)
  leadAsk++
  S.lead = null
  S.leadError = null
  render()
}

function detailScreen(open) {
  const now = Date.now()
  const call = shownDay()?.calls.find((c) => c.id === open.id) || S.home?.today?.calls.find((c) => c.id === open.id) || null
  const lead = S.lead && (S.lead.contactId === (open.contactId ?? null) || (!open.contactId && S.lead.dealId === open.dealId)) ? S.lead : null
  const title = call ? `${L.TAG[call.type]} · ${call.time}` : 'Lead'
  const head = h(
    'div',
    { class: 'head' },
    h('button', { class: 'iconbtn', id: 'back', 'aria-label': 'Indietro', title: 'Indietro', onclick: closeSheet }, icon('back')),
    h('div', { class: 't grow' }, title),
    h('button', { class: 'iconbtn' + (S.loadingLead ? ' spin' : ''), 'aria-label': 'Aggiorna la scheda', title: 'Aggiorna la scheda', onclick: () => void loadLead(true) }, icon('refresh')),
    h('button', { class: 'iconbtn', 'aria-label': 'Apri in Sales', title: 'Apri in Sales', onclick: () => openUrl(LEAD_URL) }, icon('external'))
  )
  const body = h('div', { class: 'screen', id: 'dbody' })
  const name = lead?.name || call?.leadName || 'Lead'
  // Who and how to reach them.
  const top = h('section', { class: 'sec' }, h('h2', { class: 'dname' }, name))
  const chips = []
  if (call) chips.push(h('span', { class: 'chip' }, L.TYPE_NAME[call.type]))
  if (lead?.stage) chips.push(h('span', { class: 'chip gold' }, lead.stage))
  if (lead?.source || call?.source) chips.push(h('span', { class: 'chip' }, lead?.source || call.source))
  if (chips.length) top.append(h('div', { class: 'chips' }, chips))
  if (lead && (lead.phone || lead.email))
    top.append(
      h(
        'div',
        { class: 'contact' },
        lead.phone ? h('div', null, icon('phone', 13), h('span', { class: 'sel' }, lead.phone)) : null,
        lead.email ? h('div', null, icon('mail', 13), h('span', { class: 'sel' }, lead.email)) : null
      )
    )
  if (call) top.append(appointmentCard(call, now))
  body.append(top)
  if (S.leadError) body.append(h('section', { class: 'sec' }, h('p', { class: 'error' }, S.leadError)))
  if (!lead) {
    if (!S.leadError) body.append(h('section', { class: 'sec' }, h('p', { class: 'muted' }, 'Carico la scheda…')))
    return [head, body]
  }
  body.append(dealSection(lead), evaluationsSection(lead, now), notesSection(lead, now))
  if (lead.appointments.length) body.append(historySection(lead, now))
  return [head, body]
}

function appointmentCard(call, now) {
  const by = call.closerName ? ` · ${call.closerName}` : ''
  return h(
    'div',
    { class: 'appt' },
    h('div', null, h('b', null, L.TYPE_NAME[call.type]), ` · ${L.whenLabel(call.start, now)}${by}`),
    call.calendarName ? h('div', { class: 'cal' }, call.calendarName) : null,
    call.meetingUrl ? h('button', { class: 'btn', onclick: () => openUrl(call.meetingUrl) }, icon('video', 14), 'Entra nella call') : null,
    call.previousCall ? h('div', { class: 'prev' }, 'Call precedente: ', L.previousLine(call.previousCall, now)) : null
  )
}

const dash = (v) => (v === null || v === undefined || v === '' ? 'non indicato' : v)

function dealSection(lead) {
  const kv = (label, value, wide) => h('div', { class: wide ? 'wide' : null }, h('div', { class: 'l' }, label), h('div', { class: 'v' }, value))
  const now = Date.now()
  const noDeal = lead.contractSent === null
  return h(
    'section',
    { class: 'sec' },
    h('div', { class: 'sech' }, h('h3', null, 'Trattativa')),
    noDeal
      ? h('p', { class: 'muted' }, 'Nessuna trattativa collegata in Sales.')
      : h(
          'div',
          { class: 'kv' },
          kv('Setter', dash(lead.setterName)),
          kv('Closer', dash(lead.closerName)),
          kv('Fonte', dash(lead.source), true),
          kv('Appuntamento', lead.apptAt ? L.shortDateTime(lead.apptAt, now) : 'non fissato'),
          kv('Demo', lead.demoAt ? L.shortDateTime(lead.demoAt, now) : 'non fissata'),
          kv('Contratto', lead.contractSent ? 'Inviato' : 'Non inviato'),
          kv('Giorni in incubazione', lead.incubationDays ?? 'non calcolati'),
          kv('Totale', L.euro(lead.totalValue ?? 0)),
          kv('Incassato', L.euro(lead.cashCollected ?? 0))
        )
  )
}

function evaluationsSection(lead, now) {
  const sec = h('section', { class: 'sec' }, h('div', { class: 'sech' }, h('h3', null, 'Valutazioni Fathom'), h('span', { class: 'n' }, lead.evaluations.length)))
  if (lead.evaluationsError) sec.append(h('p', { class: 'error' }, `Valutazioni non lette: ${lead.evaluationsError}`))
  if (!lead.evaluations.length) {
    if (!lead.evaluationsError) sec.append(h('p', { class: 'muted' }, 'Ancora nessuna call registrata. La valutazione arriva dopo la call.'))
    return sec
  }
  for (const e of lead.evaluations) {
    const temp = L.tempClass(e.interesse)
    sec.append(
      h(
        'div',
        { class: 'eval' },
        h(
          'div',
          { class: 'top' },
          h('b', null, e.title || 'Call registrata'),
          e.at ? h('span', { class: 'when' }, L.shortDateTime(e.at, now)) : null,
          e.interesse ? h('span', { class: `temp ${temp}` }, e.interesse) : null,
          e.score !== null ? h('span', { class: `score ${L.scoreClass(e.score)}` }, `${e.score}/100`) : null
        ),
        e.sintesi ? h('p', null, e.sintesi) : null,
        e.prossimoPasso ? h('p', { class: 'next' }, h('b', null, 'Prossimo passo: '), e.prossimoPasso) : null,
        e.shareUrl ? h('button', { class: 'link', onclick: () => openUrl(e.shareUrl) }, 'Apri registrazione Fathom', icon('external', 12)) : null
      )
    )
  }
  return sec
}

function notesSection(lead, now) {
  const sec = h('section', { class: 'sec' }, h('div', { class: 'sech' }, h('h3', null, 'Note')))
  if (!lead.notes.length) {
    sec.append(h('p', { class: 'muted' }, 'Ancora nessuna nota su questo lead.'))
    return sec
  }
  for (const n of lead.notes)
    sec.append(
      h(
        'div',
        { class: 'note' },
        h('div', { class: 'note-h' }, L.NOTE_KIND[n.kind] ?? 'Nota', [n.author, n.at ? L.shortDateTime(n.at, now) : null].filter(Boolean).length ? h('span', null, ' · ', [n.author, n.at ? L.shortDateTime(n.at, now) : null].filter(Boolean).join(' · ')) : null),
        h('div', { class: 'note-t sel' }, n.text)
      )
    )
  return sec
}

function historySection(lead, now) {
  return h(
    'section',
    { class: 'sec' },
    h('div', { class: 'sech' }, h('h3', null, 'Tutte le call del lead')),
    lead.appointments.map((a) =>
      h(
        'div',
        { class: 'hist' + (a.cancelled ? ' gone' : '') },
        h('span', null, L.TYPE_NAME[a.type] ?? a.type),
        h('span', { class: 'muted' }, a.at ? L.shortDateTime(a.at, now) : ''),
        h('span', { class: 'muted' }, a.cancelled ? 'annullata' : a.noShow ? 'buca' : a.active ? 'attiva' : '')
      )
    )
  )
}

// ---------- start ----------

orca.plugin.on('data.updated', () => {
  void loadHome()
  if (currentDay() !== todayDay()) void loadDay()
  void loadTeam()
  void loadMoney()
  void loadCash()
})
orca.plugin.on('auth.changed', (auth) => {
  S.auth = auth
  if (!auth?.loggedIn) {
    S.home = S.money = S.lead = S.day = S.team = S.cash = null
    keep('open', undefined)
  }
  render()
})
// The states and "aggiornato N min fa" move with the clock, with no new read.
let seenDay = todayDay()
setInterval(() => {
  // Past midnight: "Oggi" is the new day (a day chosen yesterday is dropped by chosenDay).
  if (todayDay() !== seenDay) {
    seenDay = todayDay()
    void loadHome()
    void loadTeam()
    void loadMoney()
    void loadCash()
  }
  if (document.visibilityState === 'visible' && !document.activeElement?.matches?.('input')) render()
}, 60_000)
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && openCall()) closeSheet()
})
window.addEventListener('pagehide', () => flushKeptNow())

await loadKept()
await loadAuth()
render()
if (S.auth?.loggedIn) {
  void loadHome()
  if (currentDay() !== todayDay()) void loadDay()
  void loadTeam()
  void loadMoney()
  void loadCash()
  if (openCall()) void loadLead()
}
