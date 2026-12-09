import { useEffect, useRef, useState } from 'react'
import { extensionOf } from '../core/probe'
import {
  parseAltiumSchText, altiumFallback, parseByExtension,
  type ParsedEda,
} from '../core/edaParsers'
import { parseAltiumAdvanced, type AltiumResult } from '../core/altiumAdvanced'
import { EdaCanvas } from './EdaCanvas'
import type { ViewerProps } from '../core/types'

const ALTIUM_EXTS = ['schdoc', 'pcbdoc', 'schlib', 'pcblib']

function extractStrings(text: string): string[] {
  return (text.match(/[\x20-\x7e]{5,}/g) || [])
    .filter((value) => /^[A-Za-z0-9_.\-/ ]+$/.test(value))
    .filter((value) => value.length < 80)
    .slice(0, 40)
}

interface SvgViewProps {
  result: AltiumResult
}

function SvgView({ result }: SvgViewProps) {
  const stageRef = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)
  const [position, setPosition] = useState({ x: 0, y: 0 })
  const [layer, setLayer] = useState<string>('all')
  const drag = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null)

  const source = layer === 'all'
    ? result.svg
    : result.layers?.find((item) => item.name === layer)?.svg ?? result.svg

  useEffect(() => { setScale(1); setPosition({ x: 0, y: 0 }); setLayer('all') }, [result])

  const onWheel = (event: React.WheelEvent) => {
    event.preventDefault()
    const stage = stageRef.current
    if (!stage) return
    const rect = stage.getBoundingClientRect()
    const cx = event.clientX - rect.left - rect.width / 2
    const cy = event.clientY - rect.top - rect.height / 2
    const next = Math.min(Math.max(scale * (event.deltaY > 0 ? 0.9 : 1.1), 0.1), 40)
    const ratio = next / scale
    setPosition((prev) => ({ x: cx - (cx - prev.x) * ratio, y: cy - (cy - prev.y) * ratio }))
    setScale(next)
  }

  return (
    <div className="eda-canvas-wrap">
      <div className="eda-layer-bar">
        <button className={`layer-chip ${layer === 'all' ? 'active' : ''}`} onClick={() => setLayer('all')}>全部</button>
        {(result.layers ?? []).map((item) => (
          <button
            key={item.name}
            className={`layer-chip ${layer === item.name ? 'active' : ''}`}
            onClick={() => setLayer(item.name)}
          >{item.name}</button>
        ))}
        <span className="toolbar-spacer" />
        <button className="tool-button" onClick={() => setScale((s) => Math.min(s * 1.25, 40))}>+</button>
        <button className="tool-button" onClick={() => setScale((s) => Math.max(s / 1.25, 0.1))}>−</button>
        <button className="tool-button" onClick={() => { setScale(1); setPosition({ x: 0, y: 0 }) }}>复位</button>
      </div>
      <div
        className="eda-svg-stage"
        ref={stageRef}
        onWheel={onWheel}
        onMouseDown={(event) => { drag.current = { sx: event.clientX, sy: event.clientY, ox: position.x, oy: position.y } }}
        onMouseMove={(event) => {
          if (!drag.current) return
          setPosition({ x: drag.current.ox + event.clientX - drag.current.sx, y: drag.current.oy + event.clientY - drag.current.sy })
        }}
        onMouseUp={() => { drag.current = null }}
        onMouseLeave={() => { drag.current = null }}
      >
        {source && (
          <div
            className="eda-svg-content"
            style={{ transform: `translate(${position.x}px, ${position.y}px) scale(${scale})` }}
            dangerouslySetInnerHTML={{ __html: source }}
          />
        )}
      </div>
    </div>
  )
}

