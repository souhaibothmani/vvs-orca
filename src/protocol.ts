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
}

export type Counts = Record<CallType, number>

export type Today = {
  /** YYYY-MM-DD in Italian time. */
  day: string
  calls: Call[]
  counts: Counts
  total: number
  loadedAt: number
}

/** One person of the team: their goal for the month (null = none set) and what they did. */
export type Member = {
  userId: number
  name: string
  role: 'SETTER' | 'CLOSER' | 'FULL_STACK' | string
  goal: Record<string, number | null>
  actual: Record<string, number>
  demosHeld: number
  demoNoShows: number
  discosHeld: number
  discoNoShows: number
}

export type Team = {
  /** YYYY-MM */
  month: string
  members: Member[]
  /** The team's totals and the monthly targets set in Sales (Impostazioni KPI). */
  totals: { closes: number; apptsSet: number } | null
  targets: { closes: number | null; apptsSet: number | null } | null
  loadedAt: number
}

/** The money of one month (`view` = YYYY-MM) or of all months (`view` = 'totale'). Only sums. */
export type Money = {
  view: string
  firmato: number | null
  firmatiCount: number | null
  rinnovi: { count: number; value: number } | null
  fatturato: number | null
  incassato: number | null
  entratoNelMese: number | null
  recuperato: number | null
  daIncassare: number | null
  mrr: { incassato: number; daIncassare: number } | null
  netto: number | null
  quoteSoci: number | null
  cassa: { residuoOggi: number | null; residuoAPagamentiFatti: number | null } | null
  loadedAt: number
}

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
  today: Today | null
  team: Team | null
  errors: { today?: string; team?: string }
}
