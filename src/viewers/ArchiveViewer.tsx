import { useEffect, useMemo, useState } from 'react'
import { detectEncoding } from '../core/probe'
import type { ViewerProps } from '../core/types'

interface Entry {
  name: string
  size: number
  compressed: number
  dir: boolean
  load?: () => Promise<Uint8Array>
}

interface PreviewState {
  name: string
  kind: 'text' | 'image' | 'hex' | 'none'
  text?: string
  url?: string
  note?: string
}

const TEXT_EXT = new Set([
  'c', 'h', 'cpp', 'hpp', 'cc', 'cxx', 'hh', 'ino', 's', 'asm', 'ld', 'map',
  'v', 'sv', 'vhd', 'vhdl', 'ucf', 'xdc', 'qsf', 'py', 'js', 'ts', 'jsx', 'tsx',
  'java', 'cs', 'go', 'rs', 'php', 'rb', 'swift', 'kt', 'lua', 'sh', 'ps1', 'bat',
  'sql', 'json', 'yaml', 'yml', 'toml', 'ini', 'conf', 'xml', 'properties', 'log',
  'txt', 'rst', 'makefile', 'cmake', 'gradle', 'md', 'markdown', 'csv', 'tsv',
  'svg', 'gbr', 'ger', 'drl', 'xln', 'kicad_sch', 'kicad_pcb', 'net', 'gcode',
])
const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'ico', 'avif'])

function extOf(name: string): string {
  return name.toLowerCase().split('.').pop() || ''
}

