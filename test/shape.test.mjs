// src/shape.ts: what the Sales API answers -> what the panel shows (and nothing more).
// Invented data only.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { MATCH_WINDOW_MS, addDays, heldBy, countCalls, matchEvaluations, roomOf, htmlToText, isDay, periodOf, romeDay, scoresOf, setterNotesText, statusItem, toCalls, toCash, toLead, toMoney, toMs, toMsUtc, toTeam, toToday } from '../src/shape.ts'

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

const callAt = (id, hhmm, x = {}) => ({
  id,
  type: 'DEMO',
  start: Date.UTC(2026, 11, 6, +hhmm.slice(0, 2) - 1, +hhmm.slice(3)),
  end: 0,
  time: hhmm,
  leadName: 'Robin Vale',
  closerName: null,
  setterName: null,
  calendarName: null,
  meetingUrl: null,
  contactId: 'k1',
  dealId: 11,
  source: null,
  noShow: false,
  previousCall: null,
  evaluation: null,
  ...x
})
// Fathom times are UTC without offset: 10:00 in Italy in December is 09:00 UTC.
const rec = (utc, x = {}) => ({ id: 1, dealId: 11, userId: 1, score: 80, interesse: 'CALDO', meetingUrl: null, scheduledStartTime: `2026-12-06T${utc}:00`, ...x })

