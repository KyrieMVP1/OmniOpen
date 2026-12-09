const { chromium } = require('playwright-core')
const path = require('path')
const fs = require('fs')

const OUT = path.join(__dirname, 'preview')
const HTML = 'file://' + path.join(__dirname, 'promo.html').replace(/\\/g, '/')
const TIMES = [1.6, 3.2, 5.3, 5.95, 8.4, 10.9, 12.1, 14.7, 16.6, 20.4, 21.8, 24.6, 25.9, 29.6, 31.8, 36.4]

async function main() {
  if (fs.existsSync(OUT)) fs.rmSync(OUT, { recursive: true, force: true })
  fs.mkdirSync(OUT, { recursive: true })
  const browser = await chromium.launch({
    headless: true,
    executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    args: ['--force-device-scale-factor=1'],
  })
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })
  page.on('pageerror', (e) => console.log('PAGE EXC:', e.message))
  await page.goto(HTML, { waitUntil: 'load' })
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 20000 })
  await page.waitForTimeout(300)
  for (const t of TIMES) {
    await page.evaluate((tt) => window.__renderAt(tt), t)
    await page.screenshot({ path: path.join(OUT, `t_${String(t).replace('.', '_')}.png`) })
    console.log('shot', t)
  }
  await browser.close()
}
main().catch((e) => { console.error(e.message); process.exit(1) })
