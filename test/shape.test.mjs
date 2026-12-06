// src/shape.ts: what the Sales API answers -> what the panel shows (and nothing more).
// Invented data only.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { countCalls, htmlToText, romeDay, setterNotesText, statusItem, toCalls, toLead, toMoney, toMs, toMsUtc, toTeam, toToday } from '../src/shape.ts'

test('date-times: with an offset as sent, without one in Italian time (winter and summer)', () => {
  assert.equal(toMs('2026-12-06T09:00:00+01:00'), Date.UTC(2026, 11, 6, 8, 0))
  assert.equal(toMs('2026-12-06T09:00:00'), Date.UTC(2026, 11, 6, 8, 0))
  assert.equal(toMs('2026-07-06T09:00:00'), Date.UTC(2026, 6, 6, 7, 0))
  assert.equal(toMs('2026-11-24T10:00:00.123Z'), Date.UTC(2026, 10, 24, 10, 0, 0, 123))
  assert.equal(toMs('2026-12-06'), Date.UTC(2026, 11, 5, 23, 0))
  assert.equal(toMs('nope'), null)
  assert.equal(toMs(null), null)
  assert.equal(romeDay(Date.UTC(2026, 11, 6, 23, 30)), '2026-12-07')
  // Fathom's times are stored in UTC without the offset.
  assert.equal(toMsUtc('2026-12-06T09:00:00'), Date.UTC(2026, 11, 6, 9, 0))
  assert.equal(toMsUtc('2026-12-06T09:00:00+01:00'), Date.UTC(2026, 11, 6, 8, 0))
  assert.equal(toMsUtc(null), null)
})

const event = (x) => ({
  id: 'e1',
  calendarId: 'cal1',
  calendarName: 'Discovery call VVS',
  type: 'DISCOVERY',
  title: 'Discovery con Robin Vale',
  startTime: '2026-12-06T09:00:00+01:00',
  endTime: '2026-12-06T09:30:00+01:00',
  status: 'confirmed',
  meetingUrl: 'https://meet.example.com/abc',
  contactId: 'k1',
  closerId: 7,
  closerName: 'Pat Smith',
  setterId: null,
  setterName: null,
  dealId: 11,
  leadName: 'Robin Vale',
  source: 'Webinar',
  discoveryOutcome: null,
  demoOutcome: null,
  noShow: false,
  previousCall: null,
  hasNotes: false,
  ...x
})

test('calls: INTERNAL left out, sorted, no-show from the flag or the status, previous call read', () => {
  const calls = toCalls({
    events: [
      event({ id: 'e3', type: 'DEMO', startTime: '2026-12-06T15:00:00+01:00', endTime: '2026-12-06T16:00:00+01:00', previousCall: { startAt: '2026-11-24T10:00:00', type: 'DISCOVERY', noShow: false } }),
      event({ id: 'e2', type: 'INTERNAL' }),
      event({ id: 'e1' }),
      event({ id: 'e4', type: 'RENEWAL', status: 'noshow', leadName: null, meetingUrl: 'javascript:alert(1)' })
    ]
  })
  assert.deepEqual(
    calls.map((c) => [c.id, c.type, c.time, c.noShow]),
    [
      ['e1', 'DISCOVERY', '09:00', false],
      ['e4', 'RENEWAL', '09:00', true],
      ['e3', 'DEMO', '15:00', false]
    ]
  )
  assert.equal(calls[1].leadName, 'Discovery con Robin Vale')
  assert.equal(calls[1].meetingUrl, null)
  assert.deepEqual(calls[2].previousCall, { at: Date.UTC(2026, 10, 24, 9, 0), type: 'DISCOVERY', noShow: false })
  assert.deepEqual(countCalls(calls), { DISCOVERY: 1, DEMO: 1, ONBOARDING: 0, RENEWAL: 1 })
})

