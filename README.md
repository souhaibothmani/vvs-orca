# VVS for Orca

VVS Sales in Orca's right sidebar, for the Sales admin. **Read-only**: the plugin logs in and then
only reads. It never changes anything in Sales.

## What it shows

- **Oggi**: the sales calls of today (Italian time). Counters per type (Discovery, Demo,
  Onboarding, Rinnovo; internal calls are left out). One row per call: time, tag (`DISCO`,
  `DEMO`, `ONB`, `RINN`), the lead, who runs it, and a dot: green over, red no-show, gold now,
  empty to come. Four rows around now; the rest behind **Mostra le altre N**.
- **The lead sheet**: click a row. It slides over the list (back arrow, or Esc): name, stage,
  source, phone and e-mail (selectable), the appointment (type, day, time, calendar, **Entra nella
  call** when it has a meeting link, the previous call), **Trattativa** (setter, closer, source,
  appointment, demo, contract, days in incubation, total, collected), **Valutazioni Fathom**
  (title, date, CALDO / TIEPIDO / FREDDO, score /100, summary, next step, **Apri registrazione
  Fathom**), the notes, and all the calls of the lead. The external-link button opens the admin
  calendar in Sales (Sales has no page per lead).
- **Team · month** ("who is behind"): each person against their goal for the month at today's
  date, worst first, with a pill, one line saying why, and a bar with a mark where they should be
  today. A **Squadra** row compares the team's totals with the targets set in Sales. People with
  no goal for the month are listed after, without a pill (set goals in Sales, Obiettivi).
- **Soldi**: `‹ month ›` and **Totale** (all months, as the Statistiche page). Tiles: Firmato,
  Rinnovi, Da incassare, Incassato nel mese (Incassato over all months), MRR incassato / da
  incassare, Netto with the margin, Residuo in cassa oggi with the rest after payments. A tile
  shows only when Sales sends its number. **Apri Statistiche** opens the page in Sales.
- **Status bar**: `N call oggi`, the counts per type on hover. Orca gives a plugin no way to open
  its panel from a status bar item, so a click does nothing.

The worker reads Sales again every 5 minutes (also with the panel closed, for the status bar);
the refresh button reads at once. The open sheet, the month, Totale and "show all" are kept when
you switch panels.

### How "behind" is decided

One place: `THRESHOLDS` in `panel/logic.js`.

- `pace` = day of the month / days in the month (a past month is 1).
- `expected` = goal × pace; `ratio` = done / expected.
- ratio < 0.6: **Sotto ritmo**; < 0.9: **Lenta**; up to 1.15: **In linea**; above: **Avanti**.
- While `expected` is under 1 (the first days of a month), nobody is "Sotto ritmo": at worst
  "Lenta".
- Goals are the monthly goals of Sales (personal, else the one of the role). Setters count
  appointments set, shown and calls; closers count closes, demos, discoveries and revenue; a full
  stack counts both. A person is judged on the goal they are furthest behind on.
- Show-up: demos held / demos due (closers), discoveries held / discoveries due (setters).

## Install

The repo is private: Orca installs it with your GitHub access.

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
- `panel/logic.js`: call states, the rows around now, the team's pace, months, money tiles.
- `panel/keep.js`: the panel state across panel switches (the same file in every plugin of
  this set: change it in one, copy it to all).
- `dev/mock.js` stands in for Orca and the worker, with invented data.

Type check: `tsc -p .` after `orca plugin types .` (writes `.orca/types`).
