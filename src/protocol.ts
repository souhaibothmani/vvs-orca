// What the worker and the panel say to each other. The panel never sees the Sales API itself:
// the worker reads it, keeps only what the panel shows, and answers in these shapes.

/** The call types the panel counts. INTERNAL calls are left out everywhere. */
export type CallType = 'DISCOVERY' | 'DEMO' | 'ONBOARDING' | 'RENEWAL'

export type AuthStatus = {
  loggedIn: boolean
  /** The Sales account, shown under the logout button. */
  email: string | null
  /** False when Orca cannot keep secrets on this computer (no OS keychain): login is refused. */
  canStore: boolean
}

export type PrevCall = { at: number; type: string; noShow: boolean }

/** One appointment of today. Times are epoch ms; `time` is HH:MM in Italian time. */
export type Call = {
  id: string
  type: CallType
  start: number
  end: number
  time: string
  leadName: string
  closerName: string | null
  setterName: string | null
  calendarName: string | null
  meetingUrl: string | null
  contactId: string | null
  dealId: number | null
  source: string | null
  /** The call did not happen (Sales decides it 2 hours after the start, or the closer marked it). */
  noShow: boolean
  previousCall: PrevCall | null
  /** The Fathom evaluation of this call, when one was recorded and scored. */
  evaluation: { score: number; interesse: string | null } | null
}

export type Counts = Record<CallType, number>

export type Today = {
  /** YYYY-MM-DD in Italian time. */
  day: string
  calls: Call[]
  counts: Counts
  total: number
  /** Why the evaluations could not be read (the calls still show), else null. */
  evaluationsError: string | null
  loadedAt: number
}

/** A week (Monday to Sunday) or a calendar month, as YYYY-MM-DD days in Italian time. */
export type Period = { kind: 'week' | 'month'; from: string; to: string }

/** What a person (or the whole team) did in the period: the six columns of the team table. */
export type Stats = {
  /** Setting calls: leads called from the platform (once a day per lead) plus outbound GHL calls. */
  calls: number
  /** Discoveries booked by the person (by booking day). */
  apptsSet: number
  /** Discoveries the person ran that took place (calendar: started 5 h ago or more, not a no-show);
   *  null when the calendar could not be read. */
  discosRun: number | null
  /** Demos the person ran that took place (same rule). */
  demosRun: number | null
  /** Deals won in the period (by the day they were won), renewals included. */
  closes: number
  /** Fathom-scored sales calls (linked to a deal) recorded in the period, and their scores summed. */
  scored: number
  scoreSum: number
}

export type Member = Stats & {
  userId: number
  name: string
  role: 'SETTER' | 'CLOSER' | 'FULL_STACK' | string
  /** Month view only: the goal for the month (a value per key, null = none). */
  goal: Record<string, number | null> | null
  /** Closes without renewals: what a "chiusure" goal in Sales counts. */
  closesNew: number
}

export type Team = {
  period: Period
  members: Member[]
  /** The sum of the rows (the Squadra row), so it always adds up. */
  totals: Stats | null
  /** Discoveries booked with no setter (straight from the ads): in no row, told beside Squadra. */
  autoBooked: number
  /** The monthly targets set in Sales (month view only). */
  targets: { closes: number | null; apptsSet: number | null } | null
  /** Why the Fathom scores could not be read (the rest still shows), else null. */
  scoresError: string | null
  /** Why the calendar could not be read (Disco and Demo are then empty), else null. */
  calendarError: string | null
  loadedAt: number
}

/** The money of one month (`view` = YYYY-MM) or of all months (`view` = 'totale'). Only sums. */
export type Money = {
  view: string
  firmato: number | null
  firmatiCount: number | null
  rinnovi: { count: number; value: number } | null
  /** Every installment due in the month, paid or not (= incassato + daIncassare). */
  fatturato: number | null
  /** The installments of the month already paid. */
  incassato: number | null
  /** Money that came in during the month by transfer date, late ones included. */
  entratoNelMese: number | null
  recuperato: number | null
  daIncassare: number | null
  mrr: { incassato: number; daIncassare: number } | null
  loadedAt: number
}

/** One month of the cash chart, in euros. */
export type CashMonth = { month: string; collected: number; scheduled: number; acquisition: number; software: number; netto: number }

export type Cash = { months: CashMonth[]; loadedAt: number }

export type Appointment = { type: string; at: number | null; calendarName: string | null; cancelled: boolean; noShow: boolean; active: boolean }

export type Evaluation = {
  title: string | null
  at: number | null
  interesse: string | null
  score: number | null
  sintesi: string | null
  prossimoPasso: string | null
  shareUrl: string | null
}

export type Note = { kind: 'note' | 'setter' | 'call' | 'crm'; author: string | null; at: number | null; text: string }

export type Lead = {
  contactId: string | null
  dealId: number | null
  name: string | null
  phone: string | null
  email: string | null
  stage: string | null
  source: string | null
  setterName: string | null
  closerName: string | null
  apptAt: number | null
  demoAt: number | null
  contractSent: boolean | null
  incubationDays: number | null
  totalValue: number | null
  cashCollected: number | null
  appointments: Appointment[]
  evaluations: Evaluation[]
  /** Why the evaluations could not be read, when they could not. */
  evaluationsError: string | null
  notes: Note[]
  loadedAt: number
}

export type Home = {
  auth: AuthStatus
  /** Today, always (the status bar's day). */
  today: Today | null
  error: string | null
}
