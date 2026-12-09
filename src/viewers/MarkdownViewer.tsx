import { useEffect, useMemo, useRef, useState } from 'react'
import { EditorState } from '@codemirror/state'
import { EditorView, basicSetup } from 'codemirror'
import { markdown } from '@codemirror/lang-markdown'
import { marked } from 'marked'
import { detectEncoding } from '../core/probe'
import type { ViewerProps } from '../core/types'

marked.setOptions({ gfm: true, breaks: false })

export function MarkdownViewer({ file, onError, onInfo }: ViewerProps) {
  const sourceRef = useRef<HTMLDivElement>(null)
  const [text, setText] = useState<string | null>(null)
  const [split, setSplit] = useState(50)

  useEffect(() => {
    let active = true
    setText(null)
    file.handle.arrayBuffer()
      .then((buffer) => {
        if (!active) return
        const result = detectEncoding(new Uint8Array(buffer))
        setText(result.text)
        onInfo?.({
          '编码': result.encoding,
          '行数': result.text.split('\n').length,
          '字符数': result.text.length,
          '大小': `${file.size.toLocaleString()} 字节`,
        })
      })
      .catch((error: Error) => { if (active) onError?.(error) })
    return () => { active = false }
  }, [file.id])

  useEffect(() => {
    const host = sourceRef.current
    if (!host || text === null) return
    host.innerHTML = ''
    const view = new EditorView({
      state: EditorState.create({
        doc: text,
        extensions: [
          basicSetup,
          markdown(),
          EditorState.readOnly.of(true),
          EditorView.editable.of(false),
          EditorView.lineWrapping,
        ],
      }),
      parent: host,
    })
    return () => view.destroy()
  }, [text])

  const html = useMemo(
    () => (text === null ? '' : (marked.parse(text, { async: false }) as string)),
    [text],
  )

  return (
    <div className="viewer markdown-viewer">
      <div className="viewer-toolbar">
        <span className="viewer-toolbar-title">{file.name}</span>
        <span className="tag">源码 / 预览</span>
        <span className="toolbar-spacer" />
        <label className="slider-label">
          分栏
          <input
            type="range" min="20" max="80" value={split}
            onChange={(e) => setSplit(Number(e.target.value))}
          />
        </label>
      </div>
      <div className="md-split">
        <div className="md-source" style={{ width: `${split}%` }}>
          <div className="pane-label">源码</div>
          <div className="code-host" ref={sourceRef} />
        </div>
        <div className="md-divider" />
        <div className="md-preview-pane" style={{ width: `${100 - split}%` }}>
          <div className="pane-label">预览</div>
          <article className="md-preview" dangerouslySetInnerHTML={{ __html: html }} />
        </div>
      </div>
      {text === null && <div className="viewer-loading">正在读取文件…</div>}
    </div>
  )
}
