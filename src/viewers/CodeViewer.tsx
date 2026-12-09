import { useEffect, useMemo, useRef, useState } from 'react'
import { EditorState, type Extension } from '@codemirror/state'
import { EditorView, basicSetup } from 'codemirror'
import { cpp } from '@codemirror/lang-cpp'
import { javascript } from '@codemirror/lang-javascript'
import { python } from '@codemirror/lang-python'
import { json } from '@codemirror/lang-json'
import { markdown } from '@codemirror/lang-markdown'
import { html } from '@codemirror/lang-html'
import { css } from '@codemirror/lang-css'
import { java } from '@codemirror/lang-java'
import { go } from '@codemirror/lang-go'
import { rust } from '@codemirror/lang-rust'
import { sql } from '@codemirror/lang-sql'
import { xml } from '@codemirror/lang-xml'
import { detectEncoding } from '../core/probe'
import type { ViewerProps } from '../core/types'

function languageFor(name: string): Extension[] {
  const ext = name.toLowerCase().split('.').pop() || ''
  switch (ext) {
    case 'c': case 'h': case 'cpp': case 'hpp': case 'cc': case 'cxx':
    case 'hh': case 'ino': case 's': case 'asm': case 'v': case 'sv':
      return [cpp()]
    case 'js': case 'jsx': case 'mjs': case 'cjs':
      return [javascript()]
    case 'ts': case 'tsx':
      return [javascript({ typescript: true, jsx: ext === 'tsx' })]
    case 'py': return [python()]
    case 'json': return [json()]
    case 'md': case 'markdown': return [markdown()]
    case 'html': case 'htm': case 'vue': return [html()]
    case 'css': case 'scss': return [css()]
    case 'java': return [java()]
    case 'go': return [go()]
    case 'rs': return [rust()]
    case 'sql': return [sql()]
    case 'xml': case 'svg': case 'kicad_sch': case 'kicad_pcb': return [xml()]
    default: return []
  }
}

export function CodeViewer({ file, onError, onInfo }: ViewerProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const [text, setText] = useState<string | null>(null)
  const [encoding, setEncoding] = useState('检测中')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    let active = true
    setText(null)
    file.handle.arrayBuffer()
      .then((buffer) => {
        if (!active) return
        const result = detectEncoding(new Uint8Array(buffer))
        setText(result.text)
        setEncoding(result.encoding)
        onInfo?.({
          '编码': result.encoding,
          '行数': result.text.split('\n').length,
          '字符数': result.text.length,
          '大小': `${file.size.toLocaleString()} 字节`,
        })
      })
      .catch((error: Error) => {
        if (active) onError?.(error)
      })
    return () => { active = false }
  }, [file.id])

  useEffect(() => {
    const host = hostRef.current
    if (!host || text === null) return
    host.innerHTML = ''
    const view = new EditorView({
      state: EditorState.create({
        doc: text,
        extensions: [
          basicSetup,
          ...languageFor(file.name),
          EditorState.readOnly.of(true),
          EditorView.editable.of(false),
          EditorView.lineWrapping,
        ],
      }),
      parent: host,
    })
    return () => view.destroy()
  }, [text, file.name])

  const lineCount = useMemo(() => (text === null ? 0 : text.split('\n').length), [text])

  const copy = async () => {
    if (text === null) return
    await navigator.clipboard.writeText(text)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1500)
  }

  return (
    <div className="viewer code-viewer">
      <div className="viewer-toolbar">
        <span className="viewer-toolbar-title">{file.name}</span>
        <span className="tag">{encoding}</span>
        <span className="tag">{lineCount.toLocaleString()} 行</span>
        <span className="tag">只读</span>
        <button className="tool-button" onClick={copy} disabled={text === null}>
          {copied ? '已复制' : '复制全部'}
        </button>
      </div>
      <div className="code-host" ref={hostRef} />
      {text === null && <div className="viewer-loading">正在读取文件…</div>}
    </div>
  )
}
