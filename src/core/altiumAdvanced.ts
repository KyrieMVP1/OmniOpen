/**
 * Altium SchDoc/PcbDoc 高级解析
 *
 * 目标：只读地把原理图和 PCB 走线画出来，让用户能"看一眼"。
 * 采用多策略容错：
 *   1) altiumts —— 支持 ASCII 与 OLE2/CFB 二进制，能输出高质量 SVG
 *   2) 二进制记录扫描 —— 对非标准容器，扫描内部残留的 |RECORD=...| 文本记录
 *   3) 明确诊断 —— 都失败时告诉用户文件头类型与可行办法
 *
 * 全部在本地内存完成，不上传任何数据。
 */

export interface AltiumResult {
  /** 原理图/PCB 的 SVG（可直接注入，已做安全清理） */
  svg?: string
  /** 检测到的容器/格式 */
  format: string
  /** 文档种类 */
  documentKind: string
  /** 统计信息，展示在侧栏 */
  info: Record<string, string | number>
  /** 说明/诊断 */
  notes: string[]
  /** 是否成功画出图形 */
  drawn: boolean
  /** 可用于图层切换的 SVG（PCB 各层） */
  layers?: Array<{ name: string; svg: string }>
}

function hexHead(bytes: Uint8Array, length = 16): string {
  return Array.from(bytes.subarray(0, length))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

function decodeLatin1(bytes: Uint8Array): string {
  let text = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    text += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return text
}

/** 清理 SVG：去掉脚本/外部引用，避免本地文件注入风险 */
export function sanitizeSvg(svg: string): string {
  return svg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/on\w+\s*=\s*["'][^"']*["']/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/xlink:href\s*=\s*["'](?!data:)["']/gi, '')
    .replace(/href\s*=\s*["'](?:https?:|\/\/)[^"']*["']/gi, '')
}

/** 策略 1：altiumts 解析（ASCII / CFB 二进制） */
async function parseWithAltiumTs(
  bytes: Uint8Array,
  kind: 'schematic' | 'pcb',
): Promise<AltiumResult | null> {
  try {
    const mod = await import('altiumts')
    const detection = mod.detectAltiumFile(bytes)
    // 只接受能明确识别为 Altium 文档的结果
    const recognized =
      detection.documentKind === 'schematic-document' ||
      detection.documentKind === 'pcb-document' ||
      detection.container === 'cfb'
    if (!recognized) return null

    const { document: doc } = mod.parseAltiumFile(bytes)
    if (!doc) return null

    const info: Record<string, string | number> = {
      '容器': detection.container,
      '文档': detection.documentKind,
      '编码': detection.encoding,
      '置信度': detection.confidence,
    }
    const notes: string[] = [
      `由 altiumts 解析（${detection.container} / ${detection.encoding}）。`,
    ]

    try {
      if (kind === 'schematic') {
        const svg = mod.serializeAltiumSheetToSvg(doc as never)
        if (svg && svg.includes('<svg')) {
          info['图元'] = (doc as { records?: unknown[] }).records?.length ?? '—'
          return { svg: sanitizeSvg(svg), format: detection.container, documentKind: '原理图', info, notes, drawn: true }
        }
      } else {
        const pcbDoc = doc as { components?: unknown[]; nets?: unknown[]; tracks?: unknown[]; pads?: unknown[]; vias?: unknown[] }
        info['器件'] = pcbDoc.components?.length ?? '—'
        info['网络'] = pcbDoc.nets?.length ?? '—'
        info['走线'] = pcbDoc.tracks?.length ?? '—'
        info['焊盘'] = pcbDoc.pads?.length ?? '—'
        info['过孔'] = pcbDoc.vias?.length ?? '—'
        const svg = mod.serializeAltiumPcbToSvg(doc as never)
        if (svg && svg.includes('<svg')) {
          const result: AltiumResult = {
            svg: sanitizeSvg(svg), format: detection.container, documentKind: 'PCB',
            info, notes, drawn: true, layers: [],
          }
          // 常见层单独渲染，便于切换查看走线
          for (const layer of ['TOP', 'BOTTOM', 'TOPSOLDER', 'BOTTOMSOLDER', 'TOPOVERLAY', 'BOTTOMOVERLAY', 'BOARD']) {
            try {
              const layerSvg = mod.serializeAltiumPcbLayerToSvg(doc as never, layer)
              if (layerSvg && layerSvg.includes('<svg') && layerSvg.length > 400) {
                result.layers!.push({ name: layer, svg: sanitizeSvg(layerSvg) })
              }
            } catch { /* 层不存在则跳过 */ }
          }
          return result
        }
      }
    } catch (error) {
      notes.push(`SVG 渲染失败：${String(error)}`)
    }
    return { format: detection.container, documentKind: detection.documentKind, info, notes, drawn: false }
  } catch {
    return null
  }
}

/** 从任意二进制里提取 Altium 文本记录（|RECORD=n|...），对非标准容器兜底 */
function scanTextRecords(bytes: Uint8Array, kind: 'schematic' | 'pcb'): AltiumResult | null {
  const text = decodeLatin1(bytes)
  // Altium 记录以 |RECORD= 开头，字段用 | 分隔；二进制容器里也常以明文残留
  const recordRegex = /\|RECORD=(\d+)\|([^\x00]{0,4000}?)(?=\|RECORD=\d+\||\x00\x00\x00\x00|$)/g
  const records: Array<{ type: number; fields: Record<string, string> }> = []
  let match: RegExpExecArray | null
  while ((match = recordRegex.exec(text)) !== null) {
    const type = Number(match[1])
    const body = match[2]
    const fields: Record<string, string> = {}
    for (const segment of body.split('|')) {
      const eq = segment.indexOf('=')
      if (eq > 0) fields[segment.slice(0, eq).toUpperCase()] = segment.slice(eq + 1)
    }
    if (Object.keys(fields).length) records.push({ type, fields })
  }
  if (records.length < 2) return null

  const info: Record<string, string | number> = { '记录数': records.length }
  const notes = [
    '通过扫描二进制中的明文记录恢复，图形可能不完整。',
    `恢复 ${records.length} 条 RECORD 记录。`,
  ]

  // 把坐标类记录画成简化 SVG
  const shapes: string[] = []
  const width = 1200
  const height = 800
  const num = (v: string | undefined, fallback = 0): number => {
    const n = Number(v ?? '')
    return Number.isFinite(n) ? n : fallback
  }
  const xs: number[] = []
  const ys: number[] = []
  const push = (x1: number, y1: number, x2: number, y2: number, color = '#1f7a4d', w = 1) => {
    xs.push(x1, x2); ys.push(y1, y2)
    shapes.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="${w}"/>`)
  }

  for (const rec of records) {
    const f = rec.fields
    const x = num(f['LOCATION.X'])
    const y = num(f['LOCATION.Y'])
    const cx = num(f['CORNER.X'])
    const cy = num(f['CORNER.Y'])
    if (kind === 'schematic') {
      // RECORD=1 器件（画一个框+标注），2 引脚，27 导线，25 网络标签，34 位号
      if (rec.type === 1) {
        const label = (f['%UTF8%LIBREFERENCE'] || f['LIBREFERENCE'] || f['COMPONENTDESCRIPTION'] || '').slice(0, 24)
        shapes.push(`<rect x="${x - 6}" y="${y - 4}" width="12" height="8" fill="#eaf4ee" stroke="#1f7a4d" stroke-width="0.6"/>`)
        if (label) shapes.push(`<text x="${x - 6}" y="${y - 5}" font-size="2.4" fill="#14532d">${escapeXml(label)}</text>`)
        xs.push(x - 6, x + 6); ys.push(y - 4, y + 4)
      } else if (rec.type === 2 || rec.type === 27) {
        push(x, y, cx, cy, '#2f6f9f', 0.6)
      } else if (rec.type === 34 || rec.type === 25 || rec.type === 17 || rec.type === 18) {
        const t = (f['%UTF8%TEXT'] || f['TEXT'] || f['NAME'] || '').slice(0, 30)
        if (t) {
          shapes.push(`<text x="${x}" y="${y}" font-size="3" fill="#8a3b12">${escapeXml(t)}</text>`)
          xs.push(x); ys.push(y)
        }
      }
    } else {
      // PCB: 1 走线, 2 焊盘(via), 3 pad, 11 过孔等（按常见 PcbDoc 记录号）
      if ((rec.type === 1 || rec.type === 5) && (f['LAYER'] || f['WIDTH'])) {
        push(x, y, cx, cy, f['LAYER'] === 'BOTTOM' ? '#c2410c' : '#1f7a4d', 0.8)
      } else if (rec.type === 2 || rec.type === 3 || rec.type === 11) {
        const r = Math.max(num(f['SIZE']) / 2, 1)
        shapes.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="#1f7a4d"/>`)
        xs.push(x - r, x + r); ys.push(y - r, y + r)
      } else if (f['LOCATION.X'] !== undefined && f['CORNER.X'] !== undefined) {
        push(x, y, cx, cy, '#64748b', 0.4)
      }
    }
  }

  if (!shapes.length || !xs.length) {
    return { format: '扫描记录', documentKind: kind === 'schematic' ? '原理图' : 'PCB', info, notes, drawn: false }
  }

  const minX = Math.min(...xs) - 10
  const maxX = Math.max(...xs) + 10
  const minY = Math.min(...ys) - 10
  const maxY = Math.max(...ys) + 10
  const spanX = Math.max(maxX - minX, 1)
  const spanY = Math.max(maxY - minY, 1)
  const scale = Math.min((width - 40) / spanX, (height - 40) / spanY)
  const ox = (width - spanX * scale) / 2 - minX * scale
  const oy = (height - spanY * scale) / 2 - minY * scale
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" height="100%">` +
    `<rect width="100%" height="100%" fill="#ffffff"/>` +
    `<g transform="translate(${ox} ${oy}) scale(${scale})">${shapes.join('')}</g></svg>`

  return {
    svg, format: '扫描记录', documentKind: kind === 'schematic' ? '原理图' : 'PCB',
    info, notes, drawn: true,
  }
}

