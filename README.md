# VVS for Orca

VVS Sales in Orca's right sidebar, for the Sales admin. **Read-only**: the plugin logs in and then
only reads. It never changes anything in Sales.

## What it shows

- **The calls of a day** (today by default): `‹ ›` move by one day; the title is the day
  (Oggi, Ieri, Domani, else `lun 8 dic`); a click on it, or **Oggi**, comes back to today.
  Counters per type (Discovery, Demo, Onboarding, Rinnovo; internal calls are left out). One row
  per call: time, tag (`DISCO`, `DEMO`, `ONB`, `RINN`), the lead, who runs it, its Fathom
  evaluation when there is one (temperature tag and score), and a dot: green over, red no-show,
  gold now, empty to come. The header line adds the day's average score ("voto medio 71 su 6
  call") when some calls were scored. Four rows around now; the rest behind **Mostra le
  altre N**. The chosen day is kept when you switch panels, and is today again on a new day. The
  status bar always counts today.
- **The lead sheet**: click a row. It slides over the list (back arrow, or Esc): name, stage,
  source, phone and e-mail (selectable), the appointment (type, day, time, calendar, **Entra nella
  call** when it has a meeting link, the previous call), **Trattativa** (setter, closer, source,
  appointment, demo, contract, days in incubation, total, collected), **Valutazioni Fathom**
  (title, date, CALDO / TIEPIDO / FREDDO, score /100, summary, next step, **Apri registrazione
  Fathom**), the notes, and all the calls of the lead. The external-link button opens the admin
  calendar in Sales (Sales has no page per lead).
- **Team**: **Settimana** (Monday to Sunday, Italian time) or **Mese**, with `‹ ›` for the period
  (kept across panel switches).
  - A table. In a wide panel it stops at 720px: stretched to the full width the numbers would
    sit far from the names, and the eye loses the row. Columns: **Fiss** appointments set, **Demo**
    held, **Chiu** closes (renewals included), **Show** show-up (discoveries for setters, demos
    for the others), **%Chiu** close rate (demos won / demos held), **Voto** average Fathom
    score /100. Hover a header for its meaning; an empty value is a dash.
  - The first row, **Squadra**, is the whole team in the same columns (show-up of the demos),
    with how many calls the score stands on. In the month view, a line above compares the team
    with the targets set in Sales.
  - Then one row per person with activity: name, role and the flag reason under it.
  - People with no activity in the period fold under **Senza attività (N)**.
- **Soldi**: `‹ month ›` and **Totale** (all months, as the Statistiche page). Tiles, in order:
  - **Incassato nel mese**: money that came in during the month by transfer date, late
    installments of earlier months included (`entratoNelMese`; over all months: `incassato`).
  - **MRR incassato**: monthly installments (not down payments) of the month paid, with the ones
    still due.
  - **Firmato**: contracts signed in the month.
  - **Rinnovi**: the renewals among them.
  - **Da incassare**: installments of the month not paid yet (`daIncassare`).
  - **Fatturato a fine mese**: every installment due in the month, paid or not (`fatturato` of
    the Contabilità page, its "Da fatturare"; it equals `incassato` + `daIncassare`). Month view
    only.
  - **Andamento della cassa** (the whole width of the section, drawn at its real size so the
    text keeps its size; redrawn when the panel is resized), the last 6 months ending at the
    chosen month (at this month in Totale), as the chart of the Statistiche page: per month a
    green bar of what came in with the part still due dotted on top, acquisition cost (ads +
    commissions, pink), software (purple), netto (collected minus both, amber). Hover or focus a
    month for its numbers; click it to choose that month.
  - **Apri Statistiche** opens the page in Sales.
- **Status bar**: `N call oggi`, the counts per type on hover. Orca gives a plugin no way to open
  its panel from a status bar item, so a click does nothing.

The worker reads Sales again every 5 minutes (also with the panel closed, for the status bar);
the refresh button reads at once. A panel switch keeps the open sheet, the day, the team period,
the month, Totale and "show all".

### A call's evaluation in the day list

