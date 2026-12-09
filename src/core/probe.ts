import type { ViewerKind, EncryptionHint } from './types'

/**
 * 扩展名 → 查看器类型。
 * unsupported 表示「已识别但明确没有可用解析器」，统一走诊断页，
 * 避免回退到同类型的其他查看器后只抛出含糊的报错或显示乱码。
 */
const EXT_KIND: Record<string, ViewerKind> = {
  c: 'code', h: 'code', cpp: 'code', hpp: 'code', cc: 'code', cxx: 'code', hh: 'code',
  ino: 'code', s: 'code', asm: 'code', ld: 'code', map: 'code', v: 'code', sv: 'code',
  vhd: 'code', vhdl: 'code', ucf: 'code', xdc: 'code', qsf: 'code',
  py: 'code', js: 'code', ts: 'code', jsx: 'code', tsx: 'code', java: 'code', cs: 'code',
  go: 'code', rs: 'code', php: 'code', rb: 'code', swift: 'code', kt: 'code', lua: 'code',
  sh: 'code', ps1: 'code', bat: 'code', sql: 'code', json: 'code', yaml: 'code', yml: 'code',
  toml: 'code', ini: 'code', conf: 'code', xml: 'code', properties: 'code', log: 'code',
  txt: 'code', rst: 'code', makefile: 'code', cmake: 'code', gradle: 'code',
  md: 'markdown', markdown: 'markdown',
  csv: 'csv', tsv: 'csv',
  png: 'image', jpg: 'image', jpeg: 'image', gif: 'image', webp: 'image', bmp: 'image',
  svg: 'image', tiff: 'image', tif: 'image', ico: 'image', avif: 'image',
  stl: 'model3d', obj: 'model3d', ply: 'model3d', gltf: 'model3d', glb: 'model3d',
  '3mf': 'model3d',
  step: 'model3d', stp: 'model3d', iges: 'model3d', igs: 'model3d',
  schdoc: 'eda', pcbdoc: 'eda', schlib: 'eda', pcblib: 'eda',
  prjpcb: 'eda', gbr: 'eda', ger: 'eda', gtl: 'eda', gbl: 'eda', gts: 'eda', gbs: 'eda',
  gto: 'eda', gbo: 'eda', gtp: 'eda', gbp: 'eda', drl: 'eda', xln: 'eda',
  kicad_sch: 'eda', kicad_pcb: 'eda', sch: 'eda', brd: 'eda', net: 'eda',
  zip: 'archive', '7z': 'archive', rar: 'archive', tgz: 'archive', gz: 'archive', tar: 'archive',
  pdf: 'pdf',
  docx: 'office', xlsx: 'office', xls: 'office', pptx: 'office',
  bin: 'hex', hex: 'hex', ihex: 'hex', elf: 'hex', exe: 'hex', dll: 'hex', dat: 'hex',
  // 明确不支持：3D 交换格式 / 点云 / 商业 CAD / 旧版 Office
  usdz: 'unsupported', fbx: 'unsupported', dae: 'unsupported', '3ds': 'unsupported',
  off: 'unsupported', amf: 'unsupported', pcd: 'unsupported', las: 'unsupported',
  laz: 'unsupported', gcode: 'unsupported',
  sldprt: 'unsupported', sldasm: 'unsupported', slddrw: 'unsupported',
  catpart: 'unsupported', catproduct: 'unsupported', prt: 'unsupported',
  ipt: 'unsupported', iam: 'unsupported', par: 'unsupported',
  jt: 'unsupported', x_t: 'unsupported', x_b: 'unsupported', sat: 'unsupported',
  sab: 'unsupported', '3dm': 'unsupported', dwg: 'unsupported', dxf: 'unsupported',
  doc: 'unsupported', ppt: 'unsupported',
}

export function extensionOf(name: string): string {
  const parts = name.toLowerCase().split('.')
  if (parts.length < 2) return ''
  return parts[parts.length - 1]
}

async function readHead(file: File, length: number): Promise<Uint8Array> {
  const buffer = await file.slice(0, length).arrayBuffer()
  return new Uint8Array(buffer)
}

function looksLikeText(bytes: Uint8Array): boolean {
  if (bytes.length === 0) return true
  let control = 0
  const sample = bytes.subarray(0, Math.min(bytes.length, 2048))
  for (const b of sample) {
    if (b === 0) return false
    if (b < 9 || (b > 13 && b < 32)) control++
  }
  return control / sample.length < 0.05
}

export async function probeFile(file: File): Promise<ViewerKind> {
  const ext = extensionOf(file.name)
  const known = EXT_KIND[ext]
  if (known) return known
  // 未知扩展名按内容降级：可读文本 → 代码视图，二进制 → Hex 视图（永不白屏）
  const head = await readHead(file, 4096)
  return looksLikeText(head) ? 'code' : 'hex'
}

export function detectEncoding(bytes: Uint8Array): { text: string; encoding: string } {
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return { text: new TextDecoder('utf-8').decode(bytes.subarray(3)), encoding: 'UTF-8 BOM' }
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return { text: new TextDecoder('utf-16le').decode(bytes.subarray(2)), encoding: 'UTF-16LE' }
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return { text: new TextDecoder('utf-16be').decode(bytes.subarray(2)), encoding: 'UTF-16BE' }
  }
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), encoding: 'UTF-8' }
  } catch {
    try {
      return { text: new TextDecoder('gbk').decode(bytes), encoding: 'GBK' }
    } catch {
      return { text: new TextDecoder('utf-8').decode(bytes), encoding: 'UTF-8 (含无效字节)' }
    }
  }
}

