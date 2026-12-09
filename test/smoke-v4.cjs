const { chromium } = require('playwright-core')
const path = require('path')

const SAMPLES = path.resolve('samples')
const results = []
const errors = []

function check(name, ok, detail) {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail}`)
}

async function main() {
  const browser = await chromium.launch({
    headless: true,
    executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push('PAGE: ' + e.message))
  await page.goto('http://localhost:5173', { waitUntil: 'networkidle' })

  const open = async (name, wait = 900) => {
    await page.locator('input[type=file]').setInputFiles(path.join(SAMPLES, name))
    await page.waitForTimeout(wait)
  }
  const text = async (sel) => (await page.locator(sel).textContent().catch(() => '')) || ''

  // 1. 已知加密壳（高置信）—— SchDoc
  await open('encrypted.SchDoc', 1100)
  const encTitle = await text('.encrypted-viewer .unsupported-body h2')
  const solutions = await page.locator('.encrypted-fixes li').count()
  const headDump = await text('.encrypted-viewer .unsupported-head pre')
  check('加密 SchDoc 走加密诊断页', encTitle.includes('加密') && await page.locator('.encrypted-viewer').count() === 1, encTitle.slice(0, 30))
  check('给出三条可操作路径', solutions === 3, `${solutions} 条`)
  check('展示加密壳文件头 hex', headDump.includes('18 1B 03 1A 15 10 19 7C'), headDump.split('\n')[0].slice(0, 40))
  const sidebar = await text('.info-list')
  check('侧栏标注已识别加密壳', sidebar.includes('已识别：企业加密壳'), sidebar.replace(/\s+/g, ' ').slice(0, 70))
  check('说明加密原理（白名单进程）', (await text('.encrypted-callout')).includes('白名单'), 'OK')

  await page.screenshot({ path: 'test/encrypted-view.png' })

  // 2. 全局生效：加密的 PDF 也走同一诊断页，不再报 pdfjs 错
  await open('encrypted.pdf', 1000)
  check('加密 PDF 同样被拦截（全局生效）', await page.locator('.encrypted-viewer').count() === 1, '未进入 pdfjs')

  // 3. 通用疑似检测（medium）：扩展名魔数不符 + 高熵
  await open('mismatch.pdf', 1000)
  const mediumSidebar = await text('.info-list')
  check('魔数不符 + 高熵 → 疑似加密', mediumSidebar.includes('疑似加密'), mediumSidebar.replace(/\s+/g, ' ').slice(0, 70))

  // 4. 误报兜底：仍按原格式打开
  await open('encrypted.SchDoc', 1000)
  await page.locator('.encrypted-actions button').click()
  await page.waitForTimeout(1200)
  const backToEda = await page.locator('.eda-viewer').count()
  const stillEncrypted = await page.locator('.encrypted-viewer').count()
  check('「仍按原格式打开」可跳过拦截', backToEda === 1 && stillEncrypted === 0, `eda=${backToEda} enc=${stillEncrypted}`)
  const edaNotes = await text('.eda-notes')
  check('EDA 诊断文案已更正为加密壳', edaNotes.includes('加密') && !edaNotes.includes('新版二进制容器'), edaNotes.replace(/\s+/g, ' ').slice(0, 80))

  // 5. 回归：明文文件不被误判为加密
  const regressions = [
    ['demo.SchDoc', '.eda-viewer', 'ASCII 原理图'],
    ['demo.pdf', '.pdf-canvas', 'PDF'],
    ['demo.docx', '.office-docx', 'DOCX'],
    ['demo.zip', '.archive-item', 'ZIP'],
    ['demo.7z', '.archive-error', '7z 降级'],
    ['demo.tiff', '.image-viewer', 'TIFF'],
    ['cube.stl', '.model-viewer canvas', 'STL 3D'],
  ]
  for (const [name, selector, label] of regressions) {
    await open(name, 1400)
    const hit = await page.locator(selector).count()
    const enc = await page.locator('.encrypted-viewer').count()
    check(`回归：${label} 正常打开且未误报`, hit >= 1 && enc === 0, `${selector}=${hit} enc=${enc}`)
  }

  await browser.close()

  console.log('\n控制台错误数:', errors.length)
  if (errors.length) console.log(errors.slice(0, 5).join('\n'))
  const failed = results.filter((r) => !r.ok)
  console.log(`\n合计: ${results.length - failed.length}/${results.length} 通过`)
  process.exit(failed.length || errors.length ? 1 : 0)
}

main().catch((e) => { console.error('测试异常:', e.message); process.exit(1) })