function formatSize(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

function hexDump(bytes: Uint8Array, limit = 2048): string {
  const view = bytes.subarray(0, Math.min(bytes.length, limit))
  const lines: string[] = []
  for (let i = 0; i < view.length; i += 16) {
    const chunk = view.subarray(i, i + 16)
    const hex = Array.from(chunk, (b) => b.toString(16).toUpperCase().padStart(2, '0')).join(' ')
    const ascii = Array.from(chunk, (b) => (b >= 32 && b <= 126 ? String.fromCharCode(b) : '.')).join('')
    lines.push(`${i.toString(16).toUpperCase().padStart(8, '0')}  ${hex.padEnd(47)}  ${ascii}`)
  }
  if (bytes.length > limit) lines.push(`… 仅显示前 ${limit} 字节，共 ${bytes.length.toLocaleString()} 字节`)
  return lines.join('\n')
}

/** 解析未压缩的 TAR（POSIX ustar 512 字节头） */
function parseTar(buffer: ArrayBuffer): Entry[] {
  const bytes = new Uint8Array(buffer)
  const entries: Entry[] = []
  const dec = new TextDecoder()
  let offset = 0
  while (offset + 512 <= bytes.length) {
    const header = bytes.subarray(offset, offset + 512)
    if (header.every((b) => b === 0)) break
    const name = dec.decode(header.subarray(0, 100)).replace(/\0.*$/, '').trim()
    if (!name) break
    const sizeField = dec.decode(header.subarray(124, 136)).replace(/\0.*$/, '').trim()
    const size = parseInt(sizeField, 8) || 0
    const type = String.fromCharCode(header[156] || 48)
    const dataStart = offset + 512
    const data = bytes.subarray(dataStart, Math.min(dataStart + size, bytes.length))
    const isDir = type === '5' || name.endsWith('/')
    entries.push({
      name,
      size,
      compressed: size,
      dir: isDir,
      load: isDir ? undefined : async () => data.slice(),
    })
    offset = dataStart + Math.ceil(size / 512) * 512
  }
  return entries
}

async function gunzip(buffer: ArrayBuffer): Promise<ArrayBuffer> {
  const Ctor = (globalThis as { DecompressionStream?: new (format: string) => TransformStream }).DecompressionStream
  if (!Ctor) throw new Error('当前运行环境不支持 gzip 解压')
  const stream = new Blob([buffer]).stream().pipeThrough(new Ctor('gzip'))
  return await new Response(stream).arrayBuffer()
}

function toBlobPart(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
}

export function ArchiveViewer({ file, onInfo, onError }: ViewerProps) {
  const [entries, setEntries] = useState<Entry[] | null>(null)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<string | null>(null)
  const [preview, setPreview] = useState<PreviewState | null>(null)
  const ext = extOf(file.name)

  // 注意：onInfo / onError 是父组件每次渲染新建的回调，绝不能列入依赖，
  // 否则 setInfo → 父重渲染 → 新回调 → effect 重跑，会形成无限循环。
  useEffect(() => {
    let active = true
    setEntries(null)
    setError('')
    setPreview(null)
    setSelected(null)

    const run = async () => {
      const buffer = await file.handle.arrayBuffer()
      let list: Entry[] = []

      if (ext === 'zip') {
        const JSZip = (await import('jszip')).default
        const zip = await JSZip.loadAsync(buffer)
        for (const item of Object.values(zip.files)) {
          const data = (item as unknown as { _data?: { uncompressedSize?: number; compressedSize?: number } })._data
          list.push({
            name: item.name,
            size: data?.uncompressedSize ?? 0,
            compressed: data?.compressedSize ?? 0,
            dir: item.dir,
            load: item.dir ? undefined : async () => await item.async('uint8array'),
          })
        }
      } else if (ext === 'tar') {
        list = parseTar(buffer)
      } else if (ext === 'gz' || ext === 'tgz') {
        const out = await gunzip(buffer)
        if (ext === 'tgz') {
          list = parseTar(out)
        } else {
          const bytes = new Uint8Array(out)
          list = [{
            name: file.name.replace(/\.gz$/i, '') || '解压内容',
            size: bytes.length,
            compressed: buffer.byteLength,
            dir: false,
            load: async () => bytes,
          }]
        }
      } else {
        if (active) {
          setError(
            `.${ext} 使用专有压缩算法，浏览器端没有内置解压器，万开无法直接列出内容。\n` +
            '建议：用 7-Zip / WinRAR 解压后把文件拖入万开；或在压缩时选择 ZIP 格式。'
          )
          onInfo?.({ '格式': `.${ext} 压缩包`, '状态': '需外部工具解压' })
        }
        return
      }

      if (!active) return
      setEntries(list)
      const total = list.reduce((sum, item) => sum + item.size, 0)
      onInfo?.({
        '格式': `${ext.toUpperCase()} 压缩包（只读）`,
        '条目数': list.length,
        '解压后合计': formatSize(total),
      })
    }

    void run().catch((err: unknown) => {
      if (!active) return
      const message = String(err)
      setError(`解析失败：${message}`)
      onError?.(err instanceof Error ? err : new Error(message))
    })
    return () => { active = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file.id, ext, file.name])

  // preview 变化或组件卸载时，回收上一个图片的 blob URL
  useEffect(() => () => {
    if (preview?.url) URL.revokeObjectURL(preview.url)
  }, [preview])

  const filtered = useMemo(
    () => (entries ?? []).filter((item) => item.name.toLowerCase().includes(query.trim().toLowerCase())),
    [entries, query],
  )

  const selectEntry = async (entry: Entry) => {
    if (entry.dir || !entry.load) return
    setSelected(entry.name)
    setPreview({ name: entry.name, kind: 'none', note: '正在读取…' })
    try {
      const bytes = await entry.load()
      const innerExt = extOf(entry.name)
      let next: PreviewState
      if (TEXT_EXT.has(innerExt)) {
        next = { name: entry.name, kind: 'text', text: detectEncoding(bytes).text }
      } else if (IMAGE_EXT.has(innerExt)) {
        next = { name: entry.name, kind: 'image', url: URL.createObjectURL(new Blob([toBlobPart(bytes)])) }
      } else {
        next = { name: entry.name, kind: 'hex', text: hexDump(bytes) }
      }
      setPreview(next)
    } catch (err) {
      setPreview({ name: entry.name, kind: 'none', note: `读取失败：${String(err)}` })
    }
  }

  return (
    <div className="viewer archive-viewer">
      <div className="viewer-toolbar">
        <span className="viewer-toolbar-title">{file.name}</span>
        <span className="tag">压缩包 · 只读</span>
        {entries && <span className="tag">{entries.length} 项</span>}
        <span className="toolbar-spacer" />
        {entries && (
          <input
            className="hex-search"
            placeholder="搜索文件名"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        )}
      </div>

      {error ? (
        <div className="archive-message archive-error">{error.split('\n').map((line, i) => <p key={i}>{line}</p>)}</div>
      ) : !entries ? (
        <div className="viewer-loading">正在解析压缩包…</div>
      ) : (
        <div className="archive-body">
          <div className="archive-list">
            {filtered.length === 0 && <div className="archive-empty">没有匹配的条目</div>}
            {filtered.map((entry) => (
              <div
                key={entry.name}
                className={`archive-item ${selected === entry.name ? 'selected' : ''} ${entry.dir ? 'is-dir' : ''}`}
                title={entry.name}
                onClick={() => void selectEntry(entry)}
              >
                <span className="archive-icon">{entry.dir ? '▸' : '·'}</span>
                <span className="archive-name">{entry.name}</span>
                <span className="archive-size">{entry.dir ? '目录' : formatSize(entry.size)}</span>
              </div>
            ))}
          </div>
          <div className="archive-preview">
            {!preview ? (
              <div className="archive-empty">点击左侧文件，可预览文本、图片或十六进制内容</div>
            ) : (
              <>
                <div className="archive-preview-title">
                  {preview.name}
                  <span className="tag">
                    {preview.kind === 'text' ? '文本' : preview.kind === 'image' ? '图片' : preview.kind === 'hex' ? 'Hex' : '—'}
                  </span>
                </div>
                {preview.text !== undefined && <pre>{preview.text}</pre>}
                {preview.url && <img src={preview.url} alt={preview.name} />}
                {preview.note && <p className="archive-empty">{preview.note}</p>}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