test('the status bar: "N call oggi" and the types on hover; hidden without data', () => {
  const today = toToday({ events: [event({}), event({ id: 'e2', type: 'DEMO' }), event({ id: 'e3', type: 'DISCOVERY' }), event({ id: 'e4', type: 'INTERNAL' })] }, '2026-12-06', 0)
  assert.deepEqual(statusItem(today), { id: 'today', text: '3 call oggi', icon: 'calendar', tooltip: 'VVS oggi: 2 Discovery, 1 Demo', visible: true })
  assert.equal(statusItem(toToday({ events: [] }, '2026-12-06', 0)).text, 'Nessuna call oggi')
  assert.deepEqual(statusItem(null), { id: 'today', visible: false })
})

test('CRM notes: HTML to plain text; setter notes: the form as lines', () => {
  assert.equal(htmlToText('<p>Ciao&nbsp;<b>team</b></p><ul><li>uno</li><li>due</li></ul>&#233;'), 'Ciao team\n• uno\n• due\né')
  assert.equal(setterNotesText(JSON.stringify({ v: 1, decisionMaker: 'NO', chiDecide: 'il socio', ruolo: 'titolare', dolore: 'pochi contatti', team: '' })), 'Decide lui: no, decide il socio\nRuolo in azienda: titolare\nPunto di dolore: pochi contatti')
  assert.equal(setterNotesText('  testo libero '), 'testo libero')
})

test('the lead sheet: only what it shows, never the transcript', () => {
  const detail = {
    deal: {
      id: 11,
      leadName: 'Robin Vale',
      leadPhone: '+39 333 000 0000',
      leadEmail: 'robin@example.com',
      source: 'Webinar',
      setterName: 'Sam Lee',
      closerName: 'Pat Smith',
      stageName: 'Demo prenotata',
      apptDate: '2026-11-24',
      apptAt: '2026-11-24T10:00:00',
      demoDate: '2026-12-06',
      demoAt: '2026-12-06T15:00:00',
      contractSent: false,
      totalValue: 0,
      cashCollected: 0,
      incubationDays: 12,
      notes: null,
      setterNotes: JSON.stringify({ v: 1, ruolo: 'titolare' }),
      transcript: 'A very long transcript that must not reach the panel',
      transcriptNotes: null
    },
    appointments: [{ id: 1, type: 'DEMO', startAt: '2026-12-06T15:00:00', calendarName: 'Demo', cancelled: false, noShow: false, active: true, closerName: 'Pat Smith' }],
    ghlNotes: [{ id: 'n1', body: '<p>Richiamare lunedì</p>', createdAt: '2026-11-25T10:00:00.000Z', authorName: null }, { id: 'n2', body: '', createdAt: null }]
  }
  const meetings = [
    { id: 1, title: 'Primo contatto', score: 61, interesse: 'tiepido', sintesi: 'Interesse alto.', prossimoPasso: null, shareUrl: null, scheduledStartTime: '2026-11-18T16:00:00' },
    { id: 2, title: 'Discovery', score: 84.6, interesse: 'CALDO', sintesi: 'Bisogni chiari.', prossimoPasso: 'Demo', shareUrl: 'https://fathom.example.com/share/x', scheduledStartTime: '2026-11-24T10:00:00' }
  ]
  const lead = toLead(detail, meetings, { contactId: 'k1', dealId: null }, 5)
  assert.ok(!JSON.stringify(lead).includes('transcript that must not'))
  assert.equal(lead.dealId, 11)
  assert.equal(lead.apptAt, Date.UTC(2026, 10, 24, 9, 0))
  assert.equal(lead.evaluations[0].at, Date.UTC(2026, 10, 24, 10, 0))
  assert.equal(lead.contractSent, false)
  assert.deepEqual(
    lead.evaluations.map((e) => [e.title, e.interesse, e.score]),
    [
      ['Discovery', 'CALDO', 85],
      ['Primo contatto', 'TIEPIDO', 61]
    ]
  )
  assert.deepEqual(
    lead.notes.map((n) => [n.kind, n.text]),
    [
      ['setter', 'Ruolo in azienda: titolare'],
      ['crm', 'Richiamare lunedì']
    ]
  )
  assert.equal(lead.appointments[0].active, true)
  // A call with no deal in Sales: an empty sheet, not an error.
  const none = toLead({ deal: null, appointments: [], ghlNotes: [] }, [], { contactId: 'k9', dealId: null }, 5)
  assert.equal(none.contractSent, null)
  assert.equal(none.name, null)
})