The worker reads one Fathom list per day (the date-range endpoint, a day more on each side
because Sales keeps those times in UTC; none for a day still to come), never one call per row.
A scored recording belongs to a call when it starts within 90 minutes of it and has the same
meeting link or the same deal (a no-show: the same deal only, a shared room is not enough).
Recordings where link and deal both agree go first, then the nearest in time; each call takes
the best recording left, so a lead recorded twice in a day gets the right one on each call, and
a recording goes to one call only. A call without a scored recording shows nothing. If Fathom
cannot be read the calls still show, with a note. (`matchEvaluations` in `src/shape.ts`.)

### Who is behind

One place: `FLAGS` and `THRESHOLDS` in `panel/logic.js`. One flag per person, the worst:

- **Voto basso** (red): average call score under 60, with at least 3 scored calls.
- **Nessuna demo vinta su N** (red for a period that is over, orange while it runs: a demo of
  this week may still be open): no demo won with at least 4 demos held.
- **Chiude poco** (orange): close rate under half the team's, with at least 4 demos held.
- **Voto sotto la squadra** (orange): average score 10 or more under the team's, with at least 3
  scored calls.
- Month view, for a person with a monthly goal in Sales: pace = day of the month / days in the
  month; ratio = done / (goal × pace); under 0.6 **Sotto ritmo**, under 0.9 **Lenta**, over 1.15
  **Avanti**. While under 1 is expected, at worst Lenta.

Fewer calls or demos than the minimum: no flag. Flagged people come first, then the lowest
average score. In the month view someone with a goal stays in the table even with nothing done.
If Fathom cannot be read, the numbers still show without the scores.

The score of a call is the Fathom evaluation Sales makes. A call counts for the person who
recorded it, on its Italian day, and only when Sales linked it to a deal (a sales call): the
others are mostly ad-hoc meetings.

## Install

It only works with a Sales account: every request needs your login.

```sh
orca plugin install https://github.com/souhaibothmani/vvs-orca
```

Then enable it in Orca's Settings, Plugins, and approve what it asks for: its own storage and its
own secrets. Open **VVS** in the right sidebar.

## Log in

The first time, the panel asks for the e-mail and password of your **Sales admin account** (the
pages it reads are admin only). The worker logs in, keeps the session token in memory, and logs
in again by itself when the token ends or Sales refuses it. If the password changes in Sales, the
panel asks again. The exit button at the top (press twice) forgets the account.

## Privacy

- Read-only: one `POST /api/auth/login`, then only `GET` calls to `sales-api.vvsgrowth.ai`.
- The e-mail and password live only in Orca's secrets (the system keychain). With no keychain
  (Orca says the secrets are not protected) the panel refuses to log in rather than keep the
  password in plain text.
- The token and the data stay in the worker's memory; nothing about leads is written to disk.
  The panel keeps only ids (the open call), the month and its switches.
- The worker passes the panel only what it draws: no call transcripts, no lists of clients or
  installments (money is summed in the worker), no e-mail addresses of the team.
- Nothing personal goes to the plugin log: no password, no token, no lead name, no contact id.
- No workspace header is sent: an admin reads every workspace (Italia and Spagna together).

## Develop

```sh
orca plugin test .                       # unit tests (node:test)
orca plugin validate .                   # the manifest as Orca loads it
python3 -m http.server 8790 --bind 127.0.0.1 --directory .
CHROME=/path/to/chrome-headless-shell node dev/check.mjs out/   # the real panel on dev/mock.js
```

- `src/worker.ts`: login, the Sales calls, the 5-minute refresh, the status bar.
- `src/shape.ts`: from Sales' answers to what the panel shows (only that).
- `panel/logic.js`: call states, the rows around now, days and periods, the team flags, money
  tiles and the chart's scale.
- `panel/keep.js`: the panel state across panel switches (the same file in every plugin of
  this set: change it in one, copy it to all).
- `dev/mock.js` stands in for Orca and the worker, with invented data.

Type check: `tsc -p .` after `orca plugin types .` (writes `.orca/types`).
