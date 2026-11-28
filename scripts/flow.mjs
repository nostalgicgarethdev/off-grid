// End-to-end check of the whole page with a real browser.
//   npm i --no-save playwright && npx playwright install chromium
//   npm run build && npx vite preview --port 4173 &
//   node scripts/flow.mjs http://localhost:4173 /tmp/offgrid-shots
// Set CHROME_PATH to use an installed Chrome instead of the Playwright download.
import { chromium } from 'playwright'
const base = process.argv[2] || 'http://localhost:4173'
const out = process.argv[3] || '/tmp'
const b = await chromium.launch({ acceptDownloads: true, executablePath: process.env.CHROME_PATH || undefined, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] })
const p = await b.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
const errs = []
p.on('pageerror', (e) => errs.push(String(e)))
p.on('console', (m) => m.type() === 'error' && errs.push(m.text()))
await p.goto(base + '/')
await p.waitForTimeout(1500)
await p.screenshot({ path: `${out}/desktop-hero.png` })
// key by hand with the straight key: L = .-.. then word gap, then 4 = ....-
const key = p.getByRole('button', { name: /Straight key/ }); await key.scrollIntoViewIfNeeded(); await p.waitForTimeout(600)
const box = await key.boundingBox()
await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
const tap = async (ms) => { await p.mouse.down(); await p.waitForTimeout(ms); await p.mouse.up(); await p.waitForTimeout(90) }
for (const s of '.-..') await tap(s === '.' ? 70 : 280)
await p.waitForTimeout(1100)
for (const s of '....-') await tap(s === '.' ? 70 : 280)
await p.waitForTimeout(500)
console.log('hand morse:', await p.getByTestId('morse').innerText(), '| reads:', await p.getByTestId('reads').innerText())
await p.getByTestId('send').click()
await p.waitForFunction(() => !/On the air/.test(document.querySelector('[data-testid=send]').textContent), null, { timeout: 15000 })
console.log('note:', await p.getByTestId('note').innerText())
console.log('shards:', await p.getByTestId('shard-note').innerText())
const dec = await p.locator('[data-testid=decoded]').first().innerText().catch(() => 'none')
console.log('decoded:', dec.replace(/\n/g, ' '))
// copy hex -> paste decoder round-trip
const hex = await p.getByTestId('hex').evaluate((el) => [...el.children].map((c) => c.textContent).join(''))
console.log('hex len', hex.length, hex.slice(0, 16))
await p.getByLabel('Paste frame hex to decode').fill(hex)
console.log('paste decoded:', (await p.locator('[data-testid=decoded]').nth(1).innerText()).replace(/\n/g, ' '))
await p.getByLabel('Paste frame hex to decode').fill(hex.slice(0, 100) + (hex[100] === '0' ? '1' : '0') + hex.slice(101))
console.log('tampered:', await p.locator('textarea + p').innerText())
await p.locator('#frame').scrollIntoViewIfNeeded()
await p.screenshot({ path: `${out}/desktop-frame.png` })
// second order via preset, off-net
await p.getByLabel('Paste frame hex to decode').fill('')
await p.locator('#key').scrollIntoViewIfNeeded()
await p.getByRole('button', { name: 'S 2', exact: true }).click()
await p.waitForTimeout(3500)
console.log('preset reads:', await p.getByTestId('reads').innerText())
await p.getByTestId('send').click()
await p.waitForFunction(() => !/On the air/.test(document.querySelector('[data-testid=send]').textContent), null, { timeout: 15000 })
console.log('note2:', await p.getByTestId('note').innerText())
// slab: drag mark up to 130, crank twice
await p.locator('#mark').fill('130')
await p.getByRole('button', { name: 'Crank' }).click()
await p.locator('#mark').fill('130')
await p.getByRole('button', { name: 'Crank' }).click()
console.log('mark', await p.getByTestId('mark').innerText(), 'pnl', await p.getByTestId('pnl').innerText())
await p.locator('#slab').scrollIntoViewIfNeeded()
await p.waitForTimeout(1200)
await p.screenshot({ path: `${out}/desktop-slab.png` })
// round 2 checks
const logN = await p.locator('[data-testid=log] li').count()
console.log('log lines', logN, '| first:', (await p.locator('[data-testid=log] li').first().innerText()).replace(/\n/g, ' '))
const bandFills = await p.locator('[data-testid=fills] tbody tr').count()
console.log('fills rows (mine+band)', bandFills)
// QSL
await p.getByTestId('qsl-open').first().click()
await p.waitForTimeout(900)
const dl = p.waitForEvent('download')
await p.getByTestId('qsl-download').click()
const file = await dl
await file.saveAs(`${out}/qsl-sample.png`)
console.log('qsl saved', file.suggestedFilename())
await p.screenshot({ path: `${out}/desktop-qsl.png` })
await p.keyboard.press('Escape')
// inspector
await p.locator('#frame').scrollIntoViewIfNeeded()
await p.locator('[data-testid=hex] span').nth(21).hover()
console.log('inspector:', (await p.getByTestId('inspector').innerText()).replace(/\n/g, ' '))
// keyboard keyer
await p.locator('#key').scrollIntoViewIfNeeded()
await p.getByRole('button', { name: 'Clear' }).click()
await p.getByTestId('kbd').click()
await p.keyboard.type('S 3', { delay: 120 })
await p.waitForTimeout(4500)
console.log('keyboard reads:', await p.getByTestId('reads').innerText())
await p.getByTestId('kbd').click()
// listen toggle
await p.getByTestId('listen').click()
await p.waitForTimeout(300)
console.log('listen:', await p.getByTestId('listen').innerText())
await p.getByTestId('listen').click()
await p.locator('#band').scrollIntoViewIfNeeded()
await p.waitForTimeout(2500)
await p.screenshot({ path: `${out}/desktop-band.png` })
await p.locator('#key').scrollIntoViewIfNeeded()
await p.waitForTimeout(800)
await p.screenshot({ path: `${out}/desktop-key.png` })
for (let y = 0; y < 9000; y += 600) { await p.evaluate((yy) => window.scrollTo(0, yy), y); await p.waitForTimeout(120) }
await p.waitForTimeout(1000)
await p.screenshot({ path: `${out}/desktop-full.png`, fullPage: true })
const m = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true })
await m.goto(base + '/'); await m.waitForTimeout(1500)
await m.screenshot({ path: `${out}/mobile.png` })
for (let y = 0; y < 14000; y += 500) { await m.evaluate((yy) => window.scrollTo(0, yy), y); await m.waitForTimeout(100) }
await m.waitForTimeout(1000)
await m.screenshot({ path: `${out}/mobile-full.png`, fullPage: true })
await m.evaluate(() => window.scrollTo(0, document.getElementById('band').offsetTop - 60)); await m.waitForTimeout(1500)
await m.screenshot({ path: `${out}/mobile-band.png` })
const ow = await m.evaluate(() => document.documentElement.scrollWidth)
console.log('mobile scrollWidth', ow, 'errors', errs)
await b.close()