test('the team: goals and actuals per person, show-up numbers joined by user id, no e-mails', () => {
  const goals = {
    month: '2026-12',
    members: [
      { userId: 1, name: 'Pat Smith', salesRole: 'CLOSER', personal: null, goal: { closes: 6, demos: null, revenue: 0 }, actual: { closes: 1, demos: 3, revenue: 4800 } },
      { userId: 2, name: 'Sam Lee', salesRole: 'SETTER', personal: null, goal: {}, actual: { apptsSet: 9 } }
    ]
  }
  const team = {
    totals: { won: 4, apptsSet: 30, apptsSetTotal: 38 },
    targets: { closes: 20, apptsSet: 140, revenue: 50000 },
    members: [{ userId: 1, name: 'Pat Smith', email: 'pat@example.com', demosHeld: 3, demoNoShows: 1, discosHeld: 0, discoNoShows: 0 }]
  }
  const t = toTeam(goals, team, '2026-12', 9)
  assert.ok(!JSON.stringify(t).includes('@'))
  assert.equal(t.members[0].goal.closes, 6)
  assert.equal(t.members[0].goal.revenue, null)
  assert.equal(t.members[0].demoNoShows, 1)
  assert.equal(t.members[1].actual.apptsSet, 9)
  assert.equal(t.members[1].demosHeld, 0)
  assert.deepEqual(t.totals, { closes: 4, apptsSet: 38 })
  assert.deepEqual(t.targets, { closes: 20, apptsSet: 140 })
})

test('money: sums only; renewals and MRR summed from the lists, the lists dropped', () => {
  const raw = {
    mese: '2026-12',
    firmato: 12400,
    firmati: [
      { cliente: 'Acme Srl', email: 'a@example.com', importo: 8800, rinnovo: false },
      { cliente: 'Beta Spa', email: 'b@example.com', importo: 3600, rinnovo: true }
    ],
    fatturato: 12400,
    incassato: 8150,
    entratoNelMese: 9300,
    recuperato: 1150,
    daIncassare: 4250,
    rate: [
      { cliente: 'Acme Srl', importo: 1000, pagata: true, tipo: 'RATE' },
      { cliente: 'Acme Srl', importo: 500, pagata: false, tipo: 'RATE' },
      { cliente: 'Beta Spa', importo: 2000, pagata: true, tipo: 'ACCONTO' }
    ],
    costi: { quoteSoci: 2000 },
    netto: 5900,
    team: [{ nome: 'Pat Smith' }],
    cassa: { pagato: 1, daPagare: 2, residuoOggi: 21300, residuoAPagamentiFatti: 14800 }
  }
  const m = toMoney(raw, '2026-12', 3)
  assert.ok(!JSON.stringify(m).includes('Acme') && !JSON.stringify(m).includes('@'))
  assert.deepEqual(m.rinnovi, { count: 1, value: 3600 })
  assert.deepEqual(m.mrr, { incassato: 1000, daIncassare: 500 })
  assert.equal(m.firmatiCount, 2)
  assert.equal(m.entratoNelMese, 9300)
  assert.deepEqual(m.cassa, { residuoOggi: 21300, residuoAPagamentiFatti: 14800 })
  const all = toMoney({ ...raw, mese: 'totale' }, 'totale', 3)
  assert.equal(all.entratoNelMese, null)
  // A field Sales does not send stays null: its tile is not shown.
  const bare = toMoney({ firmato: 10 }, '2026-12', 3)
  assert.deepEqual([bare.rinnovi, bare.mrr, bare.cassa, bare.netto], [null, null, null, null])
})