function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => (
    ch === '&' ? '&amp;' : ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch === '"' ? '&quot;' : '&apos;'
  ))
}

/** 主入口 */
export async function parseAltiumAdvanced(
  bytes: Uint8Array,
  fileName: string,
): Promise<AltiumResult> {
  const ext = fileName.toLowerCase().split('.').pop() || ''
  const isPcb = /pcb/.test(ext)
  const kind = isPcb ? 'pcb' : 'schematic'
  const head = hexHead(bytes)

  // 先试 altiumts
  const advanced = await parseWithAltiumTs(bytes, kind)
  if (advanced?.drawn) return advanced

  // 扫描明文记录
  const scanned = scanTextRecords(bytes, kind)
  if (scanned?.drawn) {
    if (advanced) scanned.notes = [...advanced.notes, ...scanned.notes]
    return scanned
  }

  // 都失败：给出明确诊断
  const isOle = head.startsWith('d0cf11e0a1b11ae1')
  const isZip = head.startsWith('504b0304')
  const isEncrypted = head.startsWith('181b031a') || /^[0-9a-f]*7c191015/.test(head)
  let guess = '未知二进制容器'
  if (isOle) guess = 'OLE2 / CFB（旧版 Altium）'
  else if (isZip) guess = 'ZIP 容器'
  else if (isEncrypted) guess = '企业透明加密 / DLP 加密壳（非 Altium 格式）'

  const notes = isEncrypted
    ? [
        `文件头 ${head.slice(0, 16)} 是加密壳魔数，与 Altium 原生格式（OLE2 / ASCII 记录）不符，读到的是密文，不是原理图 / PCB 数据。`,
        '原因：公司透明加密按进程授信，只有 Altium 等白名单程序能读到明文，本软件读到的是密文，换任何解析库都无法还原。',
        '可行办法：① 请 IT 把 OmniOpen.exe 加入加密白名单，之后本软件读到明文即可直接渲染原理图与分层走线；② 在已授信的 Altium 中导出 PDF / SVG 或另存为 ASCII（确认导出件是明文）；③ 走公司流程申请解密 / 外发版本。',
        '本软件不会尝试破解或绕过加密；仅做只读预览，不修改原文件、不上传。',
      ]
    : [
        `识别为 ${guess}，当前查看器未能恢复出可绘制的图形。`,
        '建议：在 Altium Designer 中打开后，另存为 ASCII 格式（.SchDoc / .PcbDoc 的 ASCII 版本），或用 File » Export » SVG/PDF 导出后再用本软件查看。',
        '本软件仅做只读预览，不修改原文件，也不会上传。',
      ]

  return {
    format: guess,
    documentKind: kind === 'schematic' ? '原理图' : 'PCB',
    info: { '文件头': head.slice(0, 32), '大小': bytes.length },
    notes: [
      ...notes,
      ...(advanced?.notes ?? []),
      ...(scanned?.notes ?? []),
    ],
    drawn: false,
  }
}
