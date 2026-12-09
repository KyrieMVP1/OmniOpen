// 纯 JS 合成 40 秒原创配乐（无版权素材），写 WAV
const fs = require('fs')
const path = require('path')

const SR = 44100
const DUR = 40
const N = SR * DUR
const L = new Float32Array(N)
const R = new Float32Array(N)

const TAU = Math.PI * 2
const NOTE = { A2: 110, E3: 164.81, A3: 220, C4: 261.63, E4: 329.63, A4: 440, F3: 174.61, G3: 196 }

function voice(i, v, pan) {
  if (i < 0 || i >= N) return
  const p = Math.max(-1, Math.min(1, pan))
  const l = Math.cos((p + 1) * Math.PI / 4)
  const r = Math.sin((p + 1) * Math.PI / 4)
  L[i] += v * l
  R[i] += v * r
}

// ---------- pad ----------
// 和声随段落变化：Am -> Am -> Am(低) -> Am 明亮
function padLevel(t) {
  if (t < 1) return t * 0.075
  if (t < 5.6) return 0.075
  if (t < 6.2) return 0.075
  if (t < 15) return 0.082
  if (t < 26.8) return 0.088
  if (t < 33.4) return 0.070
  if (t < 38) return 0.085
  return Math.max(0, 0.085 * (1 - (t - 38) / 2))
}

for (let i = 0; i < N; i++) {
  const t = i / SR
  const lvl = padLevel(t)
  const bright = t >= 33.4 ? 1.0 : 0.85
  const lfo = 0.82 + 0.18 * Math.sin(TAU * 0.07 * t)
  const p =
    0.55 * Math.sin(TAU * NOTE.A2 * t) +
    0.30 * Math.sin(TAU * NOTE.E3 * t + 0.6) +
    0.28 * Math.sin(TAU * NOTE.A3 * t + 1.3) * bright +
    0.18 * Math.sin(TAU * NOTE.C4 * t + 2.1) * bright +
    0.10 * Math.sin(TAU * (NOTE.A3 * 1.003) * t)
  voice(i, p * lvl * lfo, 0)
}

// ---------- arpeggio (6-15s, 33.5-38s) ----------
const arpSeq = [NOTE.A3, NOTE.C4, NOTE.E4, NOTE.A4, NOTE.E4, NOTE.C4]
for (let k = 0; k * 0.25 < DUR; k++) {
  const t0 = k * 0.25
  const inA = t0 >= 6 && t0 < 15
  const inB = t0 >= 33.5 && t0 < 38.5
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
  if (t0 < 6) continue
  const amp = t0 < 15 ? 0.11 : t0 < 26.8 ? 0.17 : t0 < 33.4 ? 0.085 : 0.13
  const start = Math.floor(t0 * SR)
  const len = Math.floor(SR * 0.34)
  for (let j = 0; j < len; j++) {
    const dt = j / SR
    const f = 62 - 34 * Math.min(dt / 0.1, 1)
    const env = Math.exp(-dt * 13)
    voice(start + j, Math.sin(TAU * f * dt) * env * amp, 0)
  }
}

// ---------- hat ----------
let seed = 12345
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff * 2 - 1 }
for (let k = 0; k * 0.25 < DUR; k++) {
  const t0 = k * 0.25
  const on = (t0 >= 15 && t0 < 33.4) || (t0 >= 6 && t0 < 15 && k % 2 === 1)
  if (!on) continue
  const start = Math.floor(t0 * SR)
  const len = Math.floor(SR * 0.07)
  const amp = t0 < 26.8 ? 0.022 : 0.016
  let prev = 0
  for (let j = 0; j < len; j++) {
    const dt = j / SR
    const n = rnd()
    const hp = n - prev * 0.92 // 简易高通
    prev = n
    voice(start + j, hp * Math.exp(-dt * 55) * amp, 0.4)
  }
}

// ---------- impacts (段落转场) ----------
for (const [when, amp] of [[4.85, 0.30], [26.95, 0.26], [33.45, 0.22]]) {
  const start = Math.floor(when * SR)
  const len = Math.floor(SR * 1.8)
  for (let j = 0; j < len; j++) {
    const dt = j / SR
    const f = 52 - 22 * Math.min(dt / 0.5, 1)
    const env = Math.exp(-dt * 2.6)
    voice(start + j, Math.sin(TAU * f * dt) * env * amp, 0)
    // 噪声尾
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
swoosh(5.4, 6.4, 0.10)
swoosh(26.4, 27.4, 0.09)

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
