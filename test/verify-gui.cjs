const { spawn } = require('child_process')
const http = require('http')
const path = require('path')

const exe = path.resolve(__dirname, '../dist/win-unpacked/OmniOpen.exe')
const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE // 关键：WorkBuddy 注入的该变量会让 Electron 退化为 Node 模式
env.OMNIOPEN_DEBUG = '1'

const p = spawn(exe, ['--remote-debugging-port=9222'], {
  stdio: ['ignore', 'pipe', 'pipe'],
  env,
  windowsHide: false,
})
let out = ''
p.stdout.on('data', (d) => (out += d.toString()))
p.stderr.on('data', (d) => (out += d.toString()))
p.on('exit', (c) => console.log('进程退出 code:', c))

function getJSON(url) {
  return new Promise((resolve) => {
    const req = http.get(url, (res) => {
      let body = ''
      res.on('data', (d) => (body += d))
      res.on('end', () => resolve({ status: res.statusCode, body }))
    })
    req.on('error', (e) => resolve({ error: e.message }))
    req.setTimeout(1500, () => {
      req.destroy()
      resolve({ error: 'timeout' })
    })
  })
}

;(async () => {
  for (let i = 0; i < 12; i++) {
    await new Promise((r) => setTimeout(r, 1000))
    const r = await getJSON('http://127.0.0.1:9222/json/version')
    if (r.body) {
      console.log('CDP 就绪:', r.body.slice(0, 260))
      const list = await getJSON('http://127.0.0.1:9222/json/list')
      console.log('页面:', (list.body || '').slice(0, 600))
      break
    }
    if (p.exitCode !== null) {
      console.log('进程提前退出 code=', p.exitCode)
      break
    }
  }
  console.log('主进程日志:', out.slice(0, 800) || '(无)')
  if (p.exitCode === null) {
    console.log('窗口保持运行 -> GUI 启动成功')
    p.kill()
  }
})()