export const KIND_LABEL: Record<ViewerKind, string> = {
  code: '代码 / 文本',
  markdown: 'Markdown 文档',
  image: '图片',
  csv: '表格数据',
  hex: '二进制',
  model3d: '3D 模型',
  eda: 'EDA / PCB',
  pdf: 'PDF 文档',
  office: 'Office 文档',
  archive: '压缩包',
  unsupported: '暂不支持的格式',
  folder: '文件夹',
  unknown: '未知格式',
}

/**
 * 企业透明加密 / DLP 识别
 *
 * 透明加密驱动在写入时自动加密、在授信进程（Altium、Office 等）读取时自动解密；
 * 非授信进程（本软件）直接读磁盘拿到的是密文，文件头是加密壳自己的魔数，
 * 任何第三方解析器都无法还原内容。检测分两级：
 *   high   —— 命中已知加密壳魔数（本机用户环境已确认）
 *   medium —— 扩展名声明的格式有固定魔数，但头不匹配且内容呈高熵随机分布
 */
const ENCRYPTION_MAGICS: Array<{ prefix: string; label: string }> = [
  { prefix: '181b031a1510197c', label: '企业透明加密 / DLP 加密壳' },
]

function headAscii(b: Uint8Array, start: number, len: number): string {
  let s = ''
  for (let i = start; i < start + len && i < b.length; i++) s += String.fromCharCode(b[i])
  return s
}

function headEq(b: Uint8Array, sig: number[]): boolean {
  return sig.every((v, i) => b[i] === v)
}

function headHex(b: Uint8Array): string {
  return Array.from(b.subarray(0, 16), (x) => x.toString(16).padStart(2, '0')).join('')
}

/** 256 字节样本里出现 >90 种不同字节 → 近似随机（加密 / 压缩数据） */
function highEntropy(b: Uint8Array): boolean {
  const sample = b.subarray(0, Math.min(b.length, 256))
  if (sample.length < 32) return false
  const seen = new Set<number>()
  for (const x of sample) seen.add(x)
  return seen.size > 90
}

const OLE2 = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]
/** Altium / 旧版 Office：合法形态为 OLE2 或明文记录文本 */
const ALT_OLE_OR_TEXT = ['schdoc', 'pcbdoc', 'schlib', 'pcblib', 'xls', 'doc', 'ppt']

type MagicRule = (b: Uint8Array) => boolean
const isZip = (b: Uint8Array) =>
  headEq(b, [0x50, 0x4b, 0x03, 0x04]) ||
  headEq(b, [0x50, 0x4b, 0x05, 0x06]) ||
  headEq(b, [0x50, 0x4b, 0x07, 0x08])

const MAGIC_RULES: Record<string, MagicRule> = {
  pdf: (b) => headAscii(b, 0, 4) === '%PDF',
  png: (b) => headEq(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  jpg: (b) => headEq(b, [0xff, 0xd8, 0xff]),
  jpeg: (b) => headEq(b, [0xff, 0xd8, 0xff]),
  gif: (b) => headAscii(b, 0, 4) === 'GIF8',
  bmp: (b) => headAscii(b, 0, 2) === 'BM',
  webp: (b) => headAscii(b, 0, 4) === 'RIFF' && headAscii(b, 8, 4) === 'WEBP',
  tiff: (b) => headEq(b, [0x49, 0x49, 0x2a, 0x00]) || headEq(b, [0x4d, 0x4d, 0x00, 0x2a]),
  tif: (b) => headEq(b, [0x49, 0x49, 0x2a, 0x00]) || headEq(b, [0x4d, 0x4d, 0x00, 0x2a]),
  ico: (b) => headEq(b, [0x00, 0x00, 0x01, 0x00]),
  zip: isZip, docx: isZip, xlsx: isZip, pptx: isZip, '3mf': isZip,
  glb: (b) => headAscii(b, 0, 4) === 'glTF',
  gz: (b) => headEq(b, [0x1f, 0x8b]),
  tgz: (b) => headEq(b, [0x1f, 0x8b]),
  '7z': (b) => headEq(b, [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]),
  rar: (b) => headAscii(b, 0, 4) === 'Rar!',
  elf: (b) => headEq(b, [0x7f, 0x45, 0x4c, 0x46]),
  exe: (b) => headAscii(b, 0, 2) === 'MZ',
  dll: (b) => headAscii(b, 0, 2) === 'MZ',
}

/** 返回 null 表示未发现加密迹象；调用方据此决定是否显示加密诊断页 */
export function detectEncryption(head: Uint8Array, ext: string): EncryptionHint | null {
  const hex = headHex(head)
  const known = ENCRYPTION_MAGICS.find((m) => hex.startsWith(m.prefix))
  if (known) {
    return {
      label: `${known.label}（命中已知加密壳特征）`,
      head: hex,
      confidence: 'high',
      declaredFormat: ext,
    }
  }

  let valid: boolean | null = null
  if (ALT_OLE_OR_TEXT.includes(ext)) {
    valid = headEq(head, OLE2) || (head.length > 8 && looksLikeText(head))
  } else {
    const rule = MAGIC_RULES[ext]
    if (rule) valid = rule(head)
  }
  if (valid === null || valid || !highEntropy(head)) return null

  return {
    label: `文件头与 .${ext} 的原生魔数不符，且内容呈高熵随机分布，疑似被透明加密`,
    head: hex,
    confidence: 'medium',
    declaredFormat: ext,
  }
}
