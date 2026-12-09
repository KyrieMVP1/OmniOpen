import { extensionOf } from './probe'

export type Primitive =
  | { kind: 'line'; x1: number; y1: number; x2: number; y2: number; w: number; layer: string }
  | { kind: 'circle'; cx: number; cy: number; r: number; layer: string; filled: boolean }
  | { kind: 'rect'; x: number; y: number; w: number; h: number; layer: string; filled: boolean }
  | { kind: 'text'; x: number; y: number; text: string; layer: string }

export interface ParsedEda {
  primitives: Primitive[]
  layers: string[]
  notes: string[]
  label: string
  supported: boolean
}

const empty = (label: string, supported = true): ParsedEda => ({
  primitives: [], layers: [], notes: [], label, supported,
})

function addLayer(result: ParsedEda, layer: string) {
  if (layer && !result.layers.includes(layer)) result.layers.push(layer)
}

function coordinateScale(text: string): { scale: number; inch: boolean } {
  const fs = text.match(/%FS[AT][LI]X(\d)(\d)Y(\d)(\d)\*%/)
  const decimals = fs ? Number(fs[2]) : 6
  const inch = /%MOIN\*%/.test(text)
  return { scale: Math.pow(10, -decimals), inch }
}

function toNumber(value: string, scale: number, inch: boolean): number {
  const num = Number(value) * scale
  return inch ? num * 25.4 : num
}

export function parseGerber(text: string, label: string): ParsedEda {
  const result = empty(label)
  const { scale, inch } = coordinateScale(text)
  const apertures = new Map<number, { shape: string; size: number; second: number }>()
  let currentAperture = 0
  let x = 0
  let y = 0
  let previousX = 0
  let previousY = 0
  let interpolation = 1

  const commands = text.replace(/\s+/g, '').replace(/\*%/g, '*\n').split(/[\n*]/)
  for (const command of commands) {
    if (!command) continue
    if (command.startsWith('%ADD')) {
      const match = command.match(/^%ADD(\d+)([A-Z])([^,]*)(?:,(.+))?$/)
      if (match) apertures.set(Number(match[1]), {
        shape: match[2], size: Number(match[3] || '0') * (inch ? 25.4 : 1),
        second: Number(match[4] || match[3] || '0') * (inch ? 25.4 : 1),
      })
      continue
    }
    if (command.startsWith('%')) continue
    if (command.startsWith('G04')) continue

    const op = command.match(/D(\d+)$/)
    const operation = op ? Number(op[1]) : 0
    const coords = command.match(/X(-?\d+)?Y(-?\d+)?/)
    if (coords && coords[1] !== undefined) x = toNumber(coords[1], scale, inch)
    if (coords && coords[2] !== undefined) y = toNumber(coords[2], scale, inch)
    const g = command.match(/G0([123])/)
    if (g) interpolation = Number(g[1])

    const aperture = apertures.get(currentAperture)
    const width = aperture?.size || 0.15
    if (operation === 1 && aperture) {
      result.primitives.push({ kind: 'line', x1: previousX, y1: previousY, x2: x, y2: y, w: width, layer: label })
    } else if (operation === 3 && aperture) {
      result.primitives.push({
        kind: aperture.shape === 'C' ? 'circle' : 'rect',
        cx: x, cy: y, x, y,
        r: width / 2,
        w: width, h: aperture.second || width,
        layer: label, filled: true,
      } as Primitive)
    } else if (operation === 10) {
      const d = command.match(/D(\d+)/)
      if (d) currentAperture = Number(d[1])
    }
    if (operation === 1 || operation === 2 || operation === 3) {
      previousX = x
      previousY = y
    }
    void interpolation
  }
  addLayer(result, label)
  result.notes.push(`图元 ${result.primitives.length} 个`, `光圈 ${apertures.size} 个`, `单位 ${inch ? '英寸' : '毫米'}`)
  return result
}

export function parseExcellon(text: string, label: string): ParsedEda {
  const result = empty(label)
  const { scale, inch } = coordinateScale(text)
  const tools = new Map<number, number>()
  let currentTool = 0
  let x = 0
  let y = 0

  const lines = text.split('\n')
  for (const raw of lines) {
    const line = raw.trim()
    if (!line || line.startsWith(';') || line.startsWith('G') || line.startsWith('%')) continue
    const toolDef = line.match(/^T(\d+)C([\d.]+)/)
    if (toolDef) {
      tools.set(Number(toolDef[1]), Number(toolDef[2]) * (inch ? 25.4 : 1))
      continue
    }
    const toolSelect = line.match(/^T(\d+)$/)
    if (toolSelect) { currentTool = Number(toolSelect[1]); continue }
    const coord = line.match(/X(-?\d+)?Y(-?\d+)?/)
    if (coord) {
      if (coord[1]) x = toNumber(coord[1], scale, inch)
      if (coord[2]) y = toNumber(coord[2], scale, inch)
      const diameter = tools.get(currentTool) || 0.8
      result.primitives.push({ kind: 'circle', cx: x, cy: y, r: diameter / 2, layer: label, filled: true })
    }
  }
  addLayer(result, label)
  result.notes.push(`钻孔 ${result.primitives.length} 个`, `刀具 ${tools.size} 把`)
  return result
}

