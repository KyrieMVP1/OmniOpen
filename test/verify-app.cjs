const { spawn } = require('child_process')
const path = require('path')

const exe = path.join(__dirname, '..', 'dist', 'win-unpacked', 'OmniOpen.exe')
const child = spawn(exe, [], { stdio: ['ignore', 'pipe', 'pipe'] })
let output = ''
child.stdout.on('data', (d) => { output += d.toString() })
child.stderr.on('data', (d) => { output += d.toString() })

setTimeout(() => {
  console.log('进程存活:', !child.killed && child.exitCode === null)
  console.log('退出码:', child.exitCode)
  console.log('输出:', output.slice(0, 500) || '(无)')
  child.kill()
  setTimeout(() => process.exit(0), 500)
}, 6000)

child.on('error', (error) => {
  console.log('启动失败:', error.message)
  process.exit(1)
})