test('evaluations on the day list: room first, else deal and time; one meeting per call', () => {
  assert.equal(roomOf('https://Meet.example.com/abc-def/?authuser=1'), 'meet.example.com/abc-def')
  // A call with no recording: nothing.
  assert.deepEqual(matchEvaluations([callAt('c1', '10:00')], []).map((c) => c.evaluation), [null])
  // The same lead recorded twice in the day (discovery at 10, demo at 15): each call gets its own.
  const two = matchEvaluations([callAt('disco', '10:00'), callAt('demo', '15:00')], [rec('14:03', { score: 61, interesse: 'tiepido' }), rec('09:02', { score: 85 })])
  assert.deepEqual(two.map((c) => c.evaluation), [{ score: 85, interesse: 'CALDO' }, { score: 61, interesse: 'TIEPIDO' }])
  // Too far from the call: not this call's.
  assert.equal(matchEvaluations([callAt('c1', '10:00')], [rec('11:45')])[0].evaluation, null)
  assert.equal(MATCH_WINDOW_MS, 90 * 60_000)
  // By room, with no deal on the call; another lead's deal does not count.
  const room = matchEvaluations([callAt('c1', '10:00', { dealId: null, meetingUrl: 'https://meet.example.com/xyz' })], [rec('09:10', { dealId: 99, meetingUrl: 'https://meet.example.com/xyz?pli=1', score: 70 })])
  assert.equal(room[0].evaluation.score, 70)
  assert.equal(matchEvaluations([callAt('c1', '10:00')], [rec('09:00', { dealId: 99 })])[0].evaluation, null)
  // Two calls in one shared room an hour apart, one recording: it goes to the nearest call only.
  const shared = matchEvaluations(
    [callAt('a', '10:00', { dealId: 1, meetingUrl: 'https://meet.example.com/r' }), callAt('b', '11:00', { dealId: 2, meetingUrl: 'https://meet.example.com/r' })],
    [rec('10:01', { dealId: null, meetingUrl: 'https://meet.example.com/r' })]
  )
  assert.deepEqual(shared.map((c) => c.evaluation?.score ?? null), [null, 80])
  // A shared room an hour and a quarter away loses to the call of the same deal.
  const roomVsDeal = matchEvaluations(
    [callAt('a', '10:00', { dealId: 1, meetingUrl: 'https://meet.example.com/r' }), callAt('b', '11:15', { dealId: 2, meetingUrl: null })],
    [rec('10:15', { dealId: 2, meetingUrl: 'https://meet.example.com/r', score: 77 })]
  )
  assert.deepEqual(roomVsDeal.map((c) => c.evaluation?.score ?? null), [null, 77])
  // A no-show never takes a recording by a shared room.
  const noShow = matchEvaluations([callAt('a', '10:00', { dealId: 1, noShow: true, meetingUrl: 'https://meet.example.com/r' })], [rec('09:05', { dealId: 2, meetingUrl: 'https://meet.example.com/r' })])
  assert.equal(noShow[0].evaluation, null)
  // Unscored recordings are not shown.
  assert.equal(matchEvaluations([callAt('c1', '10:00')], [rec('09:00', { score: null })])[0].evaluation, null)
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

test('periods and days, as the worker checks them', () => {
  assert.deepEqual(periodOf('week', '2026-12-06'), { kind: 'week', from: '2026-11-30', to: '2026-12-06' })
  assert.deepEqual(periodOf('month', '2026-02-14'), { kind: 'month', from: '2026-02-01', to: '2026-02-28' })
  assert.equal(addDays('2026-12-31', 1), '2027-01-01')
  assert.ok(isDay('2026-12-06') && !isDay('2026-02-30') && !isDay('2026-12') && !isDay(null))
})

const fathom = (x) => ({ id: 1, dealId: 11, userId: 1, title: 'Call', score: 80, interesse: 'CALDO', scheduledStartTime: '2026-12-01T10:00:00', ...x })

test('scores: sales calls of the period only, by who recorded them, on their Italian day', () => {
  const p = periodOf('week', '2026-12-06')
  const s = scoresOf(
    [
      fathom({ score: 80 }),
      fathom({ score: 60, userId: 2 }),
      fathom({ score: 90, dealId: null }),
      fathom({ score: null }),
      // 23:30 UTC on Sunday is Monday in Italy: next week.
      fathom({ score: 10, scheduledStartTime: '2026-12-06T23:30:00' }),
      // 23:30 UTC on the Sunday before is this Monday in Italy.
      fathom({ score: 50, scheduledStartTime: '2026-11-29T23:30:00' })
    ],
    p
  )
  assert.deepEqual([s.scored, s.scoreSum], [3, 190])
  assert.deepEqual(s.byUser.get(1), { scored: 2, scoreSum: 130 })
  assert.deepEqual(s.byUser.get(2), { scored: 1, scoreSum: 60 })
})

const ev = (x) => ({ id: 'e', type: 'DISCOVERY', startTime: '2026-12-02T10:00:00+01:00', endTime: '2026-12-02T10:30:00+01:00', status: 'confirmed', closerId: 1, noShow: false, ...x })

test('held calls: by who ran them, only over and not no-shows, on their Italian day', () => {
  const p = periodOf('week', '2026-12-06')
  const now = Date.UTC(2026, 11, 6, 12, 0)
  const held = heldBy(
    {
      events: [
        ev({}),
        ev({ type: 'DEMO' }),
        ev({ noShow: true }),
        ev({ status: 'noshow' }),
        ev({ type: 'INTERNAL' }),
        ev({ type: 'ONBOARDING' }),
        ev({ closerId: null }),
        ev({ closerId: 2, type: 'DEMO' }),
        // Started 4 hours ago: Sales marks no-shows after 4 hours, every 30 minutes; not counted yet.
        ev({ startTime: '2026-12-06T09:00:00+01:00' }),
        // A GHL appointment marked invalid did not take place.
        ev({ status: 'invalid' }),
        // 00:30 on Monday in Italy is next week.
        ev({ startTime: '2026-12-07T00:30:00+01:00' }),
        // Sunday 23:30 in Italy, the week before.
        ev({ startTime: '2026-11-29T23:30:00+01:00' })
      ]
    },
    p,
    now
  )
  assert.deepEqual(held.get(1), { discos: 1, demos: 1 })
  assert.deepEqual(held.get(2), { discos: 0, demos: 1 })
  assert.equal(heldBy(null, p, now).size, 0)
})

test('the team: the six columns per person from their sources, Squadra = the sum of the rows, no e-mails', () => {
  const team = {
    totals: { calls: 999, apptsSet: 30, apptsSetTotal: 38, apptsSetAuto: 8, won: 5 },
    targets: { closes: 20, apptsSet: 140, revenue: 50000 },
    members: [
      { userId: 1, name: 'Pat Smith', email: 'pat@example.com', salesRole: 'CLOSER', status: 'ACTIVE', calls: 4, apptsSet: 0, won: 2, renewals: 1, demosHeld: 99 },
      { userId: 2, name: 'Sam Lee', email: 'sam@example.com', salesRole: 'SETTER', status: 'TRIAL', calls: 120, apptsSet: 9, won: 0, discosHeld: 99 },
      // A contract not signed yet: not shown.
      { userId: 3, name: 'Jo Ray', salesRole: 'SETTER', status: 'PENDING', calls: 50 }
    ]
  }
  const meetings = [fathom({ userId: 1, score: 70 }), fathom({ userId: 1, score: 90 }), fathom({ userId: 9, score: 40 })]
  const calendar = { events: [ev({}), ev({ type: 'DEMO' }), ev({ type: 'DEMO' }), ev({ closerId: 9 })] }
  const goals = { members: [{ userId: 1, goal: { closes: 6, revenue: 1000, apptsShown: 3 }, actual: { closes: 2 } }] }
  const p = periodOf('week', '2026-12-06')
  const week = toTeam(team, meetings, null, p, Date.UTC(2026, 11, 6, 12), null, calendar)
  assert.ok(!JSON.stringify(week).includes('@'))
  assert.deepEqual(
    week.members.map((m) => [m.name, m.role, m.calls, m.apptsSet, m.discosRun, m.demosRun, m.closes, m.scored, m.scoreSum]),
    [
      ['Pat Smith', 'CLOSER', 4, 0, 1, 2, 2, 2, 160],
      ['Sam Lee', 'SETTER', 120, 9, 0, 0, 0, 0, 0]
    ]
  )
  // The sum of the rows, not the backend's totals (they count people no longer in the table).
  assert.deepEqual(week.totals, { calls: 124, apptsSet: 9, discosRun: 1, demosRun: 2, closes: 2, scored: 2, scoreSum: 160 })
  assert.equal(week.autoBooked, 8)
  assert.equal(week.members[0].closesNew, 1)
  // With the SALES users list: only those (an admin with a sales profile is not shown).
  const onlySam = toTeam(team, [], null, p, Date.UTC(2026, 11, 6, 12), null, calendar, null, [{ id: 2, email: 'sam@example.com', role: 'SALES' }])
  assert.deepEqual(onlySam.members.map((m) => m.userId), [2])
  // An empty users list is no answer: nobody is hidden for it.
  assert.equal(toTeam(team, [], null, p, Date.UTC(2026, 11, 6, 12), null, calendar, null, []).members.length, 2)
  // Calendar not read: Disco and Demo unknown (a dash), the rest as usual.
  const noCal = toTeam(team, meetings, null, p, Date.UTC(2026, 11, 6, 12), null, null, 'Sales ha risposto 500.')
  assert.deepEqual([noCal.members[0].discosRun, noCal.members[0].demosRun, noCal.totals.discosRun, noCal.members[0].closes], [null, null, null, 2])
  assert.equal(noCal.calendarError, 'Sales ha risposto 500.')
  assert.equal(week.targets, null)
  assert.equal(toTeam(team, [], null, p, 9, 'Sales ha risposto 500.').scoresError, 'Sales ha risposto 500.')
  const month = toTeam(team, meetings, goals, periodOf('month', '2026-12-06'), 9, null, calendar)
  // Only goals with a column: closes yes, revenue and apptsShown no.
  assert.deepEqual(month.members[0].goal, { calls: null, apptsSet: null, discos: null, demos: null, closes: 6 })
  assert.equal(month.members[1].goal, null)
  assert.deepEqual(month.targets, { closes: 20, apptsSet: 140 })
})

test('cash chart: the months only, acquisition and netto as Statistiche computes them', () => {
  const raw = {
    funnel: { renewalList: [{ cliente: 'Acme Srl' }] },
    cashFlow: {
      months: [
        { month: '2026-12', collected: 9300.4, scheduled: 4250, adsSpend: 2000, commissions: 1900, software: 950, activeClients: 5 },
        { month: '2026-11', collected: 24800, scheduled: 0, adsSpend: 5000, commissions: 3200, software: 900 },
        { month: 'bad', collected: 1 }
      ]
    }
  }
  const c = toCash(raw, 1)
  assert.ok(!JSON.stringify(c).includes('Acme'))
  assert.deepEqual(c.months, [
    { month: '2026-11', collected: 24800, scheduled: 0, acquisition: 8200, software: 900, netto: 15700 },
    { month: '2026-12', collected: 9300, scheduled: 4250, acquisition: 3900, software: 950, netto: 4450 }
  ])
  assert.deepEqual(toCash({}, 1).months, [])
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
  assert.equal(m.fatturato, 12400)
  assert.ok(!('cassa' in m) && !('netto' in m))
  const all = toMoney({ ...raw, mese: 'totale' }, 'totale', 3)
  assert.equal(all.entratoNelMese, null)
  // A field Sales does not send stays null: its tile is not shown.
  const bare = toMoney({ firmato: 10 }, '2026-12', 3)
  assert.deepEqual([bare.rinnovi, bare.mrr, bare.fatturato], [null, null, null])
})