type SExp = string | SExp[]

function tokenize(text: string): string[] {
  const tokens: string[] = []
  let i = 0
  while (i < text.length) {
    const char = text[i]
    if (char === '(' || char === ')') { tokens.push(char); i++; continue }
    if (char === '"') {
      let value = ''
      i++
      while (i < text.length && text[i] !== '"') {
        if (text[i] === '\\' && i + 1 < text.length) { value += text[i + 1]; i += 2 }
        else { value += text[i]; i++ }
      }
      i++
      tokens.push(`"${value}"`)
      continue
    }
    if (/\s/.test(char)) { i++; continue }
    let value = ''
    while (i < text.length && !/[\s()]/.test(text[i])) { value += text[i]; i++ }
    tokens.push(value)
  }
  return tokens
}

function parseSExp(text: string): SExp[] {
  const tokens = tokenize(text)
  let index = 0
  const parseOne = (): SExp => {
    const token = tokens[index++]
    if (token === '(') {
      const list: SExp[] = []
      while (index < tokens.length && tokens[index] !== ')') list.push(parseOne())
      index++
      return list
    }
    return token.startsWith('"') ? token.slice(1, -1) : token
  }
  const out: SExp[] = []
  while (index < tokens.length) out.push(parseOne())
  return out
}

function isList(value: SExp | undefined): value is SExp[] {
  return Array.isArray(value)
}

function head(node: SExp): string {
  return isList(node) && typeof node[0] === 'string' ? node[0] : ''
}

function children(node: SExp, name: string): SExp[] {
  return isList(node) ? node.filter((child) => head(child) === name) : []
}

function first(node: SExp, name: string): SExp | undefined {
  return children(node, name)[0]
}

function numbers(node: SExp, path: string[]): number[] {
  let current: SExp | undefined = node
  for (const part of path) {
    current = first(current!, part)
    if (!current) return []
  }
  if (!isList(current)) return []
  return current.filter((item): item is string => typeof item === 'string' && !Number.isNaN(Number(item))).map(Number)
}

export function parseKiCad(text: string, isPcb: boolean, label: string): ParsedEda {
  const result = empty(label)
  const root = parseSExp(text)[0]
  if (!root) { result.notes.push('未能解析 S-expression'); return result }

  if (!isPcb) {
    for (const symbol of children(root, 'symbol')) {
      const at = numbers(symbol, ['at'])
      const reference = first(symbol, 'property')
      let name = ''
      for (const property of children(symbol, 'property')) {
        if (isList(property) && property[1] === 'Reference') name = String(property[2] ?? '')
      }
      if (at.length >= 2) {
        result.primitives.push({ kind: 'rect', x: at[0] - 3, y: at[1] - 2, w: 6, h: 4, layer: '符号', filled: false })
        if (name) result.primitives.push({ kind: 'text', x: at[0], y: at[1] - 3, text: name, layer: '位号' })
        void reference
      }
    }
    for (const wire of children(root, 'wire')) {
      const pts = first(wire, 'pts')
      const coordinates = isList(pts) ? children(pts, 'xy').map((xy) => numbers(xy, [])).filter((pair) => pair.length >= 2) : []
      if (coordinates.length >= 2) {
        result.primitives.push({
          kind: 'line', x1: coordinates[0][0], y1: coordinates[0][1],
          x2: coordinates[1][0], y2: coordinates[1][1], w: 0.2, layer: '导线',
        })
      }
    }
    for (const junction of children(root, 'junction')) {
      const at = numbers(junction, ['at'])
      if (at.length >= 2) result.primitives.push({ kind: 'circle', cx: at[0], cy: at[1], r: 0.6, layer: '节点', filled: true })
    }
  } else {
    for (const name of ['gr_line', 'segment', 'gr_rect']) {
      for (const node of children(root, name)) {
        const start = numbers(node, ['start'])
        const end = numbers(node, ['end'])
        const width = numbers(node, ['stroke', 'width'])[0] ?? numbers(node, ['width'])[0] ?? 0.2
        const layerNode = first(node, 'layer')
        const layer = isList(layerNode) ? String(layerNode[1] ?? name) : name
        if (start.length >= 2 && end.length >= 2) {
          result.primitives.push({ kind: name === 'gr_rect' ? 'rect' : 'line', x1: start[0], y1: start[1], x2: end[0], y2: end[1], x: start[0], y: start[1], w: width, h: end[1] - start[1], layer } as Primitive)
        }
      }
    }
    for (const via of children(root, 'via')) {
      const at = numbers(via, ['at'])
      const size = numbers(via, ['size'])[0] ?? 0.8
      if (at.length >= 2) result.primitives.push({ kind: 'circle', cx: at[0], cy: at[1], r: size / 2, layer: '过孔', filled: true })
    }
    for (const footprint of children(root, 'footprint')) {
      const at = numbers(footprint, ['at'])
      let reference = ''
      for (const property of children(footprint, 'property')) {
        if (isList(property) && property[1] === 'Reference') reference = String(property[2] ?? '')
      }
      if (at.length >= 2) {
        result.primitives.push({ kind: 'rect', x: at[0] - 2, y: at[1] - 2, w: 4, h: 4, layer: '封装', filled: false })
        if (reference) result.primitives.push({ kind: 'text', x: at[0], y: at[1] - 3, text: reference, layer: '位号' })
      }
    }
  }

  result.layers = Array.from(new Set(result.primitives.map((p) => p.layer)))
  result.notes.push(`图元 ${result.primitives.length} 个`, `图层 ${result.layers.length} 个`, 'KiCad 概览视图，非电气检查')
  return result
}

