import { useEffect, useMemo, useRef, useState } from 'react'
import type { ViewerProps } from '../core/types'

const ROW_HEIGHT = 22
const BYTES_PER_ROW = 16
const MAX_BYTES = 64 * 1024 * 1024

function hex(value: number, width: number): string {
  return value.toString(16).toUpperCase().padStart(width, '0')
}

export function HexViewer({ file, onError, onInfo }: ViewerProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [bytes, setBytes] = useState<Uint8Array | null>(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [viewportHeight, setViewportHeight] = useState(600)
  const [query, setQuery] = useState('')
  const [matchOffset, setMatchOffset] = useState<number | null>(null)

  useEffect(() => {
    let active = true
    setBytes(null)
    file.handle.arrayBuffer()
      .then((buffer) => {
        if (!active) return
        const all = new Uint8Array(buffer)
        if (all.byteLength > MAX_BYTES) {
          onInfo?.({ '提示': `文件较大，仅显示前 ${MAX_BYTES / 1024 / 1024} MB` })
        }
        setBytes(all.subarray(0, Math.min(all.byteLength, MAX_BYTES)))
        onInfo?.({ '总字节': all.byteLength.toLocaleString(), '视图': '十六进制 + ASCII' })
      })
      .catch((error: Error) => { if (active) onError?.(error) })
    return () => { active = false }
  }, [file.id])

  useEffect(() => {
    const element = scrollRef.current
    if (!element) return
    const update = () => setViewportHeight(element.clientHeight)
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [bytes])

  const totalRows = bytes ? Math.ceil(bytes.length / BYTES_PER_ROW) : 0
  const startRow = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - 8)
  const endRow = Math.min(totalRows, Math.ceil((scrollTop + viewportHeight) / ROW_HEIGHT) + 8)

  const rows = useMemo(() => {
    if (!bytes) return []
    const result: Array<{ offset: number; data: Uint8Array; highlight: boolean }> = []
    for (let row = startRow; row < endRow; row++) {
      const offset = row * BYTES_PER_ROW
      const data = bytes.subarray(offset, Math.min(offset + BYTES_PER_ROW, bytes.length))
      result.push({ offset, data, highlight: matchOffset !== null && matchOffset >= offset && matchOffset < offset + BYTES_PER_ROW })
    }
    return result
  }, [bytes, startRow, endRow, matchOffset])

  const search = () => {
    if (!bytes || !query.trim()) return
    const needle = new TextEncoder().encode(query.trim())
    outer: for (let i = 0; i <= bytes.length - needle.length; i++) {
      for (let j = 0; j < needle.length; j++) {
        if (bytes[i + j] !== needle[j]) continue outer
      }
      setMatchOffset(i)
      scrollRef.current?.scrollTo({ top: Math.floor(i / BYTES_PER_ROW) * ROW_HEIGHT - 100, behavior: 'smooth' })
      onInfo?.({ '搜索结果': `偏移 0x${hex(i, 8)}` })
      return
    }
    onInfo?.({ '搜索结果': '未找到' })
  }

  return (
    <div className="viewer hex-viewer">
      <div className="viewer-toolbar">
        <span className="viewer-toolbar-title">{file.name}</span>
        <span className="tag">{bytes ? `${bytes.length.toLocaleString()} 字节` : '读取中'}</span>
        <span className="toolbar-spacer" />
        <input
          className="hex-search"
          placeholder="搜索文本"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => { if (event.key === 'Enter') search() }}
        />
        <button className="tool-button" onClick={search}>查找</button>
      </div>
      <div
        className="hex-scroll"
        ref={scrollRef}
        onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
      >
        <div className="hex-spacer" style={{ height: totalRows * ROW_HEIGHT }}>
          <div className="hex-rows" style={{ transform: `translateY(${startRow * ROW_HEIGHT}px)` }}>
            {rows.map(({ offset, data, highlight }) => {
              const text = Array.from(data, (b) => (b >= 32 && b <= 126 ? String.fromCharCode(b) : '.')).join('')
              return (
                <div key={offset} className={`hex-row ${highlight ? 'highlight' : ''}`}>
                  <span className="hex-offset">{hex(offset, 8)}</span>
                  <span className="hex-bytes">
                    {Array.from(data, (b, index) => <span key={index}>{hex(b, 2)} </span>)}
                  </span>
                  <span className="hex-ascii">{text}</span>
                </div>
              )
            })}
          </div>
        </div>
      </div>
      {!bytes && <div className="viewer-loading">正在读取文件…</div>}
    </div>
  )
}
