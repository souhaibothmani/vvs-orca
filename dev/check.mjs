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
ok((await page.locator('.count').count()) === 3, 'three counters (Discovery, Demo, Onboarding)')
ok((await page.locator('.meet').count()) === 4, 'four rows around now')
ok((await page.locator('.meet.now').count()) === 1, 'the live call is marked')
ok((await page.locator('.state.no').count()) + (await page.locator('.state.ok').count()) >= 1, 'a past call shows its state')
ok(/Mostra le altre 3/.test(await page.textContent('.more')), '"Mostra le altre 3"')
ok((await page.locator('.person:not(.squad) .pill').first().textContent()) === 'Sotto ritmo', 'the worst one first')
ok((await page.locator('.person.squad').count()) === 1, 'the team row against its targets')
ok((await page.locator('.person:has-text("Nadia Ricci") .pill').count()) === 0, 'no pill without a goal')
await snap('02-home')
await page.screenshot({ path: `${out}/02b-home-full.png`, fullPage: false })
await page.click('.more')
ok((await page.locator('.meet').count()) === 7, 'all the rows after "Mostra le altre"')
await page.click('.more')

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
await page.click('[aria-label="Mese precedente"]')
await page.waitForTimeout(200)
const asked = (await calls('money.get')).at(-1).view
ok(/^\d{4}-\d\d$/.test(asked), 'previous month asked: ' + asked)
await page.click('[aria-label="Mese successivo"]')
await page.click('.toggle')
await page.waitForSelector('.tile[data-k="incassato"]')
ok((await calls('money.get')).at(-1).view === 'totale', 'Totale asks for all months')
ok(await page.locator('[aria-label="Mese precedente"]').isDisabled(), 'month arrows off in Totale')
ok((await page.locator('.tile[data-k="entrato"]').count()) === 0, 'no "Incassato nel mese" over all months')
await page.evaluate(() => (document.querySelector('#home').scrollTop = 99999))
const scrolled = await page.evaluate(() => document.querySelector('#home').scrollTop)
// A refresh from the worker redraws the screen: it stays where it was scrolled.
await page.evaluate(() => window.__emit('data.updated', { at: Date.now() }))
await page.waitForTimeout(200)
ok(scrolled > 0 && (await page.evaluate(() => document.querySelector('#home').scrollTop)) === scrolled, 'scroll kept across a redraw')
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