export function parseAltiumSchText(text: string, label: string): ParsedEda {
  const result = empty(label)
  const chunks = text.split(/(?=\|RECORD=)/)
  let components = 0
  let wires = 0
  for (const chunk of chunks) {
    const record = chunk.match(/\|RECORD=(\d+)\|/)
    if (!record) continue
    const fields: Record<string, string> = {}
    for (const match of chunk.matchAll(/\|?([A-Z_][A-Z0-9_]*)=([^|\r\n]*)/g)) fields[match[1]] = match[2].trim()
    const type = Number(record[1])
    const x = Number(fields.X ?? fields.X1 ?? NaN)
    const y = Number(fields.Y ?? fields.Y1 ?? NaN)
    if (type === 1 && Number.isFinite(x) && Number.isFinite(y)) {
      components++
      result.primitives.push({ kind: 'rect', x: x - 400, y: y - 250, w: 800, h: 500, layer: '器件', filled: false })
      const designator = fields.DESIGNATOR || fields.LIBREFERENCE || ''
      if (designator) result.primitives.push({ kind: 'text', x, y: y - 300, text: designator, layer: '位号' })
    } else if (type === 4) {
      const x2 = Number(fields.X2 ?? NaN)
      const y2 = Number(fields.Y2 ?? NaN)
      if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(x2) && Number.isFinite(y2)) {
        wires++
        result.primitives.push({ kind: 'line', x1: x, y1: y, x2, y2, w: 20, layer: '导线' })
      }
    } else if (Number.isFinite(x) && Number.isFinite(y) && result.primitives.length < 4000) {
      result.primitives.push({ kind: 'circle', cx: x, cy: y, r: 30, layer: `记录 ${type}`, filled: true })
    }
  }
  result.layers = Array.from(new Set(result.primitives.map((p) => p.layer)))
  result.notes.push(`器件 ${components} 个`, `导线 ${wires} 段`, 'Altium 原理图概览，按内部记录提取，非精确电气视图')
  return result
}

export function altiumFallback(label: string, streams: Array<{ name: string; size: number }>, strings: string[]): ParsedEda {
  const result = empty(label, false)
  result.notes.push(...streams.slice(0, 12).map((s) => `流 ${s.name} · ${s.size.toLocaleString()} 字节`))
  if (strings.length) result.notes.push('可识别文本：', ...strings.slice(0, 30).map((s) => `　${s}`))
  result.notes.push('此二进制格式仅提供结构概览，完整布局请用 Altium Designer 打开')
  return result
}

export function parseByExtension(name: string, buffer: ArrayBuffer): ParsedEda {
  const ext = extensionOf(name)
  const decoder = new TextDecoder('utf-8')
  const text = decoder.decode(buffer)
  if (ext === 'gbr' || ext === 'ger' || ['gtl', 'gbl', 'gts', 'gbs', 'gto', 'gbo', 'gtp', 'gbp'].includes(ext)) {
    return parseGerber(text, name)
  }
  if (ext === 'drl' || ext === 'xln') return parseExcellon(text, name)
  if (ext === 'kicad_sch') return parseKiCad(text, false, name)
  if (ext === 'kicad_pcb') return parseKiCad(text, true, name)
  if (ext === 'sch' || ext === 'brd') {
    return text.includes('kicad') || text.includes('EESchema')
      ? parseKiCad(text, ext === 'brd', name)
      : resultUnknown(name)
  }
  return resultUnknown(name)
}

function resultUnknown(name: string): ParsedEda {
  const result = empty(name, false)
  result.notes.push('未识别的 EDA 文件结构', '可尝试另存为 Gerber、KiCad 或 STEP 格式')
  return result
}
