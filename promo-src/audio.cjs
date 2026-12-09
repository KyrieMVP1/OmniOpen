// 纯 JS 合成 48 秒原创配乐（无版权素材），写 WAV
// 0–8s 是「起因」段前奏：轻铺长音 + 文件落地 tick + 上行 riser；8s 起接原 40s 主体
const fs = require('fs')
const path = require('path')

const SR = 44100
const DUR = 48
const OFF = 8 // 主体起点
const N = SR * DUR
const L = new Float32Array(N)
const R = new Float32Array(N)

const TAU = Math.PI * 2
const NOTE = { A2: 110, E3: 164.81, A3: 220, C4: 261.63, E4: 329.63, A4: 440 }

function voice(i, v, pan) {
  if (i < 0 || i >= N) return
  const p = Math.max(-1, Math.min(1, pan))
  const l = Math.cos((p + 1) * Math.PI / 4)
  const r = Math.sin((p + 1) * Math.PI / 4)
  L[i] += v * l
  R[i] += v * r
}

// ---------- pad ----------
function padLevel(t) {
  if (t < OFF) return 0.030 + 0.038 * Math.min(1, t / 6.5) // 前奏轻铺
  const u = t - OFF
  if (u < 1) return 0.068 + u * 0.007
  if (u < 6.2) return 0.075
  if (u < 15) return 0.082
  if (u < 26.8) return 0.088
  if (u < 33.4) return 0.070
  if (u < 38) return 0.085
  return Math.max(0, 0.085 * (1 - (u - 38) / 2))
}

for (let i = 0; i < N; i++) {
  const t = i / SR
  const u = t - OFF
  const lvl = padLevel(t)
  const bright = t < OFF ? 0.72 : u >= 33.4 ? 1.0 : 0.85
  const lfo = 0.82 + 0.18 * Math.sin(TAU * 0.07 * t)
  const p =
    0.55 * Math.sin(TAU * NOTE.A2 * t) +
    0.30 * Math.sin(TAU * NOTE.E3 * t + 0.6) +
    0.28 * Math.sin(TAU * NOTE.A3 * t + 1.3) * bright +
    0.18 * Math.sin(TAU * NOTE.C4 * t + 2.1) * bright +
    0.10 * Math.sin(TAU * (NOTE.A3 * 1.003) * t)
  voice(i, p * lvl * lfo, 0)
}

// ---------- arpeggio ----------
const arpSeq = [NOTE.A3, NOTE.C4, NOTE.E4, NOTE.A4, NOTE.E4, NOTE.C4]
for (let k = 0; k * 0.25 < DUR; k++) {
  const t0 = k * 0.25
  const u = t0 - OFF
  const inA = u >= 6 && u < 15
  const inB = u >= 33.5 && u < 38.5
  if (!inA && !inB) continue
  const f = arpSeq[k % arpSeq.length]
  const amp = inA ? 0.045 : 0.05
  const pan = (k % 2 === 0 ? -0.35 : 0.35)
  const len = Math.floor(SR * 0.9)
  const start = Math.floor(t0 * SR)
  for (let j = 0; j < len; j++) {
    const dt = j / SR
    const env = Math.exp(-dt * 7) * Math.min(1, dt * 200)
    const v = (Math.sin(TAU * f * dt) * 0.7 + Math.sin(TAU * f * 2 * dt) * 0.2) * env * amp
    voice(start + j, v, pan)
  }
}

// ---------- kick (120 BPM) ----------
for (let k = 0; k * 0.5 < DUR; k++) {
  const t0 = k * 0.5
  const u = t0 - OFF
  if (u < 6) continue
  const amp = u < 15 ? 0.11 : u < 26.8 ? 0.17 : u < 33.4 ? 0.085 : 0.13
  const start = Math.floor(t0 * SR)
  const len = Math.floor(SR * 0.34)
  for (let j = 0; j < len; j++) {
    const dt = j / SR
    const f = 62 - 34 * Math.min(dt / 0.1, 1)
    const env = Math.exp(-dt * 13)
    voice(start + j, Math.sin(TAU * f * dt) * env * amp, 0)
  }
}

// ---------- noise helpers ----------
let seed = 12345
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff * 2 - 1 }

// ---------- hat ----------
for (let k = 0; k * 0.25 < DUR; k++) {
  const t0 = k * 0.25
  const u = t0 - OFF
  const on = (u >= 15 && u < 33.4) || (u >= 6 && u < 15 && k % 2 === 1)
  if (!on) continue
  const start = Math.floor(t0 * SR)
  const len = Math.floor(SR * 0.07)
  const amp = u < 26.8 ? 0.022 : 0.016
  let prev = 0
  for (let j = 0; j < len; j++) {
    const dt = j / SR
    const n = rnd()
    const hp = n - prev * 0.92
    prev = n
    voice(start + j, hp * Math.exp(-dt * 55) * amp, 0.4)
  }
}

