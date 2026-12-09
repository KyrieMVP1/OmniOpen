const { spawn } = require('child_process')
const http = require('http')
const path = require('path')
const { chromium } = require('playwright-core')

const root = path.resolve(__dirname, '..')
const exe = path.join(root, 'dist/win-unpacked/OmniOpen.exe')
const PORT = 9225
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

  const open = async (name, wait = 1300) => {
    await page.locator('input[type=file]').setInputFiles(path.join(root, 'samples', name))
    await page.waitForTimeout(wait)
  }
  const txt = async (sel) => (await page.locator(sel).textContent().catch(() => '')) || ''

  // 压缩包：ZIP 动态 import 的 chunk 必须能在 asar / file:// 下加载
  await open('demo.zip', 1800)
  const zipCount = await page.locator('.archive-item').count()
  check('打包环境 ZIP 列表', zipCount === 6, `${zipCount} 项`)
  await page.locator('.archive-item', { hasText: 'readme.txt' }).click()
  await page.waitForTimeout(450)
  check('打包环境 ZIP 内部文本预览', (await txt('.archive-preview pre')).includes('万开'), (await txt('.archive-preview pre')).slice(0, 20))

  await open('demo.tar', 1500)
  const tarCount = await page.locator('.archive-item').count()
  check('打包环境 TAR 列表', tarCount === 6, `${tarCount} 项`)

  await open('demo.tgz', 1600)
  const tgzCount = await page.locator('.archive-item').count()
  check('打包环境 TGZ（原生 gzip 解压）', tgzCount === 6, `${tgzCount} 项`)

  await open('readme.txt.gz', 1500)
  await page.locator('.archive-item').first().click()
  await page.waitForTimeout(450)
  check('打包环境 GZ 单文件预览', (await txt('.archive-preview pre')).includes('万开'), (await txt('.archive-preview pre')).slice(0, 20))

  await open('demo.7z', 1100)
  check('打包环境 7z 降级说明', (await txt('.archive-error')).includes('7-Zip'), (await txt('.archive-error')).slice(0, 32))

  // 格式诊断页
  await open('demo.fbx', 1100)
  const fbxTitle = await txt('.unsupported-body h2')
  check('打包环境 FBX 诊断页', fbxTitle.includes('FBX'), fbxTitle)
  await open('demo.doc', 1100)
  const docTitle = await txt('.unsupported-body h2')
  check('打包环境 DOC 诊断页', docTitle.includes('DOC'), docTitle)

  // 回归：原有 3D
  await open('cube.stl', 1900)
  const canvasCount = await page.locator('.model-viewer canvas').count()
  check('回归：STL 3D 渲染', canvasCount === 1, `canvas ${canvasCount} 个`)

  await page.screenshot({ path: path.join(__dirname, 'packaged-v3-result.png') })
  console.log('\n控制台错误数:', errs.length)
  errs.slice(0, 5).forEach((e) => console.log('  ', e.slice(0, 180)))
  const failed = results.filter((r) => !r).length
  console.log(`\n合计: ${results.length - failed}/${results.length} 通过`)
  await browser.close()
  child.kill()
  process.exit(failed || errs.length ? 1 : 0)
})().catch((e) => { console.log('验证失败:', e.message); child.kill(); process.exit(1) })
