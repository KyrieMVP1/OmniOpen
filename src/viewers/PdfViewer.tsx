import { useEffect, useRef, useState } from 'react'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { ViewerProps } from '../core/types'

interface PdfDocument {
  numPages: number
  getPage: (n: number) => Promise<{
    getViewport: (o: { scale: number }) => { width: number; height: number }
    render: (o: {
      canvasContext: CanvasRenderingContext2D
      viewport: { width: number; height: number }
    }) => { promise: Promise<void> }
  }>
}

export function PdfViewer({ file, onInfo }: ViewerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const docRef = useRef<PdfDocument | null>(null)
  const [page, setPage] = useState(1)
  const [numPages, setNumPages] = useState(0)
  const [scale, setScale] = useState(1.2)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    setPage(1)

    const load = async () => {
      try {
        const pdfjs = await import('pdfjs-dist')
        // worker 由 Vite 作为资源打包，兼容 file:// 协议
        pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
        const buffer = await file.handle.arrayBuffer()
        const task = pdfjs.getDocument({ data: new Uint8Array(buffer), useSystemFonts: true })
        const doc = (await task.promise) as unknown as PdfDocument
        if (!active) return
        docRef.current = doc
        setNumPages(doc.numPages)
        onInfo?.({ '页数': doc.numPages, '格式': 'PDF（只读）' })
        setLoading(false)
      } catch (err) {
        if (!active) return
        setError(`PDF 加载失败：${String(err)}`)
        setLoading(false)
      }
    }
    void load()
    return () => { active = false; docRef.current = null }
  }, [file.id])

  useEffect(() => {
    const doc = docRef.current
    const canvas = canvasRef.current
    if (!doc || !canvas || numPages === 0) return
    let active = true
    setLoading(true)
    void (async () => {
      try {
        const current = Math.min(Math.max(page, 1), numPages)
        const pdfPage = await doc.getPage(current)
        const viewport = pdfPage.getViewport({ scale })
        const ratio = window.devicePixelRatio || 1
        canvas.width = Math.floor(viewport.width * ratio)
        canvas.height = Math.floor(viewport.height * ratio)
        canvas.style.width = `${Math.floor(viewport.width)}px`
        canvas.style.height = `${Math.floor(viewport.height)}px`
        const context = canvas.getContext('2d')
        if (!context) return
        context.setTransform(ratio, 0, 0, ratio, 0, 0)
        await pdfPage.render({ canvasContext: context, viewport }).promise
        if (active) setLoading(false)
      } catch (err) {
        if (active) { setError(`页面渲染失败：${String(err)}`); setLoading(false) }
      }
    })()
    return () => { active = false }
  }, [page, scale, numPages])

  return (
    <div className="viewer pdf-viewer">
      <div className="viewer-toolbar">
        <span className="viewer-toolbar-title">{file.name}</span>
        <span className="tag">PDF · 只读</span>
        <span className="toolbar-spacer" />
        <button className="tool-button" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>上一页</button>
        <span className="page-indicator">{page} / {numPages || '—'}</span>
        <button className="tool-button" disabled={page >= numPages} onClick={() => setPage((p) => Math.min(numPages, p + 1))}>下一页</button>
        <button className="tool-button" onClick={() => setScale((s) => Math.max(0.4, s / 1.2))}>−</button>
        <button className="tool-button" onClick={() => setScale((s) => Math.min(3, s * 1.2))}>+</button>
        <button className="tool-button" onClick={() => setScale(1.2)}>复位</button>
      </div>
      <div className="pdf-stage">
        {loading && <div className="pdf-message">正在渲染…</div>}
        {error && <div className="pdf-message pdf-error">{error}</div>}
        <canvas ref={canvasRef} className="pdf-canvas" />
      </div>
    </div>
  )
}
