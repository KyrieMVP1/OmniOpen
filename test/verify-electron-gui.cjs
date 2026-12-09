const { spawn } = require('child_process')
const http = require('http')
const path = require('path')
const { chromium } = require('playwright-core')

const root = path.resolve(__dirname, '..')
const exe = path.join(root, 'dist/win-unpacked/OmniOpen.exe')
const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE
env.OMNIOPEN_DEBUG = '1'

const p = spawn(exe, ['--remote-debugging-port=9222'], {
  stdio: 'ignore',
  env,
  windowsHide: false,
})

function probe() {
  return new Promise((resolve) => {
    const req = http.get('http://127.0.0.1:9222/json/version', (res) => {
      let b = ''
      res.on('data', (d) => (b += d))
      res.on('end', () => resolve(b.length > 0))
    })
    req.on('error', () => resolve(false))
    req.setTimeout(1000, () => {
      req.destroy()
      resolve(false)
    })
  })
}

;(async () => {
  let ready = false
  for (let i = 0; i < 15; i++) {
    await new Promise((r) => setTimeout(r, 800))
    if (await probe()) {
      ready = true
      break
    }
  }
  if (!ready) {
    console.log('CDP 未就绪')
    p.kill()
    process.exit(1)
  }

  const browser = await chromium.connectOverCDP('http://127.0.0.1:9222')
  const ctx = browser.contexts()[0]
  const page = ctx.pages().find((pg) => pg.url().includes('index.html')) || ctx.pages()[0]
  const errs = []
  page.on('pageerror', (e) => errs.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errs.push(m.text())
  })

  console.log('窗口标题:', await page.title())
  console.log('窗口 URL:', page.url().replace(/^.*app\.asar\//, 'app.asar/'))

  await page.locator('input[type=file]').setInputFiles(path.join(root, 'samples/cube.stl'))
  await page.locator('.model-viewer canvas').waitFor({ state: 'visible', timeout: 12000 })
  await page.waitForTimeout(1500)
  const status = (await page.locator('.model-status').textContent()).replace(/\s+/g, ' ').trim()
  console.log('3D 状态:', status)
  await page.screenshot({ path: path.join(__dirname, 'electron-gui.png') })
  console.log('截图已保存: test/electron-gui.png')
  console.log('控制台错误数:', errs.length, errs.slice(0, 3))

  await browser.close()
  p.kill()
  process.exit(0)
})().catch((e) => {
  console.log('验证失败:', e.message)
  p.kill()
  process.exit(1)
})
