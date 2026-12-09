/**
 * 从 promo.html 的 SUBS 数组导出字幕文件（单一数据源，避免音画不同步）
 * 产出：out/OmniOpen-字幕.srt（B站外挂字幕）、out/OmniOpen-字幕.ass（可自行改样式）
 */
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, 'promo.html'), 'utf8');
const m = html.match(/const SUBS = (\[[\s\S]*?\n\]);/);
if (!m) {
  console.error('未找到 SUBS 数组');
  process.exit(1);
}
const SUBS = eval(m[1]);

const pad = (n, l = 2) => String(n).padStart(l, '0');
function srtTime(sec) {
  const ms = Math.round(sec * 1000);
  const h = Math.floor(ms / 3600000);
  const mi = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const r = ms % 1000;
  return `${pad(h)}:${pad(mi)}:${pad(s)},${pad(r, 3)}`;
}
function assTime(sec) {
  const cs = Math.round(sec * 100);
  const h = Math.floor(cs / 360000);
  const mi = Math.floor((cs % 360000) / 6000);
  const s = Math.floor((cs % 6000) / 100);
  const c = cs % 100;
  return `${h}:${pad(mi)}:${pad(s)}.${pad(c)}`;
}

const outDir = path.join(__dirname, 'out');
fs.mkdirSync(outDir, { recursive: true });

// SRT
const srt = SUBS.map((c, i) => `${i + 1}\n${srtTime(c.a)} --> ${srtTime(c.b)}\n${c.s}\n`).join('\n');
fs.writeFileSync(path.join(outDir, 'OmniOpen-字幕.srt'), srt, 'utf8');

// ASS（1920x1080，底部居中，微软雅黑）
const head = `[Script Info]
Title: 万开 OmniOpen 宣传片字幕
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Sub,Microsoft YaHei,52,&H00F7FFFF,&H000000FF,&H00140F03,&H64000000,-1,0,0,0,100,100,1,0,1,2.2,1.4,2,120,120,58,134

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;
const assBody = SUBS.map((c) => `Dialogue: 0,${assTime(c.a)},${assTime(c.b)},Sub,,0,0,0,,${c.s}`).join('\n');
fs.writeFileSync(path.join(outDir, 'OmniOpen-字幕.ass'), head + assBody + '\n', 'utf8');

console.log(`导出 ${SUBS.length} 条字幕`);
SUBS.forEach((c, i) => console.log(` ${pad(i + 1)}  ${c.a.toFixed(2)}-${c.b.toFixed(2)}  ${c.s}`));