export function EdaViewer({ file, onInfo }: ViewerProps) {
  const [parsed, setParsed] = useState<ParsedEda | null>(null)
  const [altium, setAltium] = useState<AltiumResult | null>(null)
  const [showNotes, setShowNotes] = useState(true)

  useEffect(() => {
    let active = true
    setParsed(null)
    setAltium(null)

    const run = async () => {
      const buffer = await file.handle.arrayBuffer()
      const bytes = new Uint8Array(buffer)
      const ext = extensionOf(file.name)

      if (ALTIUM_EXTS.includes(ext)) {
        const result = await parseAltiumAdvanced(bytes, file.name)
        if (!active) return
        setAltium(result)
        onInfo?.({
          '格式': result.format,
          '文档': result.documentKind,
          ...result.info,
        })
        return
      }

      // 旧版 OLE2 SchDoc 走文本记录解析（保留快速路径）
      if (ext === 'schdoc') {
        try {
          const cfb: any = await import('cfb')
          const container: any = cfb.read(bytes, { type: 'array' })
          const streams: Array<{ name: string; size: number }> = (container.Listing || [])
            .filter((entry: any) => entry.type === 'stream')
            .map((entry: any) => ({ name: String(entry.name), size: Number(entry.content?.byteLength || 0) }))
          const header = cfb.find(container, 'FileHeader')
          const headerText = header?.content ? new TextDecoder('latin1').decode(header.content) : ''
          if (/\|RECORD=\d+\|/.test(headerText)) {
            const result = parseAltiumSchText(headerText, file.name)
            result.notes.unshift(...streams.slice(0, 6).map((s) => `流 ${s.name} · ${s.size.toLocaleString()} 字节`))
            if (active) setParsed(result)
            return
          }
        } catch { /* 交给 parseByExtension 兜底 */ }
      }

      if (active) setParsed(parseByExtension(file.name, buffer))
    }

    run().catch((error: Error) => {
      if (active) setParsed(altiumFallback(file.name, [], [`解析失败：${error.message}`]))
    })
    return () => { active = false }
  }, [file.id])

  useEffect(() => {
    if (!parsed) return
    onInfo?.({ '图元': parsed.primitives.length, '图层': parsed.layers.length, '描述': parsed.label })
  }, [parsed])

  const notes = altium?.notes ?? parsed?.notes ?? []
  const label = altium?.documentKind ?? parsed?.label ?? 'EDA'
  const primitiveCount = parsed?.primitives.length ?? 0

  return (
    <div className="viewer eda-viewer">
      <div className="viewer-toolbar">
        <span className="viewer-toolbar-title">{file.name}</span>
        <span className="tag">{label}</span>
        {altium ? (
          <span className={`tag ${altium.drawn ? '' : 'tag-warn'}`}>{altium.drawn ? '已渲染' : '无法渲染'}</span>
        ) : (
          <span className="tag">{primitiveCount} 图元</span>
        )}
        <span className="toolbar-spacer" />
        <button className={`tool-button ${showNotes ? 'selected' : ''}`} onClick={() => setShowNotes((v) => !v)}>说明</button>
      </div>
      <div className="eda-body">
        {altium?.drawn && altium.svg ? (
          <SvgView result={altium} />
        ) : parsed?.primitives.length ? (
          <EdaCanvas parsed={parsed} />
        ) : (
          <div className="eda-empty">
            <h2>{altium || parsed ? '概览视图' : '正在解析…'}</h2>
            <p>{altium && !altium.drawn
              ? '这个文件未能恢复出可绘制的图形，右侧是诊断信息。'
              : '这个文件没有可绘制的图形数据，下面是能提取到的信息。'}</p>
          </div>
        )}
        {showNotes && (altium || parsed) && (
          <aside className="eda-notes">
            <h3>文件信息</h3>
            {altium ? (
              Object.entries(altium.info).map(([key, value]) => <p key={key}><b>{key}</b>：{String(value)}</p>)
            ) : (
              <>
                {parsed?.layers.length ? <p>图层：{parsed!.layers.join(' · ')}</p> : null}
              </>
            )}
            <h3>说明</h3>
            {notes.map((note, index) => <p key={index}>{note}</p>)}
            <p className="eda-note-warning">仅作快速预览，不用于生产或电气检查。</p>
          </aside>
        )}
      </div>
    </div>
  )
}
