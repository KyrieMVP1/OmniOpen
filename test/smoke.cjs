const { chromium } = require('playwright-core')
const path = require('path')

const BASE = 'http://localhost:5173'
const SAMPLES = path.join(__dirname, '..', 'samples')

async function main() {
  const browser = await chromium.launch({
    headless: true,
    executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(`PAGEERROR: ${error.message}`))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`CONSOLE: ${msg.text()}`)
  })

  await page.goto(BASE, { waitUntil: 'networkidle' })
  console.log('标题:', await page.title())
  console.log('初始界面:', await page.locator('.empty-state h1').textContent())

  const cases = [
    { file: 'demo.c', check: '.code-viewer .cm-editor', name: '代码查看器' },
    { file: 'demo.md', check: '.markdown-viewer .md-preview', name: 'Markdown 预览' },
    { file: 'demo.csv', check: '.csv-viewer table', name: 'CSV 表格' },
    { file: 'cube.stl', check: '.model-viewer canvas', name: '3D 模型' },
    { file: 'trace.gbr', check: '.eda-viewer .eda-canvas', name: 'Gerber 光绘' },
  ]

  for (const item of cases) {
    const before = errors.length
    await page.locator('input[type=file]').setInputFiles(path.join(SAMPLES, item.file))
    try {
      await page.locator(item.check).waitFor({ state: 'visible', timeout: 12000 })
      const tabs = await page.locator('.tab').count()
      console.log(`[OK] ${item.name} (${item.file}) · 标签数 ${tabs}`)
      if (item.file === 'demo.md') {
        const heading = await page.locator('.md-preview h1').first().textContent()
        console.log('     markdown 标题:', heading)
      }
      if (item.file === 'demo.c') {
        const lineCount = await page.locator('.cm-line').count()
        console.log('     渲染行数:', lineCount)
      }
      if (item.file === 'cube.stl') {
        await page.waitForTimeout(1500)
        const status = await page.locator('.model-status').textContent()
        console.log('     模型状态:', status.replace(/\s+/g, ' ').trim())
      }
      if (item.file === 'trace.gbr') {
        const notes = await page.locator('.eda-notes').textContent()
        console.log('     EDA 说明:', notes.replace(/\s+/g, ' ').trim().slice(0, 120))
      }
    } catch (error) {
      console.log(`[FAIL] ${item.name} (${item.file}): ${error.message.split('\n')[0]}`)
    }
    const newErrors = errors.slice(before)
    if (newErrors.length) console.log('     错误:', newErrors.slice(0, 3).join(' | '))
  }

  // 测试 3D 交互按钮
  const modelTab = page.locator('.tab', { hasText: 'cube.stl' })
  if (await modelTab.count()) {
    await modelTab.click()
    await page.waitForTimeout(500)
    const buttons = await page.locator('.model-viewer .tool-button').allTextContents()
    console.log('3D 工具按钮:', buttons.join(' / '))
    await page.getByRole('button', { name: '线框', exact: true }).click()
    await page.getByRole('button', { name: '顶', exact: true }).click()
    await page.waitForTimeout(800)
    console.log('[OK] 3D 着色切换与视图切换未抛错')
    await page.getByRole('button', { name: '自动旋转', exact: true }).click()
    await page.waitForTimeout(300)
    console.log('[OK] 自动旋转切换未抛错')
  }

  await page.screenshot({ path: path.join(__dirname, 'smoke-result.png'), fullPage: false })
  console.log('\n总错误数:', errors.length)
  errors.slice(0, 20).forEach((error) => console.log('  ' + error))
  await browser.close()
  process.exit(errors.length ? 1 : 0)
}

main().catch((error) => {
  console.error('测试脚本失败:', error)
  process.exit(2)
})
