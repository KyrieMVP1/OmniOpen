const { spawn } = require('child_process')
const http = require('http')
const path = require('path')
const { chromium } = require('playwright-core')

const root = path.resolve(__dirname, '..')
const exe = path.join(root, 'dist/win-unpacked/OmniOpen.exe')
const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE // 关键：移除 WorkBuddy 注入的 Node 模式变量
env.OMNIOPEN_DEBUG = '1'

const p = spawn(exe, ['--remote-debugging-port=9223'], { stdio: 'ignore', env, windowsHide: false })

function probe() {
  return new Promise((resolve) => {
    const req = http.get('http://127.0.0.1:9223/json/version', (res) => {
      let b = ''
      res.on('data', (d) => (b += d))
      res.on('end', () => resolve(b.length > 0))
    })
    req.on('error', () => resolve(false))
    req.setTimeout(1000, () => { req.destroy(); resolve(false) })
  })
}

;(async () => {
  let ready = false
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 800))
    if (await probe()) { ready = true; break }
  }
  if (!ready) { console.log('CDP 未就绪'); p.kill(); process.exit(1) }

  const browser = await chromium.connectOverCDP('http://127.0.0.1:9223')
  const ctx = browser.contexts()[0]
  const page = ctx.pages().find((pg) => pg.url().includes('index.html')) || ctx.pages()[0]
  const errs = []
  page.on('pageerror', (e) => errs.push('PAGE: ' + e.message))
  page.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE: ' + m.text()) })

  console.log('窗口标题:', await page.title())
  console.log('加载路径:', page.url().replace(/^.*app\.asar\//, 'app.asar/'))

  const cases = [
    ['demo.pdf', '.pdf-canvas', async () => {
      await page.waitForTimeout(1800)
      return `canvas宽=${await page.locator('.pdf-canvas').evaluate((c) => c.width)}`
    }],
    ['demo.docx', '.office-docx', async () => (await page.locator('.office-docx').textContent()).slice(0, 20)],
    ['demo.xlsx', '.office-xlsx table', async () => (await page.locator('.office-xlsx table').textContent()).slice(0, 20)],
    ['demo.pptx', '.pptx-slide', async () => (await page.locator('.pptx-slide').textContent()).slice(0, 20)],
    ['demo.tiff', '.image-stage img', async () => (await page.locator('.image-viewer .tag').allTextContents()).join(' ')],
    ['demo.SchDoc', '.eda-svg-content svg', async () => `SVG数=${await page.locator('.eda-svg-content svg').count()}`],
  ]

  for (const [file, selector, info] of cases) {
    await page.locator('input[type=file]').setInputFiles(path.join(root, 'samples', file))
    try {
      await page.locator(selector).first().waitFor({ state: 'visible', timeout: 12000 })
      console.log(`✓ ${file}: ${await info()}`)
    } catch (e) {
      console.log(`✗ ${file}: ${e.message.slice(0, 80)}`)
    }
  }

  await page.screenshot({ path: path.join(__dirname, 'packaged-v2-result.png') })
  console.log('控制台错误数:', errs.length)
  errs.slice(0, 5).forEach((e) => console.log('  ', e.slice(0, 180)))
  await browser.close()
  p.kill()
  process.exit(0)
})().catch((e) => { console.log('验证失败:', e.message); p.kill(); process.exit(1) })
