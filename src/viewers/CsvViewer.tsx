import { useEffect, useMemo, useState } from 'react'
import { detectEncoding, extensionOf } from '../core/probe'
import type { ViewerProps } from '../core/types'

function parseCsv(text: string, delimiter: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (char === '"') {
      if (quoted && text[i + 1] === '"') { field += '"'; i++ }
      else quoted = !quoted
    } else if (char === delimiter && !quoted) {
      row.push(field); field = ''
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[i + 1] === '\n') i++
      row.push(field); field = ''
      if (row.some((cell) => cell !== '')) rows.push(row)
      row = []
    } else {
      field += char
    }
  }
  row.push(field)
  if (row.some((cell) => cell !== '')) rows.push(row)
  return rows
}

export function CsvViewer({ file, onError, onInfo }: ViewerProps) {
  const [rows, setRows] = useState<string[][]>([])
  const [query, setQuery] = useState('')
  const [delimiter, setDelimiter] = useState(',')

  useEffect(() => {
    let active = true
    setRows([])
    const sep = extensionOf(file.name) === 'tsv' ? '\t' : ','
    setDelimiter(sep)
    file.handle.arrayBuffer()
      .then((buffer) => {
        if (!active) return
        const decoded = detectEncoding(new Uint8Array(buffer))
        const parsed = parseCsv(decoded.text.replace(/^\uFEFF/, ''), sep)
        setRows(parsed)
        onInfo?.({
          '行数': parsed.length,
          '列数': parsed[0]?.length ?? 0,
          '分隔符': sep === '\t' ? 'Tab' : '逗号',
          '编码': decoded.encoding,
        })
      })
      .catch((error: Error) => { if (active) onError?.(error) })
    return () => { active = false }
  }, [file.id])

  const visible = useMemo(() => {
    if (!query.trim()) return rows.slice(0, 5000)
    const needle = query.trim().toLowerCase()
    return rows.filter((row) => row.some((cell) => cell.toLowerCase().includes(needle))).slice(0, 5000)
  }, [rows, query])

  const header = rows[0] ?? []

  return (
    <div className="viewer csv-viewer">
      <div className="viewer-toolbar">
        <span className="viewer-toolbar-title">{file.name}</span>
        <span className="tag">{rows.length.toLocaleString()} 行</span>
        <span className="toolbar-spacer" />
        <input
          className="hex-search"
          placeholder="过滤行"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <span className="tag">分隔符 {delimiter === '\t' ? 'Tab' : ','}</span>
      </div>
      <div className="csv-scroll">
        <table>
          <thead>
            <tr><th className="csv-index">#</th>{header.map((cell, index) => <th key={index}>{cell || `列 ${index + 1}`}</th>)}</tr>
          </thead>
          <tbody>
            {visible.slice(1).map((row, rowIndex) => (
              <tr key={rowIndex}>
                <td className="csv-index">{rowIndex + 1}</td>
                {row.map((cell, cellIndex) => <td key={cellIndex} title={cell}>{cell}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length > 5000 && <div className="csv-note">仅显示前 5000 行，请使用过滤缩小范围</div>}
      </div>
    </div>
  )
}
