const { chromium } = require('playwright-core')
const path = require('path')

async function main() {
  const browser = await chromium.launch({
    headless: true,
    executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  const failed = []
  page.on('pageerror', (error) => errors.push(`PAGEERROR: ${error.message}`))
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(`CONSOLE: ${msg.text()}`) })
  page.on('requestfailed', (request) => failed.push(`${request.url()} ${request.failure()?.errorText}`))
  page.on('response', (response) => { if (response.status() >= 400) failed.push(`${response.status()} ${response.url()}`) })

  await page.goto('http://localhost:5173', { waitUntil: 'networkidle' })
  await page.locator('input[type=file]').setInputFiles(path.join(__dirname, '..', 'samples', 'trace.gbr'))
  await page.waitForTimeout(2500)

  console.log('标签:', await page.locator('.tab-name').allTextContents())
  console.log('EDA viewer 存在:', await page.locator('.eda-viewer').count())
  console.log('EDA canvas 存在:', await page.locator('.eda-canvas').count())
  console.log('EDA empty 存在:', await page.locator('.eda-empty').count())
  console.log('EDA notes:', (await page.locator('.eda-notes').textContent().catch(() => '')).replace(/\s+/g, ' ').trim())
  console.log('主区 HTML:', (await page.locator('.content').innerHTML()).slice(0, 1200))
  console.log('失败请求:', failed)
  console.log('错误:', errors)
  await page.screenshot({ path: path.join(__dirname, 'gerber-debug.png') })
  await browser.close()
}
main().catch((e) => { console.error(e); process.exit(2) })
