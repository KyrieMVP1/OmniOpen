const { spawn } = require('child_process')
const http = require('http')
const path = require('path')
const { chromium } = require('playwright-core')

const root = path.resolve(__dirname, '..')
const exe = path.join(root, 'dist/win-unpacked/OmniOpen.exe')
const PORT = 9226
const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE // 关键：移除 WorkBuddy 注入的 Node 模式变量

const child = spawn(exe, [`--remote-debugging-port=${PORT}`], { stdio: 'ignore', env, windowsHide: false })

function probe() {
  return new Promise((resolve) => {
    const req = http.get(`http://127.0.0.1:${PORT}/json/version`, (res) => {
      let b = ''
      res.on('data', (d) => (b += d))
      res.on('end', () => resolve(b.length > 0))
    })
    req.on('error', () => resolve(false))
    req.setTimeout(1000, () => { req.destroy(); resolve(false) })
  })
}

const results = []
function check(name, ok, detail) {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail}`)
}

;(async () => {
  let ready = false
  for (let i = 0; i < 25; i++) {
    await new Promise((r) => setTimeout(r, 800))
    if (await probe()) { ready = true; break }
  }
  if (!ready) { console.log('CDP 未就绪'); child.kill(); process.exit(1) }

  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`)
  const ctx = browser.contexts()[0]
  const page = ctx.pages().find((pg) => pg.url().includes('index.html')) || ctx.pages()[0]
  const errs = []
  page.on('pageerror', (e) => errs.push('PAGE: ' + e.message))
  page.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE: ' + m.text()) })

  console.log('窗口标题:', await page.title())
  console.log('加载路径:', page.url().replace(/^.*app\.asar\//, 'app.asar/'))
  console.log('界面版本:', (await page.locator('.brand-sub').textContent().catch(() => '')) || '—')

  const open = async (name, wait = 1300) => {
    await page.locator('input[type=file]').setInputFiles(path.join(root, 'samples', name))
    await page.waitForTimeout(wait)
  }
  const txt = async (sel) => (await page.locator(sel).textContent().catch(() => '')) || ''

  // 1. 打包环境（app.asar / file://）下的加密诊断页
  await open('encrypted.SchDoc', 1500)
  const title = await txt('.encrypted-viewer .unsupported-body h2')
  const solutions = await page.locator('.encrypted-fixes li').count()
  const hex = await txt('.encrypted-viewer .unsupported-head pre')
  check('打包环境 加密 SchDoc 诊断页', title.includes('加密') && await page.locator('.encrypted-viewer').count() === 1, title)
  check('打包环境 三条路径完整', solutions === 3, `${solutions} 条`)
  check('打包环境 文件头 hex 可见', hex.includes('18 1B 03 1A 15 10 19 7C'), hex.split('\n')[0].slice(0, 40))

  // 2. 全局生效：加密 PDF
  await open('encrypted.pdf', 1300)
  check('打包环境 加密 PDF 同样拦截', await page.locator('.encrypted-viewer').count() === 1, '未进入 pdfjs')

  // 3. 兜底按钮
  await open('encrypted.SchDoc', 1200)
  await page.locator('.encrypted-actions button').click()
  await page.waitForTimeout(1300)
  check('打包环境 仍按原格式打开', await page.locator('.eda-viewer').count() === 1 && await page.locator('.encrypted-viewer').count() === 0, 'OK')

  // 4. 明文回归
  await open('demo.SchDoc', 1500)
  check('回归：ASCII 原理图未误报', await page.locator('.eda-viewer').count() === 1 && await page.locator('.encrypted-viewer').count() === 0, 'OK')
  await open('demo.pdf', 1600)
  check('回归：PDF 渲染', await page.locator('.pdf-canvas').count() >= 1, `${await page.locator('.pdf-canvas').count()} canvas`)
  await open('demo.docx', 1400)
  check('回归：DOCX 预览', (await txt('.office-docx')).includes('OmniOpen'), 'OK')
  await open('cube.stl', 2000)
  check('回归：STL 3D 渲染', await page.locator('.model-viewer canvas').count() === 1, 'OK')

  await page.screenshot({ path: path.join(__dirname, 'packaged-v4-result.png') })
  console.log('\n控制台错误数:', errs.length)
  errs.slice(0, 5).forEach((e) => console.log('  ', e.slice(0, 180)))
  const failed = results.filter((r) => !r).length
  console.log(`\n合计: ${results.length - failed}/${results.length} 通过`)
  await browser.close()
  child.kill()
  process.exit(failed || errs.length ? 1 : 0)
})().catch((e) => { console.log('验证失败:', e.message); child.kill(); process.exit(1) })
