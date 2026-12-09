const { chromium } = require('playwright-core')
const path = require('path')
const fs = require('fs')

const FPS = 30
const DURATION = 40
const TOTAL = FPS * DURATION

const OUT = path.join(__dirname, 'frames')
const HTML = 'file://' + path.join(__dirname, 'promo.html').replace(/\\/g, '/')

async function main() {
  if (fs.existsSync(OUT)) fs.rmSync(OUT, { recursive: true, force: true })
  fs.mkdirSync(OUT, { recursive: true })

  const browser = await chromium.launch({
    headless: true,
    executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    args: ['--force-device-scale-factor=1', '--font-render-hinting=none', '--disable-lcd-text'],
  })
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })
  page.on('console', (m) => { if (m.type() === 'error') console.log('PAGE ERR:', m.text()) })
  page.on('pageerror', (e) => console.log('PAGE EXC:', e.message))

  await page.goto(HTML, { waitUntil: 'load' })
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 20000 })
  await page.waitForTimeout(400)

  const t0 = Date.now()
  for (let i = 0; i < TOTAL; i++) {
    const t = i / FPS
    await page.evaluate((tt) => window.__renderAt(tt), t)
    await page.screenshot({
      path: path.join(OUT, `f_${String(i).padStart(5, '0')}.jpg`),
      type: 'jpeg',
      quality: 92,
    })
    if (i % 120 === 0) {
      const el = ((Date.now() - t0) / 1000).toFixed(1)
      console.log(`frame ${i}/${TOTAL}  t=${t.toFixed(1)}s  elapsed=${el}s`)
    }
  }

  await browser.close()
  console.log(`done: ${TOTAL} frames in ${((Date.now() - t0) / 1000).toFixed(1)}s -> ${OUT}`)
}

main().catch((e) => { console.error('render failed:', e.message); process.exit(1) })
