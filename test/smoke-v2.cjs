const { chromium } = require('playwright-core')
const path = require('path')

const root = path.resolve(__dirname, '..')
const samples = [
  ['demo.docx', '.office-docx', 'OmniOpen DOCX 测试文档'],
  ['demo.xlsx', '.office-xlsx table', 'SM-01'],
  ['demo.pptx', '.pptx-slide', 'OmniOpen PPTX 测试'],
  ['demo.pdf', '.pdf-canvas', null],
  ['demo.tiff', '.image-stage img', null],
]

;(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', (e) => errors.push('PAGE: ' + e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text()) })

  await page.goto('http://localhost:5173', { waitUntil: 'networkidle' })
  console.log('标题:', await page.title())

  for (const [file, selector, expectedText] of samples) {
    const tabIndex = await page.locator('.tab').count()
    await page.locator('input[type=file]').setInputFiles(path.join(root, 'samples', file))
    try {
      await page.locator(selector).first().waitFor({ state: 'visible', timeout: 15000 })
      if (expectedText) {
        const text = await page.locator(selector).first().textContent()
        if (!text.includes(expectedText)) {
          console.log(`✗ ${file}: 内容不匹配, 期望含"${expectedText}", 实际"${text.slice(0, 60)}"`)
          continue
        }
      }
      let status = ''
      if (file === 'demo.pdf') {
        await page.waitForTimeout(1500)
        const w = await page.locator('.pdf-canvas').evaluate((c) => c.width)
        status = `canvas宽=${w}`
        if (w < 100) { console.log('✗ demo.pdf: canvas 未渲染'); continue }
      }
      if (file === 'demo.tiff') {
        const dim = await page.locator('.image-stage .tag').allTextContents()
        status = dim.join(' ')
      }
      console.log(`✓ ${file}: ${selector} ${status}`)
    } catch (e) {
      console.log(`✗ ${file}: ${e.message.slice(0, 100)}`)
    }
  }

  await page.screenshot({ path: path.join(__dirname, 'smoke-v2-result.png'), fullPage: false })
  console.log('控制台错误数:', errors.length)
  errors.slice(0, 5).forEach((e) => console.log('  ', e.slice(0, 160)))
  await browser.close()
})().catch((e) => { console.error('测试失败:', e); process.exit(1) })
