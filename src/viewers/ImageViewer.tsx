import { useEffect, useRef, useState } from 'react'
import type { ViewerProps } from '../core/types'
import { extensionOf } from '../core/probe'

interface Position { x: number; y: number }

/** TIFF 浏览器不支持，用 UTIF 解码成 PNG data URL */
async function decodeTiff(buffer: ArrayBuffer): Promise<string> {
  const UTIF = await import('utif')
  const bytes = new Uint8Array(buffer)
  const ifds = UTIF.decode(bytes)
  if (!ifds.length) throw new Error('TIFF 中没有图像帧')
  UTIF.decodeImage(bytes, ifds[0])
  const rgba = UTIF.toRGBA8(ifds[0])
  const canvas = document.createElement('canvas')
  canvas.width = ifds[0].width
  canvas.height = ifds[0].height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('无法创建画布')
  ctx.putImageData(new ImageData(new Uint8ClampedArray(rgba), canvas.width, canvas.height), 0, 0)
  return canvas.toDataURL('image/png')
}

export function ImageViewer({ file, onInfo }: ViewerProps) {
  const stageRef = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)
  const [fitScale, setFitScale] = useState(1)
  const [position, setPosition] = useState<Position>({ x: 0, y: 0 })
  const [natural, setNatural] = useState({ width: 0, height: 0 })
  const [rotation, setRotation] = useState(0)
  const [source, setSource] = useState(file.url)
  const [error, setError] = useState('')
  const drag = useRef<{ startX: number; startY: number; origin: Position } | null>(null)
  const ext = extensionOf(file.name)

  useEffect(() => {
    setScale(1)
    setPosition({ x: 0, y: 0 })
    setNatural({ width: 0, height: 0 })
    setRotation(0)
    setSource(file.url)
    setError('')

    if (ext === 'tiff' || ext === 'tif') {
      void file.handle.arrayBuffer().then(decodeTiff).then((url) => {
        setSource(url)
      }).catch((err) => setError(`TIFF 解码失败：${String(err)}`))
    }
  }, [file.id, ext, file.url])

  const fit = () => {
    const stage = stageRef.current
    if (!stage || !natural.width) return
    const ratio = Math.min(
      (stage.clientWidth - 48) / natural.width,
      (stage.clientHeight - 48) / natural.height,
      1,
    )
    const value = Math.max(ratio, 0.05)
    setFitScale(value)
    setScale(value)
    setPosition({ x: 0, y: 0 })
  }

  const onWheel = (event: React.WheelEvent) => {
    event.preventDefault()
    const stage = stageRef.current
    if (!stage) return
    const rect = stage.getBoundingClientRect()
    const cursorX = event.clientX - rect.left - rect.width / 2
    const cursorY = event.clientY - rect.top - rect.height / 2
    const next = Math.min(Math.max(scale * (event.deltaY > 0 ? 0.9 : 1.1), 0.02), 32)
    const ratio = next / scale
    setPosition((prev) => ({
      x: cursorX - (cursorX - prev.x) * ratio,
      y: cursorY - (cursorY - prev.y) * ratio,
    }))
    setScale(next)
  }

  return (
    <div className="viewer image-viewer">
      <div className="viewer-toolbar">
        <span className="viewer-toolbar-title">{file.name}</span>
        <span className="tag">{ext.toUpperCase()}</span>
        <span className="tag">{natural.width} × {natural.height}</span>
        <span className="tag">{(scale * 100).toFixed(0)}%</span>
        <span className="toolbar-spacer" />
        <button className="tool-button" onClick={() => setScale((s) => Math.min(s * 1.2, 32))}>放大</button>
        <button className="tool-button" onClick={() => setScale((s) => Math.max(s / 1.2, 0.02))}>缩小</button>
        <button className="tool-button" onClick={fit}>适应窗口</button>
        <button className="tool-button" onClick={() => { setScale(1); setPosition({ x: 0, y: 0 }) }}>1:1</button>
        <button className="tool-button" onClick={() => setRotation((r) => (r + 90) % 360)}>旋转 ↻</button>
        <button className="tool-button" onClick={() => setScale(1)}>复位</button>
      </div>
      {error ? (
        <div className="image-error">{error}</div>
      ) : (
        <div
          className="image-stage"
          ref={stageRef}
          onWheel={onWheel}
          onMouseDown={(event) => {
            drag.current = { startX: event.clientX, startY: event.clientY, origin: position }
          }}
          onMouseMove={(event) => {
            if (!drag.current) return
            setPosition({
              x: drag.current.origin.x + (event.clientX - drag.current.startX),
              y: drag.current.origin.y + (event.clientY - drag.current.startY),
            })
          }}
          onMouseUp={() => { drag.current = null }}
          onMouseLeave={() => { drag.current = null }}
        >
          <img
            src={source}
            alt={file.name}
            draggable={false}
            style={{ transform: `translate(${position.x}px, ${position.y}px) scale(${scale}) rotate(${rotation}deg)` }}
            onLoad={(event) => {
              const image = event.currentTarget
              setNatural({ width: image.naturalWidth, height: image.naturalHeight })
              onInfo?.({
                '宽度': image.naturalWidth,
                '高度': image.naturalHeight,
                '格式': ext.toUpperCase() || '未知',
                '错误': '', // 覆盖掉切换标签时残留的旧错误
              })
              window.setTimeout(fit, 0)
            }}
            onError={() => onInfo?.({ '错误': '图片解码失败' })}
          />
        </div>
      )}
    </div>
  )
}
