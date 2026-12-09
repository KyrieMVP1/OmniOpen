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

  const open = async (name, wait = 1000) => {
    await page.locator('input[type=file]').setInputFiles(path.join(SAMPLES, name))
    await page.waitForTimeout(wait)
  }

  // 1. ZIP：列表 + 文本 / 图片 / Hex 三种内部预览
  await open('demo.zip', 1500)
  const zipCount = await page.locator('.archive-item').count()
  check('ZIP 列出内部条目', zipCount === 6, `${zipCount} 项`)

  await page.locator('.archive-item', { hasText: 'readme.txt' }).click()
  await page.waitForTimeout(400)
  const txt = await page.locator('.archive-preview pre').textContent().catch(() => '')
  check('ZIP 内部文本预览', (txt || '').includes('万开压缩包查看器测试'), `${(txt || '').slice(0, 24)}…`)

  await page.locator('.archive-item', { hasText: 'images/dot.png' }).click()
  await page.waitForTimeout(500)
  const hasImg = await page.locator('.archive-preview img').count()
  check('ZIP 内部图片预览', hasImg === 1, `img 元素 ${hasImg} 个`)

  await page.locator('.archive-item', { hasText: 'raw.bin' }).click()
  await page.waitForTimeout(400)
  const hexText = await page.locator('.archive-preview pre').textContent().catch(() => '')
  check('ZIP 内部二进制 Hex 预览', (hexText || '').includes('00000000'), `${(hexText || '').slice(0, 20)}…`)

  // 搜索过滤
  await page.locator('.hex-search').fill('main.c')
  await page.waitForTimeout(300)
  const filtered = await page.locator('.archive-item').count()
  check('ZIP 文件名搜索', filtered === 1, `过滤后 ${filtered} 项`)
  await page.locator('.hex-search').fill('')

  // 2. TAR / TGZ / GZ
  await open('demo.tar', 1200)
  const tarCount = await page.locator('.archive-item').count()
  check('TAR 列出内部条目', tarCount === 6, `${tarCount} 项`)

  await open('demo.tgz', 1200)
  const tgzCount = await page.locator('.archive-item').count()
  check('TGZ (tar.gz) 列出内部条目', tgzCount === 6, `${tgzCount} 项`)

  await open('readme.txt.gz', 1200)
  const gzCount = await page.locator('.archive-item').count()
  await page.locator('.archive-item').first().click()
  await page.waitForTimeout(400)
  const gzText = await page.locator('.archive-preview pre').textContent().catch(() => '')
  check('GZ 单文件解压预览', gzCount === 1 && (gzText || '').includes('万开'), `${gzCount} 项 / ${(gzText || '').slice(0, 20)}…`)

  // 3. 7z 明确降级
  await open('demo.7z', 1000)
  const warn = await page.locator('.archive-error').textContent().catch(() => '')
  check('7z 给出明确降级说明', (warn || '').includes('7-Zip'), (warn || '').slice(0, 40))

  // 4. 格式诊断页
  await open('demo.fbx', 1000)
  const fbxTitle = await page.locator('.unsupported-body h2').textContent().catch(() => '')
  const fbxFixes = await page.locator('.unsupported-fixes li').count()
  check('FBX 走格式诊断页', (fbxTitle || '').includes('FBX') && fbxFixes >= 1, `${fbxTitle} / ${fbxFixes} 条建议`)

  await open('demo.doc', 1000)
  const docTitle = await page.locator('.unsupported-body h2').textContent().catch(() => '')
  check('旧版 DOC 走诊断页', (docTitle || '').includes('DOC'), docTitle || '(无)')

  // 5. 回归：原有 3D、PDF、Office 未被破坏
  await open('cube.stl', 1800)
  const hasCanvas = await page.locator('.model-viewer canvas').count()
  check('回归：STL 3D 渲染', hasCanvas === 1, `canvas ${hasCanvas} 个`)

  await open('demo.pdf', 1800)
  const hasPdfCanvas = await page.locator('.pdf-canvas').count()
  check('回归：PDF 渲染', hasPdfCanvas >= 1, `canvas ${hasPdfCanvas} 个`)

  await open('demo.docx', 1500)
  const docxText = await page.locator('.office-docx').textContent().catch(() => '')
  check('回归：DOCX 预览', (docxText || '').includes('OmniOpen'), (docxText || '').slice(0, 30))

  await page.screenshot({ path: 'test/smoke-v3-result.png' })
  await browser.close()

  console.log('\n控制台错误数:', errors.length)
  if (errors.length) console.log(errors.slice(0, 5).join('\n'))
  const failed = results.filter((r) => !r.ok)
  console.log(`\n合计: ${results.length - failed.length}/${results.length} 通过`)
  process.exit(failed.length || errors.length ? 1 : 0)
}

main().catch((e) => { console.error('测试异常:', e.message); process.exit(1) })
