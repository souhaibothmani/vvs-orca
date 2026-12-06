// Drives the real panel (panel/app.js) against dev/mock.js in headless Chromium: screenshots of
// every screen plus the checks a unit test cannot see (the slide-over, the kept state, links).
//
//   python3 -m http.server 8790 --bind 127.0.0.1 --directory .   (from the repo root)
//   CHROME=/path/to/chrome-headless-shell node dev/check.mjs out/   (PORT=… for another port)
// Needs playwright-core next to it (npm i --no-save playwright-core); not a repo dependency.
import { chromium } from 'playwright-core'
const out = process.argv[2] || '.'
const url = `http://127.0.0.1:${process.env.PORT || 8790}/dev/harness.html`
const browser = await chromium.launch({ executablePath: process.env.CHROME })
const page = await browser.newPage({ viewport: { width: 360, height: 900 }, deviceScaleFactor: 2 })
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
const fail = (m) => {
  console.log('FAIL', m)
  process.exitCode = 1
}
const ok = (cond, m) => (cond ? console.log('ok  ', m) : fail(m))
const snap = async (name) => {
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${out}/${name}.png` })
}
const calls = (name) => page.evaluate((n) => window.__calls.filter((c) => c.name === n).map((c) => c.input), name)

// ---------- login ----------
await page.goto(url + '#login')
await page.evaluate(() => sessionStorage.clear())
await page.goto(url + '#login')
await page.waitForSelector('text=Entra in VVS Sales')
await page.fill('#email', 'admin@esempio.it')
await page.fill('#password', 'sbagliata')
await page.click('button:has-text("Entra")')
await page.waitForSelector('text=Email o password sbagliate.')
await snap('01-login')
await page.fill('#password', 'giusta')
await page.click('button:has-text("Entra")')
await page.waitForSelector('.meet')
ok(true, 'login opens the home screen')

// ---------- home ----------
await page.goto(url)
await page.waitForSelector('.meet')
await page.waitForSelector('.tile')
await page.waitForSelector('.kpi-row:not(.kpi-head)')
await page.waitForSelector('.chart-svg')
ok((await page.locator('.count').count()) === 3, 'three counters (Discovery, Demo, Onboarding)')
ok((await page.locator('.meet').count()) === 4, 'four rows around now')
ok((await page.locator('.meet.now').count()) === 1, 'the live call is marked')
ok((await page.locator('.state.no').count()) + (await page.locator('.state.ok').count()) >= 1, 'a past call shows its state')
ok(/Mostra le altre 3/.test(await page.textContent('.more')), '"Mostra le altre 3"')
ok((await page.textContent('.daytitle')) === 'Oggi', 'the day title is "Oggi"')
await snap('02-home')
await page.click('.more')
ok((await page.locator('.meet').count()) === 7, 'all the rows after "Mostra le altre"')
await page.click('.more')

// ---------- day navigation ----------
await page.click('[aria-label="Giorno prima"]')
await page.waitForFunction(() => document.querySelector('.daytitle')?.textContent === 'Ieri')
await page.waitForSelector('.meet')
ok((await calls('day.get')).length >= 1, 'another day is asked for')
ok((await page.locator('.day-h .toggle:has-text("Oggi")').count()) === 1, 'an "Oggi" button away from today')
await page.click('[aria-label="Giorno dopo"]')
await page.click('[aria-label="Giorno dopo"]')
await page.waitForFunction(() => document.querySelector('.daytitle')?.textContent === 'Domani')
await page.click('[aria-label="Giorno dopo"]')
await page.waitForFunction(() => /^(lun|mar|mer|gio|ven|sab|dom) \d+ \w+/.test(document.querySelector('.daytitle')?.textContent || ''))
ok(true, 'two days on: a short date')
await page.waitForSelector('.meet')
await snap('05-other-day')
// Kept across a panel switch (reload), on the same calendar day.
await page.evaluate(async () => (await import('./keep.js')).flushKeptNow())
await page.waitForTimeout(100)
await page.reload()
await page.waitForSelector('.daytitle')
ok(/^(lun|mar|mer|gio|ven|sab|dom) /.test(await page.textContent('.daytitle')), 'the chosen day is kept across a reload')
// A day chosen on another calendar day is dropped: today again.
await page.evaluate(() => {
  const k = JSON.parse(sessionStorage.getItem('orca.panel.kept'))
  k.day.on = '2000-01-01'
  sessionStorage.setItem('orca.panel.kept', JSON.stringify(k))
})
await page.reload()
await page.waitForSelector('.daytitle')
ok((await page.textContent('.daytitle')) === 'Oggi', 'a day chosen yesterday resets to today')
await page.waitForSelector('.meet')

// ---------- team ----------
await page.waitForSelector('.kpi-row:not(.kpi-head)')
ok((await page.locator('.seg .toggle.on').textContent()) === 'Settimana', 'the week by default')
ok((await calls('team.get')).at(-1).kind === 'week', 'team.get asks for a week')
const firstRow = await page.locator('.kpi-row:not(.kpi-head)').first().textContent()
ok(/Marco Ferri/.test(firstRow) && /Voto basso/.test(firstRow), 'the worst one first, flagged red: ' + firstRow)
ok((await page.locator('.kpi-row:has-text("Elena Russo") .flag').count()) === 0, 'no flag for a good one')
ok(/Senza attività \(3\)/.test(await page.textContent('.more.idle')), 'idle people folded')
ok((await page.locator('.summary').count()) === 1, 'the team summary line')
await page.locator('#home').evaluate((el) => (el.scrollTop = document.querySelector('[aria-label="Team"]').offsetTop - 50))
await snap('06-team-week')
await page.click('.more.idle')
ok((await page.locator('.idle-list').count()) === 1, 'idle people unfold')
await page.click('[aria-label="Periodo prima"]')
await page.waitForTimeout(150)
const weeks = (await calls('team.get')).map((c) => c.day)
ok(weeks.length >= 2 && weeks.at(-1) < weeks.at(-2), 'the week before is asked for')
await page.click('.seg .toggle:has-text("Mese")')
await page.waitForSelector('.squad')
ok((await calls('team.get')).at(-1).kind === 'month', 'the month view')
ok(/Obiettivo del mese/.test(await page.textContent('.squad')), 'the team target line in the month view')
await page.locator('#home').evaluate((el) => (el.scrollTop = document.querySelector('[aria-label="Team"]').offsetTop - 50))
await snap('07-team-month')
await page.evaluate(async () => (await import('./keep.js')).flushKeptNow())
await page.waitForTimeout(100)
await page.reload()
await page.waitForSelector('.seg .toggle.on')
ok((await page.locator('.seg .toggle.on').textContent()) === 'Mese', 'the period is kept across a reload')
await page.click('.seg .toggle:has-text("Settimana")')
await page.waitForSelector('.kpi-row:not(.kpi-head)')

// ---------- the lead sheet ----------
await page.click('.meet.now')
await page.waitForSelector('.detail.on .eval')
ok((await page.locator('.detail.on .temp.hot').count()) === 1, 'the CALDO pill')
ok((await page.locator('.detail.on .score.good').textContent()) === '82/100', 'the score')
ok((await page.locator('.detail.on .contact .sel').count()) === 2, 'phone and e-mail')
ok((await page.locator('.detail.on button:has-text("Entra nella call")').count()) === 1, 'join button')
ok((await page.locator('.detail.on .prev').count()) === 1, 'previous call line')
ok((await calls('lead.get')).at(-1).contactId === 'c4', 'the sheet asks for its lead')
await snap('03-detail')
await page.click('.detail.on button:has-text("Apri registrazione Fathom")')
ok((await page.evaluate(() => window.__opened)).includes('https://fathom.example.com/share/abc'), 'Fathom link opens')
// The open sheet comes back after a panel switch (keep.js), without a new slide.
await page.evaluate(async () => {
  const { flushKeptNow } = await import('./keep.js')
  flushKeptNow()
})
await page.waitForTimeout(100)
await page.reload()
await page.waitForSelector('.detail.on .eval')
ok(true, 'the open sheet is kept across a reload')
await page.click('#back')
await page.waitForTimeout(300)
ok((await page.locator('.detail.on').count()) === 0, 'back closes the sheet')

// ---------- money ----------
await page.waitForSelector('.tile')
ok(
  JSON.stringify(await page.locator('.tile').evaluateAll((ts) => ts.map((t) => t.dataset.k))) === JSON.stringify(['entrato', 'mrr', 'firmato', 'rinnovi', 'daIncassare', 'fatturato']),
  'the six tiles in order'
)
ok((await page.locator('.chart-svg .month').count()) === 6, 'six months in the chart')
ok((await page.locator('.chart-svg .month.on').count()) === 1, 'the chosen month stands out')
ok((await page.locator('.chart-svg .b-due').count()) >= 1, 'the part still due is drawn')
await page.locator('.chart').scrollIntoViewIfNeeded()
await page.locator('.chart-svg .hit').nth(3).hover()
await page.waitForSelector('.tip')
const tip = await page.textContent('.tip')
ok(/Totale incassato/.test(tip) && /Netto/.test(tip) && /€/.test(tip), 'hover shows the month and every value')
await page.locator('#home').evaluate((el) => (el.scrollTop = el.scrollHeight))
await page.locator('.chart-svg .hit').nth(3).hover()
await snap('08-money-chart')
await page.locator('.chart-svg .hit').nth(2).focus()
ok((await page.locator('.tip').count()) === 1, 'keyboard focus shows the tip too')
await page.locator('.chart-svg .hit').nth(2).click()
await page.waitForTimeout(200)
const picked = (await calls('money.get')).at(-1).view
ok(/^\d{4}-\d\d$/.test(picked) && picked < (await page.evaluate(() => new Date().toISOString().slice(0, 7))), 'a click on a month chooses it: ' + picked)
await page.click('[aria-label="Mese successivo"]')
await page.waitForTimeout(150)
await page.click('[aria-label="Mese precedente"]')
await page.waitForTimeout(150)
await page.click('.money-h .toggle:has-text("Totale")')
await page.waitForSelector('.tile[data-k="incassato"]')
ok((await calls('money.get')).at(-1).view === 'totale', 'Totale asks for all months')
ok(await page.locator('[aria-label="Mese precedente"]').isDisabled(), 'month arrows off in Totale')
ok((await page.locator('.tile[data-k="entrato"], .tile[data-k="fatturato"]').count()) === 0, 'no month-only tiles over all months')
ok((await page.locator('.chart-svg .month.all').count()) === 6, 'the chart stays on the last 6 months')
await page.locator('#home').evaluate((el) => (el.scrollTop = el.scrollHeight))
await page.evaluate(() => window.__emit('data.updated', { at: Date.now() }))
await page.waitForTimeout(200)
const bottom = await page.evaluate(() => { const el = document.querySelector('#home'); return el.scrollHeight - el.clientHeight - el.scrollTop })
ok(bottom < 2, 'scroll kept across a redraw')
await snap('04-money-totale')
await page.click('button:has-text("Apri Statistiche")')
ok((await page.evaluate(() => window.__opened)).includes('https://sales.vvsgrowth.ai/admin/statistics'), 'Statistiche link')

// ---------- logout ----------
await page.click('[aria-label="Esci"]')
await page.click('button:has-text("Esci?")')
await page.waitForSelector('text=Entra in VVS Sales')
ok(true, 'logout goes back to the login screen')

// ---------- copy ----------
const text = await page.evaluate(() => document.body.innerText)
ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(text), 'no emoji in the UI')

ok(errors.length === 0, 'no page errors ' + JSON.stringify(errors))
await browser.close()
