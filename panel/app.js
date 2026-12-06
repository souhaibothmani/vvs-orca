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
  void loadMoney(true)
  if (openCall()) void loadLead(true)
}

// ---------- screens ----------

const root = document.getElementById('root')
/** The first screen after a start shows an open sheet in place, without the slide. */
let rendered = false

function render() {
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
      void loadMoney()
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
  S.home = S.money = S.lead = null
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
  const today = S.home?.today
  const err = S.home?.errors?.today || (!S.home && S.homeError)
  const sec = h('section', { class: 'sec', 'aria-label': 'Oggi' })
  sec.append(h('div', { class: 'sech' }, h('h3', null, 'Oggi'), today ? h('span', { class: 'n' }, L.todaySummary(today.calls, now)) : null))
  if (err) sec.append(h('p', { class: 'error' }, err))
  if (!today) {
    if (!err) sec.append(h('p', { class: 'muted' }, 'Carico le call di oggi…'))
    return sec
  }
  const chips = L.counters(today.counts)
  if (chips.length) sec.append(h('div', { class: 'counts' }, chips.map((c) => h('span', { class: 'count' }, h('b', null, c.n), ' ', c.label))))
  if (!today.calls.length) {
    sec.append(h('p', { class: 'muted' }, 'Nessuna call di vendita oggi.'))
    return sec
  }
  const all = !!kept('all')
  const win = all ? { rows: today.calls, hidden: 0 } : L.windowRows(today.calls, now)
  const list = h('div', { class: 'meetings' })
  for (const c of win.rows) list.append(callRow(c, now))
  sec.append(list)
  if (today.calls.length > L.ROWS)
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
    h('span', { class: `state ${state}`, title: L.STATE_NAME[state], 'aria-label': L.STATE_NAME[state] })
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
  const now = Date.now()
  const team = S.home?.team
  const err = S.home?.errors?.team
  const month = team?.month ?? L.monthOf(L.romeDay(now))
  const sec = h('section', { class: 'sec', 'aria-label': 'Team' })
  const pace = L.paceOf(month, L.romeDay(now))
  sec.append(h('div', { class: 'sech' }, h('h3', null, `Team · ${L.monthName(month)}`), h('span', { class: 'n' }, `giorno ${pace.day} di ${pace.days} · ${Math.round(pace.pace * 100)}%`)))
  if (err) sec.append(h('p', { class: 'error' }, err))
  if (!team) {
    if (!err) sec.append(h('p', { class: 'muted' }, 'Carico il team…'))
    return sec
  }
  const today = L.romeDay(now)
  const squad = L.squadRow(team, today)
  if (squad) sec.append(personRow({ name: 'Squadra', role: 'obiettivo del team', ...squad }, 'squad'))
  const { rows, noGoal } = L.teamRows(team, today)
  for (const r of rows) sec.append(personRow({ ...r, role: L.ROLE_NAME[r.role] ?? r.role }))
  if (noGoal.length) {
    sec.append(
      h(
        'div',
        { class: 'nogoal' },
        h('div', { class: 'nogoal-h' }, rows.length ? `Senza obiettivo per ${L.monthName(month)}` : `Nessuno ha un obiettivo per ${L.monthName(month)}`, h('button', { class: 'linkish', onclick: () => openUrl(TARGETS_URL) }, 'Imposta in Sales', icon('external', 11)))
      )
    )
    for (const r of noGoal) sec.append(personRow({ ...r, role: L.ROLE_NAME[r.role] ?? r.role }, 'plain'))
  }
  if (!rows.length && !noGoal.length && !squad) sec.append(h('p', { class: 'muted' }, 'Nessuno nel team questo mese.'))
  return sec
}

function personRow(r, kind) {
  return h(
    'div',
    { class: 'person' + (kind ? ` ${kind}` : '') },
    h('div', { class: 'nm' }, r.name, r.role ? h('span', { class: 'role' }, r.role) : null),
    r.pill ? h('span', { class: `pill ${r.level === 'ahead' ? 'good' : r.level === 'ok' ? 'good' : r.level}` }, r.pill) : h('span'),
    h('div', { class: 'why' }, r.why),
    r.pill ? h('div', { class: 'pace', title: 'La riga chiara è dove dovrebbe essere oggi' }, h('i', { class: r.level, style: { width: `${Math.round(r.fill * 1000) / 10}%` } }), h('u', { style: { left: `${Math.round(r.marker * 1000) / 10}%` } })) : null
  )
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
  sec.append(h('button', { class: 'link', onclick: () => openUrl(STATS_URL) }, 'Apri Statistiche', icon('external', 13)))
  return sec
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
  const call = S.home?.today?.calls.find((c) => c.id === open.id) || null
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
  void loadMoney()
})
orca.plugin.on('auth.changed', (auth) => {
  S.auth = auth
  if (!auth?.loggedIn) {
    S.home = S.money = S.lead = null
    keep('open', undefined)
  }
  render()
})
// The states and "aggiornato N min fa" move with the clock, with no new read.
setInterval(() => {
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
  void loadMoney()
  if (openCall()) void loadLead()
}