// ---------- 前奏：文件落地 tick（与画面 8 个文件对齐）----------
function tick(t0, amp, freq, pan) {
  const start = Math.floor(t0 * SR)
  const len = Math.floor(SR * 0.14)
  for (let j = 0; j < len; j++) {
    const dt = j / SR
    const env = Math.exp(-dt * 46) * Math.min(1, dt * 500)
    voice(start + j, Math.sin(TAU * freq * dt) * env * amp, pan)
    voice(start + j, (rnd() * 0.35) * env * amp * 0.6, pan * -0.6)
  }
}
const FILE_HITS = [1.55, 2.05, 2.55, 3.05, 3.55, 4.05, 4.55, 5.05]
FILE_HITS.forEach((t0, i) => tick(t0, 0.055, 1050 - (i % 3) * 130, -0.2 + (i % 2) * 0.4))

// 软件开始安装：低沉一点的三下
const INST_HITS = [2.15, 2.85, 3.55, 4.25]
INST_HITS.forEach((t0) => tick(t0, 0.05, 190, 0.25))

// 前奏末尾的上行 riser，把气口送到 8s 的「能不能只装一个」
function riser(t0, t1, amp) {
  const s = Math.floor(t0 * SR)
  const len = Math.floor((t1 - t0) * SR)
  let prev = 0
  for (let j = 0; j < len; j++) {
    const k = j / len
    const n = rnd()
    const hp = n - prev * 0.86
    prev = n
    voice(s + j, hp * Math.pow(k, 2.2) * amp, Math.sin(k * Math.PI) * 0.45)
    voice(s + j, Math.sin(TAU * (180 + 420 * k * k) * (j / SR)) * Math.pow(k, 3) * amp * 0.25, 0)
  }
}
riser(6.7, 8.05, 0.075)

// ---------- impacts (段落转场) ----------
for (const [when, amp] of [[12.85, 0.30], [34.95, 0.26], [41.45, 0.22]]) {
  const start = Math.floor(when * SR)
  const len = Math.floor(SR * 1.8)
  for (let j = 0; j < len; j++) {
    const dt = j / SR
    const f = 52 - 22 * Math.min(dt / 0.5, 1)
    const env = Math.exp(-dt * 2.6)
    voice(start + j, Math.sin(TAU * f * dt) * env * amp, 0)
    voice(start + j, rnd() * env * 0.05, 0)
  }
}

// ---------- 转场 swoosh ----------
function swoosh(t0, t1, amp) {
  const s0 = Math.floor(t0 * SR)
  const len = Math.floor((t1 - t0) * SR)
  let prev = 0
  for (let j = 0; j < len; j++) {
    const k = j / len
    const n = rnd()
    const hp = n - prev * 0.72
    prev = n
    const env = Math.sin(Math.PI * k) ** 1.4
    voice(s0 + j, hp * env * amp, Math.sin(k * Math.PI * 2) * 0.5)
  }
}
swoosh(13.4, 14.4, 0.10)
swoosh(34.4, 35.4, 0.09)

// ---------- 母带：软限幅 ----------
let peak = 0
for (let i = 0; i < N; i++) {
  L[i] = Math.tanh(L[i] * 1.15)
  R[i] = Math.tanh(R[i] * 1.15)
  peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]))
}
const norm = peak > 0 ? 0.89 / peak : 1
for (let i = 0; i < N; i++) { L[i] *= norm; R[i] *= norm }

// ---------- 写 WAV ----------
const dataBytes = N * 4
const buf = Buffer.alloc(44 + dataBytes)
buf.write('RIFF', 0)
buf.writeUInt32LE(36 + dataBytes, 4)
buf.write('WAVE', 8)
buf.write('fmt ', 12)
buf.writeUInt32LE(16, 16)
buf.writeUInt16LE(1, 20)
buf.writeUInt16LE(2, 22)
buf.writeUInt32LE(SR, 24)
buf.writeUInt32LE(SR * 4, 28)
buf.writeUInt16LE(4, 32)
buf.writeUInt16LE(16, 34)
buf.write('data', 36)
buf.writeUInt32LE(dataBytes, 40)
let off = 44
for (let i = 0; i < N; i++) {
  buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(L[i] * 32767))), off); off += 2
  buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(R[i] * 32767))), off); off += 2
}
const out = path.join(__dirname, 'audio.wav')
fs.writeFileSync(out, buf)
console.log('wav written:', out, (dataBytes / 1024 / 1024).toFixed(1), 'MB, peak', peak.toFixed(3))
