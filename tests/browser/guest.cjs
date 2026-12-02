// Guest play through the real UI: PLAY AS GUEST, win Level 1 Stage 1, check
// nothing is saved (a reload starts again at Level 1, Stage 1) and the guest
// is not on the leaderboard; back on the landing the guest is asked to SIGN IN or SIGN UP
// (no LEAVE), and SIGN UP turns the guest game into an account.
// (Carrying won treasures into the account is covered by accounts.test.ts.)
const { launch, enter, answer, check, BASE, T } = require('./lib.cjs')
;(async () => {
  const { browser, page, errs } = await launch()
  await page.goto(BASE + '/?nointro', { waitUntil: 'load' })
  await page.evaluate(() => localStorage.clear())
  await page.reload({ waitUntil: 'load' })
  await page.waitForSelector('.landing-curtain.is-open', { timeout: 60000 })

  const buttons = await page.$$eval('.player-actions button', b => b.map(x => x.textContent))
  check(buttons.includes('PLAY AS GUEST'), 'the landing offers PLAY AS GUEST: ' + JSON.stringify(buttons))
  // the popup offers it too
  await page.click('.enter-bungalow-button')
  await page.waitForSelector('.acct-guest')
  check(true, 'ENTER while signed out opens the popup with a guest option')
  await page.click('.acct-guest')
  await page.waitForSelector('.player-guest')
  check((await page.textContent('.player-name')) === 'Playing as a guest', 'signed in as a guest, no account created')
  await page.screenshot({ path: `${T}guest_landing.jpg`, type: 'jpeg', quality: 80 })

  await enter(page)
  await page.waitForSelector('.question-bar', { timeout: 60000 })
  const r = await answer(page)
  await page.waitForFunction(id => window.__run.id !== id, r.id, { timeout: 30000 })
  check((await page.evaluate(() => localStorage.getItem('ghostwriter_guest_v1'))) === null, "a guest's stage is not saved")
  check((await page.evaluate(() => localStorage.getItem('ghostwriter_users_v1'))) === null, 'no account was stored for the guest')

  // back on the landing: the leaderboard does not list the guest
  await page.reload({ waitUntil: 'load' })
  await page.waitForSelector('.player-guest', { timeout: 60000 })
  const where = await page.textContent('.player-where')
  check(/Level 1 \W+ Stage 1 /.test(where), `after a reload the guest starts from the beginning (${where})`)
  await page.click('.player-actions button:has-text("LEADERBOARD")')
  await page.waitForSelector('.lb table')
  const rows = await page.$$eval('.lb tbody tr', rs => rs.map(x => x.textContent))
  check(!rows.some(x => /Guest/.test(x)), 'the guest is not on the leaderboard')
  await page.click('.lb-actions button:last-child')

  // back on the landing a guest is offered SIGN IN and SIGN UP, not LEAVE
  const guestButtons = await page.$$eval('.player-actions button', b => b.map(x => x.textContent))
  check(JSON.stringify(guestButtons) === JSON.stringify(['SIGN IN', 'SIGN UP', 'LEADERBOARD']), 'the guest card asks to sign in or sign up: ' + JSON.stringify(guestButtons))
  // SIGN UP: an account that keeps the guest's progress
  await page.click('.player-actions button:has-text("SIGN UP")')
  await page.waitForSelector('.acct')
  check(!(await page.$('.acct-guest')), 'no guest option while a guest signs up')
  await page.fill('.acct input[autocomplete="username"]', 'Wanderer')
  await page.fill('.acct input[name="password"]', 'lantern123')
  await page.fill('.acct input[name="confirm"]', 'lantern123')
  await page.click('.acct-go')
  await page.waitForFunction(() => document.querySelector('.player-name')?.textContent === 'Wanderer')
  const a = await page.evaluate(() => JSON.parse(localStorage.getItem('ghostwriter_users_v1')).users[0].progress)
  check(a.level === 1 && a.stage === 1, `the new account starts from the guest's game (level ${a.level}, stage ${a.stage})`)
  check((await page.evaluate(() => localStorage.getItem('ghostwriter_guest_v1'))) === null, 'the guest save is cleared')
  check(errs.length === 0, errs.join('\n') || 'no page errors')
  await browser.close()
})().catch(e => { console.error(e); process.exit(1) })
